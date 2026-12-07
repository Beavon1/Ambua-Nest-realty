import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody } from "@/lib/api-utils";
import { verifySmsPayments, agencySmsKey } from "@/lib/sms-verify";

export const dynamic = "force-dynamic";

/**
 * POST /api/payments/sms-webhook — for an Android SMS forwarder app.
 * Auth: header `x-agency-key: <key>` (Settings → SMS webhook key) OR `?key=`.
 * Body: { text } | { message } | { sms } | { body } | raw string body.
 * Runs the SAME auto-match logic as the Landlord panel.
 */
export const POST = withApi(async (req: NextRequest) => {
  const url = new URL(req.url);
  const provided = (req.headers.get("x-agency-key") || req.headers.get("x-api-key") || url.searchParams.get("key") || "").trim();
  const expected = await agencySmsKey();
  if (!provided || provided !== expected) return jsonError("Unauthorized: bad or missing x-agency-key", 401);

  let text = "";
  try {
    const raw = await req.text();
    if (raw && raw.trim().startsWith("{")) {
      const body = JSON.parse(raw);
      text = String(body.text || body.sms || body.message || body.body || body.content || "").trim();
    } else {
      text = String(raw || "").trim();
    }
  } catch {
    return jsonError("Could not read the SMS payload", 400);
  }
  if (!text) return jsonError("No SMS text in the request", 400);
  const summary = await verifySmsPayments(text, "webhook", "Android SMS forwarder");
  return jsonOk({ ok: true, ...summary });
});

export const GET = withApi(async () => jsonOk({ ok: true, endpoint: "sms-webhook", method: "POST", header: "x-agency-key", description: "Forward M-Pesa/HFC bank SMS here for automatic payment verification." }));
