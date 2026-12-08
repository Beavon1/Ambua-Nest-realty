import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { subscriptionPayments } from "@/db/schema";
import { applyPaymentToAgency, findAgencyForSms, parsePaymentSms } from "@/lib/billing";

export const dynamic = "force-dynamic";

function keyOk(provided: string | null) {
  const expected = process.env.TILL_SMS_KEY;
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request) {
  if (!process.env.TILL_SMS_KEY) {
    return NextResponse.json({ error: "TILL_SMS_KEY is not configured" }, { status: 503 });
  }
  if (!keyOk(req.headers.get("x-till-key"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  const sender = String(body.sender ?? "");
  const text = String(body.text ?? body.body ?? body.message ?? "");
  const date = String(body.date ?? "");

  const parsed = parsePaymentSms(sender, text);
  if (!parsed) return NextResponse.json({ ok: true, ignored: true });

  const agencyId = await findAgencyForSms(parsed, text);
  const [row] = await db
    .insert(subscriptionPayments)
    .values({
      agencyId: null,
      channel: parsed.channel,
      txCode: parsed.txCode,
      amount: parsed.amount,
      payerName: parsed.payerName,
      payerPhone: parsed.payerPhone,
      rawText: text.slice(0, 1000),
      smsDate: date.slice(0, 60),
      status: "unmatched",
    })
    .onConflictDoNothing({ target: subscriptionPayments.txCode })
    .returning();

  // Duplicate SMS (same transaction code) → already processed.
  if (!row) return NextResponse.json({ ok: true, duplicate: true });

  if (agencyId) {
    try {
      const r = await applyPaymentToAgency(row.id, agencyId);
      return NextResponse.json({ ok: true, matched: true, agencyId, monthsCredited: r.months });
    } catch {
      /* leave unmatched for manual assignment */
    }
  }
  return NextResponse.json({ ok: true, matched: false });
}
