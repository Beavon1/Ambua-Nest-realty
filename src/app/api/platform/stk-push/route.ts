import { NextRequest, NextResponse } from "next/server";
import { resolveAuthenticatedAgency } from "@/lib/tenant";
import { TILL_NAME, TILL_NUMBER } from "@/lib/types";
import { jsonError } from "@/lib/api-utils";
import { normalizeKenyanPhone254 } from "@/lib/messages";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    if (!agency) return jsonError("Unauthorized", 401);

    const body = await req.json().catch(() => null);
    const phone = normalizeKenyanPhone254(String(body?.phone || agency.phone));
    const amount = Number(body?.amount || agency.monthlyFee || 1500);

    const hasDaraja = Boolean(
      process.env.DARAJA_CONSUMER_KEY &&
        process.env.DARAJA_CONSUMER_SECRET &&
        process.env.DARAJA_SHORTCODE &&
        process.env.DARAJA_PASSKEY
    );

    if (!hasDaraja) {
      return NextResponse.json({
        ok: true,
        mode: "manual_till_fallback",
        paymentMethod: "Safaricom M-Pesa Buy Goods (Till Number)",
        tillNumber: TILL_NUMBER,
        tillName: TILL_NAME,
        amount,
        phone,
        instructions: `Pay via M-Pesa Buy Goods — Till Number: ${TILL_NUMBER} (Till Name: ${TILL_NAME}), then paste your M-Pesa confirmation message below to auto-renew.`,
      });
    }

    // Daraja STK Push hook ready for when DARAJA_* env vars are added
    const auth = Buffer.from(
      `${process.env.DARAJA_CONSUMER_KEY}:${process.env.DARAJA_CONSUMER_SECRET}`
    ).toString("base64");
    const envBase =
      process.env.DARAJA_ENV === "production"
        ? "https://api.safaricom.co.ke"
        : "https://sandbox.safaricom.co.ke";

    const tokenRes = await fetch(
      `${envBase}/oauth/v1/generate?grant_type=client_credentials`,
      { headers: { Authorization: `Basic ${auth}` } }
    );
    const tokenJson = (await tokenRes.json().catch(() => ({}))) as {
      access_token?: string;
    };

    if (!tokenJson.access_token) {
      return NextResponse.json({
        ok: true,
        mode: "manual_till_fallback",
        tillNumber: TILL_NUMBER,
        tillName: TILL_NAME,
        amount,
        instructions: `Pay via M-Pesa Buy Goods — Till Number: ${TILL_NUMBER} (Till Name: ${TILL_NAME}).`,
      });
    }

    const timestamp = new Date()
      .toISOString()
      .replace(/[-:TZ.]/g, "")
      .slice(0, 14);
    const shortcode = process.env.DARAJA_SHORTCODE!;
    const passkey = process.env.DARAJA_PASSKEY!;
    const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString("base64");

    const stkRes = await fetch(`${envBase}/mpesa/stkpush/v1/processrequest`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenJson.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        BusinessShortCode: shortcode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: "CustomerBuyGoodsOnline",
        Amount: amount,
        PartyA: phone,
        PartyB: TILL_NUMBER,
        PhoneNumber: phone,
        CallBackURL: process.env.DARAJA_CALLBACK_URL || "https://example.com/callback",
        AccountReference: agency.slug.slice(0, 12),
        TransactionDesc: `Subscription ${agency.name}`,
      }),
    });

    const stkData = await stkRes.json().catch(() => ({}));
    return NextResponse.json({
      ok: true,
      mode: "daraja_stk",
      tillNumber: TILL_NUMBER,
      tillName: TILL_NAME,
      stkData,
    });
  } catch (err) {
    console.error("POST /api/platform/stk-push error:", err);
    return jsonError(err instanceof Error ? err.message : "STK push failed.", 500);
  }
}
