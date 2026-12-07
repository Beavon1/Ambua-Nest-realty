import { db } from "@/db";
import { agencies } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody } from "@/lib/api-utils";
import { resolveAgency, PLANS, planOf } from "@/lib/tenant";
import { TILL_NUMBER, TILL_NAME, tillConfig } from "@/lib/subscription-pay";

export const dynamic = "force-dynamic";

/** POST { agencyId, phone, months? } — Daraja STK Push hook for subscription renewals (Platform Owner). */
export const POST = withApi(async (req: NextRequest) => {
  const me = await resolveAgency(req);
  if (!me.isPrimary) return jsonError("Platform Owner access only", 403);
  const body = await readJsonBody(req);
  const rows = await db.select().from(agencies).where(eq(agencies.id, String(body.agencyId || "")));
  const a: any = rows[0];
  if (!a) return jsonError("Agency not found", 404);
  const months = Math.max(1, Math.min(12, Number(body.months) || 1));
  const amount = months * (a.monthlyFeeKes || PLANS[planOf(a.plan)].monthlyFeeKes);
  const key = process.env.DARAJA_CONSUMER_KEY, secret = process.env.DARAJA_CONSUMER_SECRET, shortcode = process.env.DARAJA_SHORTCODE, passkey = process.env.DARAJA_PASSKEY, env = process.env.DARAJA_ENV || "sandbox";
  if (!key || !secret || !shortcode || !passkey) {
    const cfg = tillConfig(a);
    return jsonOk({
      ok: false, configured: false, amount,
      till: { tillNumber: cfg.tillNumber || TILL_NUMBER, tillName: cfg.tillName || TILL_NAME, method: "M-Pesa Buy Goods (Till)" },
      agency: { id: a.id, name: a.name },
      message: `Daraja is not configured (optional). Pay via M-Pesa Buy Goods — Till Number: ${cfg.tillNumber || TILL_NUMBER} (Till Name: ${cfg.tillName || TILL_NAME}) for KSh ${amount.toLocaleString("en-KE")}, then send the M-Pesa confirmation code to the platform owner — or paste it in the workspace renewal box to auto-renew.`,
    });
  }
  try {
    const base = env === "production" ? "https://api.safaricom.co.ke" : "https://sandbox.safaricom.co.ke";
    const auth = Buffer.from(`${key}:${secret}`).toString("base64");
    const tr = await fetch(`${base}/oauth/v1/generate?grant_type=client_credentials`, { headers: { Authorization: `Basic ${auth}` } });
    const token: any = await tr.json();
    const ts = new Date().toISOString().replace(/[-T:.Z]/g, "").slice(0, 14);
    const password = Buffer.from(`${shortcode}${passkey}${ts}`).toString("base64");
    const phone = String(body.phone || a.phone || "").replace(/\D/g, "").replace(/^0/, "254");
    const pr = await fetch(`${base}/mpesa/stkpush/v1/processrequest`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ BusinessShortCode: shortcode, Password: password, Timestamp: ts, TransactionType: "CustomerPayBillOnline", Amount: amount, PartyA: phone, PartyB: shortcode, PhoneNumber: phone, CallBackURL: `${process.env.NEXT_PUBLIC_BASE_URL || ""}/api/platform/stk-push`, AccountReference: `ANR-${a.slug}`.slice(0, 12), TransactionDesc: `${months} month subscription` }),
    });
    const data = await pr.json();
    return jsonOk({ ok: pr.ok, configured: true, amount, months, agency: { id: a.id, name: a.name }, daraja: data });
  } catch (err: any) {
    return jsonError(`Daraja request failed: ${err?.message || err}`, 502);
  }
});

export const GET = withApi(async () => jsonOk({ ok: true, endpoint: "stk-push", method: "POST", body: { agencyId: "uuid", phone: "07XXXXXXXX", months: 1 }, till: { tillNumber: TILL_NUMBER, tillName: TILL_NAME, method: "M-Pesa Buy Goods (Till)" } }));
