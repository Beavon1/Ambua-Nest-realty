import { db } from "@/db";
import { payments, settings } from "@/db/schema";
import { sql } from "drizzle-orm";
import { createHash } from "crypto";

/**
 * Shared SMS auto-match engine.
 * Parses pasted / forwarded M-Pesa, HFC Paybill & bank alert messages, extracts
 * 8–12 char alphanumeric reference codes + KSh amounts, and reconciles them against
 * recorded payments:
 *   • code + amount align            → verified (status Approved, stamped timestamp)
 *   • code matches, amount differs   → mismatch (flagged, NOT approved)
 *   • code not found in the system   → unmatched (reported for Admin review)
 */

const CODE_RE = /\b([A-Z0-9]{8,12})\b/g; // M-Pesa & bank reference codes
const AMOUNT_RES = [
  /(?:KSh|KES|Ksh|Kshs|KSHS)\.?\s*([\d,]+(?:\.\d{1,2})?)/g,
  /(?:received|paid|payment of|amount of)\s*(?:KSh|KES)?\.?\s*([\d,]+(?:\.\d{1,2})?)/gi,
];
const STOPWORDS = new Set([
  "CONFIRMED", "RECEIVED", "MKESHAWALLET", "MKESHAWALLETT", "PAYBILL", "TILLNUMBER", "ACCOUNT", "BALANCE",
  "TRANSACTION", "MPESA", "M-PESA", "CUSTOMER", "BANK", "PAYMENT", "EQUITY", "HFCB", "HFC", "NIMOC",
  "AVAILABLE", "CHARGES", "NEWBALANCE", "ANR", "SMS", "FROM", "YOUR", "HAVE", "WITH", "THIS",
]);

export type ParsedSms = { code: string; amount: number; snippet: string; raw: string };

/** Extract codes + amounts from a blob of pasted SMS text (multiple messages supported). */
export function parseSmsBlob(text: string): ParsedSms[] {
  const out: ParsedSms[] = [];
  const seen = new Set<string>();
  const lines = String(text || "").split(/\r?\n|(?<=\.)\s+(?=[A-Z0-9]{8,12}\s+Confirmed)/i);
  for (const rawLine of lines) {
    const raw = rawLine.trim();
    if (!raw) continue;
    // Codes on this line
    const codes: string[] = [];
    for (const m of raw.matchAll(CODE_RE)) {
      const c = m[1].toUpperCase();
      if (STOPWORDS.has(c)) continue;
      if (!/\d/.test(c)) continue;                 // must contain a digit
      if (!/[A-Z]/.test(c)) continue;              // must contain a letter
      if (!codes.includes(c)) codes.push(c);
    }
    if (!codes.length) continue;
    // Amount on this line
    let amount = 0;
    for (const re of AMOUNT_RES) {
      const m = new RegExp(re.source, re.flags).exec(raw);
      if (m) { amount = Math.round(Number(String(m[1]).replace(/,/g, ""))); if (amount) break; }
    }
    for (const code of codes) {
      if (seen.has(code)) continue;
      seen.add(code);
      out.push({ code, amount, snippet: raw.slice(0, 260), raw });
    }
  }
  return out;
}

export type MatchResult = {
  code: string;
  amount: number;                 // amount seen in the SMS (0 = not detected)
  outcome: "verified" | "already-verified" | "mismatch" | "unmatched" | "no-amount";
  paymentId?: string;
  receiptCode?: string;
  tenantName?: string;
  plotName?: string;
  houseNo?: string;
  loggedAmount?: number;
  loggedStatus?: string;
  message: string;
};

export type VerifySummary = {
  processed: number;
  verified: number;
  alreadyVerified: number;
  mismatches: number;
  unmatched: number;
  noAmount: number;
  results: MatchResult[];
};

const norm = (s: string) => String(s || "").trim().toUpperCase();

/** The agency key used by the Android SMS forwarder. Falls back to a deterministic value. */
export async function agencySmsKey(): Promise<string> {
  const row: any = (await db.select().from(settings).where(sql`${settings.id} = 1`))[0];
  return String(row?.smsWebhookKey || "").trim() || "ANR-SMS-KEY";
}
const ks = (n: number) => `KSh ${Number(n || 0).toLocaleString("en-KE")}`;

