import { db } from "@/db";
import { notifications, tenants } from "@/db/schema";
import { sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

/**
 * Receives inbound WhatsApp replies from the gateway (WEBHOOK_URL) and files them
 * as Admin 🔔 notifications. Verify with WHATSAPP_WEBHOOK_SECRET (falls back to WHATSAPP_GATEWAY_KEY).
 */
export const POST = withApi(async (req: NextRequest) => {
  const expected = process.env.WHATSAPP_WEBHOOK_SECRET || process.env.WHATSAPP_GATEWAY_KEY || "";
  const got = req.headers.get("x-gateway-secret") || req.headers.get("x-api-key") || "";
  if (!expected) return jsonError("Webhook disabled: set WHATSAPP_WEBHOOK_SECRET (or WHATSAPP_GATEWAY_KEY) on the website service", 503);
  if (got !== expected) return jsonError("Unauthorized webhook (bad x-gateway-secret)", 401);

  const body = await readJsonBody(req);
  if (body.event && body.event !== "message") return jsonOk({ ok: true, ignored: body.event });
  const phone: string = String(body.phone || "").trim();
  const text: string = String(body.text || "").trim();
  if (!phone) return jsonError("phone required", 400);

  // Match the sender to a tenant by last 9 digits so the notification carries plot/house context
  const last9 = phone.replace(/\D/g, "").slice(-9);
  let tenant: any = null;
  if (last9.length === 9) {
    const rows = await db.select().from(tenants).where(sql`RIGHT(REGEXP_REPLACE(${tenants.phone}, '\\D', '', 'g'), 9) = ${last9}`).limit(1);
    tenant = rows[0] || null;
  }
  const who = tenant ? `${tenant.fullName} (H${tenant.houseNo}, ${tenant.plotName})` : (body.name ? `${body.name} (${phone})` : phone);
  const [row] = await db.insert(notifications).values({
    type: tenant ? "whatsapp_reply_tenant" : "whatsapp_reply_client",
    title: `💬 WhatsApp reply from ${who}`,
    message: text || (body.hasMedia ? "[media message]" : "[empty message]"),
    recipientRole: "admin",
    plotName: tenant?.plotName || "",
    houseNo: tenant?.houseNo || "",
    tenantName: tenant?.fullName || body.name || "",
    phone,
    amount: 0,
    tenantId: tenant?.id || null,
    status: "unread",
  }).returning();
  return jsonOk({ ok: true, notificationId: row.id, matchedTenant: !!tenant });
});

export async function GET() {
  return Response.json({ ok: true, endpoint: "whatsapp-webhook", method: "POST", header: "x-gateway-secret" });
}
