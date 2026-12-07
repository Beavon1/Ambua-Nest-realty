import { db } from "@/db";
import { agencies, renewalClaims, tillReceipts, notifications } from "@/db/schema";
import { and, desc, eq, ilike, sql } from "drizzle-orm";
import { createHash, randomBytes } from "crypto";
import { PLANS, planOf, TRIAL_MS } from "@/lib/tenant";
import { parseSmsBlob } from "@/lib/sms-verify";

/* ------------------------------------------------------------------ till config */
export const TILL_NUMBER = "9597373";
export const TILL_NAME = "Beavon Atambo";

export const SUBSCRIPTION_PAY_INSTRUCTIONS =
  `Pay via M-Pesa Buy Goods — Till Number: ${TILL_NUMBER} (Till Name: ${TILL_NAME}), then send your M-Pesa confirmation code to activate/renew.`;

export function tillConfig(a?: { tillNumber?: string | null; tillName?: string | null } | null) {
  return { tillNumber: (a?.tillNumber || TILL_NUMBER).trim(), tillName: (a?.tillName || TILL_NAME).trim() };
}

/** Ensure the primary agency has a webhook key (generated once). */
export async function platformWebhookKey(): Promise<string> {
  const rows = await db.select().from(agencies).where(eq(agencies.isPrimary, true));
  const a: any = rows[0];
  if (a && a.platformWebhookKey) return a.platformWebhookKey;
  const key = `ANR-TILL-${randomBytes(6).toString("hex").toUpperCase()}`;
  if (a) await db.update(agencies).set({ platformWebhookKey: key }).where(eq(agencies.id, a.id));
  return key;
}

/* ------------------------------------------------------------------ SMS parsing */
export type ParsedTillSms = {
  code: string;
  amount: number;
  payerName: string;
  payerPhone: string;
  mentionsTill: boolean;   // message references 9597373 / Beavon Atambo / Buy Goods
  raw: string;
  valid: boolean;
  reason?: string;
};

const CODE_RE = /\b([A-Z0-9]{10})\b/;      // M-Pesa confirmation codes are 10 chars
const AMOUNT_RE = /(?:Ksh|KSh|KES|Kshs)\.?\s*([\d,]+(?:\.\d{1,2})?)/i;

/** Extract the 10-char M-Pesa code + KSh amount + payer details from a Till confirmation SMS. */
export function parseTillSms(text: string): ParsedTillSms {
  const raw = String(text || "").trim();
  const upper = raw.toUpperCase();
  const codeMatch = upper.match(/([A-Z0-9]{10})\s+CONFIRMED/) || upper.match(/CODE[:\s]*([A-Z0-9]{8,12})/) || upper.match(CODE_RE);
  const code = codeMatch ? codeMatch[1].toUpperCase() : "";
  const amtMatch = raw.match(AMOUNT_RE);
  const amount = amtMatch ? Math.round(Number(amtMatch[1].replace(/,/g, ""))) : 0;
  const phoneMatch = raw.match(/(?:\+?254|0)\s?[17]\d{8}/);
  const payerPhone = phoneMatch ? phoneMatch[0].replace(/\s/g, "") : "";
  const mentionsTill = upper.includes(TILL_NUMBER) || /BEAVON\s*ATAMBO/.test(upper) || /BUY\s*GOODS/.test(upper) || /TILL/.test(upper);
  let payerName = "";
  const nameMatch = raw.match(/(?:from|by)\s+([A-Z][A-Za-z'.\-]+(?:\s+[A-Z][A-Za-z'.\-]+){0,3})\s+(?:on|at|\+?254|0)/i);
  if (nameMatch) payerName = nameMatch[1].trim();
  if (!code) return { code, amount, payerName, payerPhone, mentionsTill, raw, valid: false, reason: "No 10-character M-Pesa transaction code found in the message." };
  if (!/^[A-Z0-9]{10}$/.test(code)) return { code, amount, payerName, payerPhone, mentionsTill, raw, valid: false, reason: "The transaction code must be exactly 10 letters/numbers." };
  if (!amount) return { code, amount, payerName, payerPhone, mentionsTill, raw, valid: false, reason: "No KSh amount found in the message." };
  return { code, amount, payerName, payerPhone, mentionsTill, raw, valid: true };
}

/** Codes that look like obvious fakes (placeholder/repeated patterns). */
export function looksFakeCode(code: string) {
  const c = String(code || "").toUpperCase();
  if (!/^[A-Z0-9]{10}$/.test(c)) return true;
  if (/^(.)\1{9}$/.test(c)) return true;                       // AAAAAAAAAA
  if (/^(0123456789|1234567890|ABCDEFGHIJ|ABCDEFGHIJ)$/.test(c)) return true;
  if (parseSmsBlob(c).length) return false;
  return /^(TEST|FAKE|XXXX|00000)/.test(c);
}