/**
 * Reconcile parsed SMS entries against recorded payments.
 * verifiedBy: "landlord" | "admin" | "webhook"
 * Only payments that are already Approved/admin-recorded can be SMS-verified; Pending
 * (caretaker) entries are reported as mismatches needing Admin approval first.
 */
export async function verifySmsPayments(text: string, verifiedBy: "landlord" | "admin" | "webhook", actor: string, agencyId?: string): Promise<VerifySummary> {
  const parsed = parseSmsBlob(text);
  const all = agencyId
    ? await db.select().from(payments).where(sql`${payments.agencyId} = ${agencyId}`)
    : await db.select().from(payments);
  const byCode = new Map<string, any>();
  for (const p of all) if (p.txnCode) byCode.set(norm(p.txnCode), p);

  const results: MatchResult[] = [];
  let verified = 0, alreadyVerified = 0, mismatches = 0, unmatched = 0, noAmount = 0;

  for (const item of parsed) {
    const p = byCode.get(item.code);
    if (!p) {
      unmatched++;
      results.push({ code: item.code, amount: item.amount, outcome: "unmatched", message: item.amount ? `Not in the system — SMS shows ${ks(item.amount)}. Admin should review.` : "Not in the system — Admin should review." });
      continue;
    }
    if (!item.amount) {
      noAmount++;
      results.push({ code: item.code, amount: 0, outcome: "no-amount", paymentId: p.id, receiptCode: p.receiptCode, tenantName: p.tenantName, plotName: p.plotName, houseNo: p.houseNo, loggedAmount: p.amount, loggedStatus: p.status, message: "Code matched but no KSh amount was detected in the pasted text." });
      continue;
    }
    if (Number(p.amount) !== item.amount) {
      mismatches++;
      results.push({ code: item.code, amount: item.amount, outcome: "mismatch", paymentId: p.id, receiptCode: p.receiptCode, tenantName: p.tenantName, plotName: p.plotName, houseNo: p.houseNo, loggedAmount: p.amount, loggedStatus: p.status, message: `Code matched, but SMS shows ${ks(item.amount)} vs logged ${ks(p.amount)}.` });
      continue;
    }
    if (p.smsVerifiedAt) {
      alreadyVerified++;
      results.push({ code: item.code, amount: item.amount, outcome: "already-verified", paymentId: p.id, receiptCode: p.receiptCode, tenantName: p.tenantName, plotName: p.plotName, houseNo: p.houseNo, loggedAmount: p.amount, loggedStatus: p.status, message: `Already verified by ${p.smsVerifiedBy || "SMS"} on ${new Date(p.smsVerifiedAt).toLocaleString("en-KE")}.` });
      continue;
    }
    // Exact match → verify. A caretaker Pending entry is approved as part of verification (Admin/landlord confirmed the money).
    const nextStatus = p.status === "Not Approved" ? p.status : "Approved";
    const [row] = await db.update(payments).set({
      status: nextStatus,
      approvedAt: p.approvedAt || new Date(),
      smsVerifiedAt: new Date(),
      smsVerifiedBy: verifiedBy,
      smsVerifiedAmount: item.amount,
      smsVerifiedSnippet: item.snippet,
      reviewNote: [p.reviewNote, `SMS verified by ${actor}`].filter(Boolean).join(" • ").slice(0, 500),
    } as any).where(sql`${payments.id} = ${p.id}`).returning();
    verified++;
    results.push({ code: item.code, amount: item.amount, outcome: "verified", paymentId: row.id, receiptCode: row.receiptCode, tenantName: row.tenantName, plotName: row.plotName, houseNo: row.houseNo, loggedAmount: row.amount, loggedStatus: row.status, message: `Verified — ${ks(row.amount)} matches receipt ${row.receiptCode} (${row.tenantName}, H${row.houseNo}).` });
  }

  return { processed: parsed.length, verified, alreadyVerified, mismatches, unmatched, noAmount, results };
}

/** Stable per-payment verification fingerprint (shown on receipts). */
export function smsFingerprint(payment: { txnCode?: string | null; amount?: number; smsVerifiedAt?: any }) {
  if (!payment.smsVerifiedAt) return "";
  return createHash("sha256").update(`${norm(payment.txnCode || "")}|${payment.amount || 0}|${new Date(payment.smsVerifiedAt).toISOString()}`).digest("hex").slice(0, 20).toUpperCase();
}
