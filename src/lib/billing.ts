import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { agencies, subscriptionPayments, units } from "@/db/schema";

export const TRIAL_DAYS = 30;
export const PRICE_PER_UNIT = Number(process.env.SUBSCRIPTION_PRICE_PER_UNIT ?? 20);
export const MIN_MONTHLY_FEE = Number(process.env.SUBSCRIPTION_MIN_FEE ?? 1000);
export const TILL_NUMBER = "9597373";
export const TILL_NAME = "Beavon Atambo";
export const PAYBILL_NUMBER = "247247";

export function monthlyFee(unitCount: number) {
  return Math.max(MIN_MONTHLY_FEE, unitCount * PRICE_PER_UNIT);
}

type AgencyLike = {
  suspended: number;
  trialEndsAt: Date;
  paidUntil: Date | null;
};

export function accessState(a: AgencyLike) {
  const now = Date.now();
  if (a.suspended) return { state: "suspended" as const, canWrite: false, endsAt: null };
  if (a.paidUntil && a.paidUntil.getTime() > now)
    return { state: "active" as const, canWrite: true, endsAt: a.paidUntil };
  if (a.trialEndsAt.getTime() > now)
    return { state: "trial" as const, canWrite: true, endsAt: a.trialEndsAt };
  return { state: "expired" as const, canWrite: false, endsAt: a.paidUntil ?? a.trialEndsAt };
}

export async function unitCountFor(agencyId: number) {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(units)
    .where(eq(units.agencyId, agencyId));
  return r?.n ?? 0;
}

export function last9(phone: string) {
  return phone.replace(/\D/g, "").slice(-9);
}

export type ParsedSms = {
  txCode: string;
  amount: number;
  payerName: string;
  payerPhone: string;
  channel: "till" | "paybill";
};

/** Parse an incoming M-Pesa (Buy Goods) or Equity (Paybill) credit SMS. Returns null if not a credit. */
export function parsePaymentSms(sender: string, text: string): ParsedSms | null {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return null;
  if (/\b(you have sent|sent to|paid to|you have paid|withdraw|airtime)\b/i.test(t)) return null;
  const isEquity = /equity/i.test(sender) || /equity/i.test(t);

  const code =
    t.match(/\b([A-Z][A-Z0-9]{9})\b(?=\s+Confirmed)/)?.[1] ??
    t.match(/\bRef(?:erence)?(?:\s*(?:No|Number))?[:.\s]+([A-Z0-9]{8,14})\b/i)?.[1]?.toUpperCase();
  const amt = t.match(/(?:Ksh|KES)\.?\s?([\d,]+(?:\.\d{1,2})?)/i)?.[1];
  if (!code || !amt) return null;
  if (!/received|credited/i.test(t)) return null;

  const amount = Number(amt.replace(/,/g, ""));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const from = t.match(/from\s+([A-Za-z][A-Za-z .'-]*?)\s+((?:\+?254|0)[\d\s*]{8,13})/i);
  const phoneOnly = t.match(/(?:\+?254|\b0)[17][\d*]{8}/)?.[0] ?? "";
  const nameOnly = t.match(/from\s+([A-Za-z][A-Za-z .'-]*?)(?:\s+on\b|\s+via\b|\.|,|$)/i)?.[1] ?? "";

  return {
    txCode: code,
    amount,
    payerName: (from?.[1] ?? nameOnly).trim().toUpperCase(),
    payerPhone: (from?.[2] ?? phoneOnly).replace(/\s/g, ""),
    channel: isEquity ? "paybill" : "till",
  };
}

/** Credit an agency for a subscription payment row (idempotent per payment row). */
export async function applyPaymentToAgency(paymentId: number, agencyId: number) {
  return db.transaction(async (tx) => {
    const [pay] = await tx
      .select()
      .from(subscriptionPayments)
      .where(eq(subscriptionPayments.id, paymentId))
      .for("update")
      .limit(1);
    if (!pay) throw new Error("Payment not found");
    if (pay.status === "applied") throw new Error("Payment already applied");
    const [agency] = await tx.select().from(agencies).where(eq(agencies.id, agencyId)).limit(1);
    if (!agency) throw new Error("Agency not found");

    const [uc] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(units)
      .where(eq(units.agencyId, agencyId));
    const fee = monthlyFee(uc?.n ?? 0);
    const months = Math.floor(pay.amount / fee);

    if (months >= 1) {
      const base = Math.max(Date.now(), agency.paidUntil?.getTime() ?? 0);
      const paidUntil = new Date(base + months * 30 * 86400000);
      await tx.update(agencies).set({ paidUntil }).where(eq(agencies.id, agencyId));
    }
    await tx
      .update(subscriptionPayments)
      .set({ agencyId, monthsCredited: months, status: months >= 1 ? "applied" : "partial" })
      .where(eq(subscriptionPayments.id, paymentId));
    return { months, fee };
  });
}

export async function findAgencyForSms(parsed: ParsedSms, text: string) {
  const all = await db
    .select({ id: agencies.id, code: agencies.code, billingPhone: agencies.billingPhone })
    .from(agencies);
  const upper = text.toUpperCase();
  const byCode = all.find((a) => upper.includes(a.code));
  if (byCode) return byCode.id;
  const p = last9(parsed.payerPhone);
  if (p.length === 9 && !parsed.payerPhone.includes("*")) {
    const hits = all.filter((a) => last9(a.billingPhone) === p);
    if (hits.length === 1) return hits[0].id;
  }
  return null;
}
