import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody } from "@/lib/api-utils";
import { sql } from "drizzle-orm";

const sqlRawKeyLookup = (key: string) => sql`select agency_id from settings where sms_webhook_key = ${key} limit 1`;
import { verifySmsPayments, agencySmsKey } from "@/lib/sms-verify";
import { db as db2 } from "@/db";
import { agencies } from "@/db/schema";
import { eq as eq2 } from "drizzle-orm";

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
  // Multi-tenant: the key identifies the agency. A per-agency key is stored in that agency's settings.
  let matchedAgencyId: string | undefined;
  if (provided) {
    const rows = await db2.execute(sqlRawKeyLookup(provided));
    const hit: any = ((rows as any).rows ?? (rows as any))?.[0];
    if (hit?.agency_id) matchedAgencyId = hit.agency_id;
  }
  if (!matchedAgencyId) {
    // Fallback to the single legacy/primary agency key
    const expected = await agencySmsKey();
    if (!provided || provided !== expected) return jsonError("Unauthorized: bad or missing x-agency-key", 401);
  }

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
  const summary = await verifySmsPayments(text, "webhook", "Android SMS forwarder", matchedAgencyId);
  return jsonOk({ ok: true, ...summary });
});

export const GET = withApi(async () => jsonOk({ ok: true, endpoint: "sms-webhook", method: "POST", header: "x-agency-key", description: "Forward M-Pesa/HFC bank SMS here for automatic payment verification." }));
