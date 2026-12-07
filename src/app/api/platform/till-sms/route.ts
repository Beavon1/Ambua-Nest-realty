import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError } from "@/lib/api-utils";
import { platformWebhookKey, parseTillSms, storeTillReceipt, autoApproveMatchingClaims, TILL_NUMBER } from "@/lib/subscription-pay";

export const dynamic = "force-dynamic";

/**
 * POST /api/platform/till-sms — Android SMS forwarder from the Till notification phone.
 * Auth: header `x-till-key` (or `x-api-key`, or ?key=) = the Platform Webhook Key shown on /platform.
 * Body: { text | message | sms | body | content } or raw text.
 * Parses the 10-char M-Pesa code + KSh amount, stores it in till_receipts (duplicates ignored)
 * and auto-approves any matching pending agent claim.
 */
export const POST = withApi(async (req: NextRequest) => {
  const url = new URL(req.url);
  const provided = (req.headers.get("x-till-key") || req.headers.get("x-api-key") || url.searchParams.get("key") || "").trim();
  const expected = await platformWebhookKey();
  if (!provided || provided !== expected) return jsonError("Unauthorized: bad or missing x-till-key", 401);

  let text = "";
  try {
    const raw = await req.text();
    if (raw && raw.trim().startsWith("{")) {
      const b = JSON.parse(raw);
      text = String(b.text || b.message || b.sms || b.body || b.content || "").trim();
    } else text = String(raw || "").trim();
  } catch { return jsonError("Could not read the SMS payload", 400); }
  if (!text) return jsonError("No SMS text in the request", 400);

  const parsed = parseTillSms(text);
  if (!parsed.valid) return jsonError(`Could not use this SMS: ${parsed.reason}`, 422, { parsed });

  const stored = await storeTillReceipt(parsed, "webhook");
  if (stored.duplicate) {
    const approved = await autoApproveMatchingClaims(parsed);
    return jsonOk({ ok: true, duplicate: true, code: parsed.code, amount: parsed.amount, message: "Code already received — no duplicate saved.", autoApproved: approved });
  }
  const approved = await autoApproveMatchingClaims(parsed);
  return jsonOk({ ok: true, saved: true, code: parsed.code, amount: parsed.amount, till: TILL_NUMBER, receiptId: stored.receipt?.id, autoApproved: approved });
});

export const GET = withApi(async () => jsonOk({ ok: true, endpoint: "till-sms", method: "POST", header: "x-till-key", tillNumber: TILL_NUMBER, description: "Forward M-Pesa Buy Goods Till confirmation SMS here to record subscription receipts." }));