/* ------------------------------------------------------------------ renewal maths */
export function monthsForAmount(amount: number, monthlyFee: number) {
  const fee = Math.max(1, Number(monthlyFee) || 0);
  return Math.max(1, Math.floor(Number(amount || 0) / fee));
}
export function addMonths(from: number | Date, months: number) {
  return new Date(new Date(from).getTime() + Math.max(1, months) * TRIAL_MS);
}

/** Extend an agency's paid period and set it Active. */
export async function renewAgency(agencyId: string, months: number, note?: string) {
  const rows = await db.select().from(agencies).where(eq(agencies.id, agencyId));
  const a: any = rows[0];
  if (!a) throw new Error("Agency not found");
  const base = a.currentPeriodEnd && new Date(a.currentPeriodEnd).getTime() > Date.now() ? new Date(a.currentPeriodEnd).getTime() : Date.now();
  const [row] = await db.update(agencies).set({
    status: "active",
    currentPeriodEnd: addMonths(base, months),
    monthlyFeeKes: a.monthlyFeeKes || PLANS[planOf(a.plan)].monthlyFeeKes,
    notes: [a.notes, note].filter(Boolean).join(" • ").slice(0, 500),
    updatedAt: new Date(),
  }).where(eq(agencies.id, agencyId)).returning();
  try {
    await db.insert(notifications).values({
      agencyId, type: "subscription_renewed", recipientRole: "admin", status: "unread",
      title: `✅ Subscription renewed — ${a.name}`, message: `${months} month(s) added. Active until ${new Date(row.currentPeriodEnd as any).toLocaleDateString("en-KE")}. ${note || ""}`.trim(),
    });
  } catch {}
  return row;
}

/* ------------------------------------------------------------------ receipt store */
export type StoreResult = { ok: boolean; receipt?: any; duplicate?: boolean; error?: string };

/** Save a Till SMS receipt (ignores duplicates by code). */
export async function storeTillReceipt(p: ParsedTillSms, source: "webhook" | "agent-claim", claimedByAgencyId?: string | null): Promise<StoreResult> {
  if (!p.valid) return { ok: false, error: p.reason || "Invalid SMS" };
  const existing = await db.select().from(tillReceipts).where(eq(tillReceipts.mpesaCode, p.code));
  if (existing.length) return { ok: false, duplicate: true, receipt: existing[0], error: `M-Pesa code ${p.code} has already been received.` };
  const [row] = await db.insert(tillReceipts).values({
    mpesaCode: p.code, amount: p.amount, payerName: p.payerName, payerPhone: p.payerPhone, rawSms: p.raw.slice(0, 1200),
    source, status: source === "agent-claim" ? "pending-claim" : "unused", claimedByAgencyId: claimedByAgencyId || null,
  }).returning();
  return { ok: true, receipt: row };
}

/** Update settings pending claim + auto-approve when a matching Till SMS arrives. */
export async function autoApproveMatchingClaims(p: ParsedTillSms) {
  const claims = await db.select().from(renewalClaims).where(and(eq(renewalClaims.mpesaCode, p.code), eq(renewalClaims.status, "pending")));
  const approved: any[] = [];
  for (const c of claims) {
    const agency = (await db.select().from(agencies).where(eq(agencies.id, c.agencyId)))[0] as any;
    if (!agency) continue;
    const months = Math.max(1, c.months || monthsForAmount(c.amount, agency.monthlyFeeKes || PLANS[planOf(agency.plan)].monthlyFeeKes));
    await renewAgency(agency.id, months, `Auto-approved: Till receipt ${p.code} verified by SMS forwarder`);
    await db.update(renewalClaims).set({ status: "approved", reviewedAt: new Date(), note: "Auto-approved by Till SMS webhook" }).where(eq(renewalClaims.id, c.id));
    await db.update(tillReceipts).set({ status: "redeemed", redeemedByAgencyId: agency.id, redeemedAt: new Date(), monthsGranted: months }).where(eq(tillReceipts.mpesaCode, p.code));
    approved.push({ claimId: c.id, agency: agency.name });
  }
  return approved;
}

/** Human-readable summary for the platform owner. */
export async function subscriptionPaymentSummary() {
  const rows = await db.select().from(tillReceipts).orderBy(desc(tillReceipts.receivedAt)).limit(50);
  const claims = await db.select().from(renewalClaims).orderBy(desc(renewalClaims.createdAt)).limit(50);
  const [totals] = await db.select({
    unused: sql<number>`count(*) filter (where status = 'unused')::int`,
    redeemed: sql<number>`count(*) filter (where status = 'redeemed')::int`,
    pending: sql<number>`count(*) filter (where status = 'pending-claim')::int`,
    value: sql<number>`coalesce(sum(amount) filter (where status = 'redeemed'),0)::int`,
  }).from(tillReceipts);
  return { receipts: rows, claims, totals };
}

export const fingerprint = (code: string) => createHash("sha256").update(`till::${String(code).toUpperCase()}`).digest("hex").slice(0, 16).toUpperCase();
