import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { agencies, subscriptionPayments } from "@/db/schema";
import { fail, requirePlatform } from "@/lib/auth";
import { applyPaymentToAgency } from "@/lib/billing";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await requirePlatform();
  if ("error" in g) return g.error;
  const rows = await db
    .select()
    .from(subscriptionPayments)
    .orderBy(desc(subscriptionPayments.id))
    .limit(100);
  const ag = await db.select({ id: agencies.id, name: agencies.name }).from(agencies);
  const names = new Map(ag.map((a) => [a.id, a.name]));
  return NextResponse.json({
    payments: rows.map((p) => ({
      id: p.id,
      channel: p.channel,
      txCode: p.txCode,
      amount: p.amount,
      payerName: p.payerName,
      payerPhone: p.payerPhone,
      smsDate: p.smsDate,
      status: p.status,
      monthsCredited: p.monthsCredited,
      agencyId: p.agencyId,
      agencyName: p.agencyId ? (names.get(p.agencyId) ?? "") : "",
      createdAt: p.createdAt,
    })),
  });
}

// Manually assign an unmatched payment to an agency.
export async function POST(req: Request) {
  const g = await requirePlatform();
  if ("error" in g) return g.error;
  const body = await req.json().catch(() => ({}));
  const paymentId = Number(body.paymentId);
  const agencyId = Number(body.agencyId);
  if (!paymentId || !agencyId) return fail("Payment and agency are required");
  try {
    const r = await applyPaymentToAgency(paymentId, agencyId);
    return NextResponse.json({ ok: true, monthsCredited: r.months, monthlyFee: r.fee });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Failed", 400);
  }
}
