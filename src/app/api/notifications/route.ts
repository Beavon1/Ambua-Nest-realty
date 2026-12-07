import { db } from "@/db";
import { notifications } from "@/db/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody } from "@/lib/api-utils";
import { agencyIdOf } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const ROLES = ["admin", "caretaker", "landlord"] as const;

/**
 * GET /api/notifications?role=admin|caretaker|landlord&plot=<plotName>&unread=1&limit=50
 * Always returns JSON: { items: Notification[], unread: number }
 */
export const GET = withApi(async (req: NextRequest) => {
  const { searchParams } = new URL(req.url);
  const role = (searchParams.get("role") || "").toLowerCase();
  const plot = searchParams.get("plot") || "";
  const unreadOnly = searchParams.get("unread") === "1";
  const limit = Math.min(200, Math.max(1, Number(searchParams.get("limit")) || 50));

  const agencyId = await agencyIdOf(req);
  const conds: any[] = [eq(notifications.agencyId, agencyId)];
  if (role && (ROLES as readonly string[]).includes(role)) conds.push(eq(notifications.recipientRole, role));
  if (plot) conds.push(eq(notifications.plotName, plot));
  if (unreadOnly) conds.push(eq(notifications.status, "unread"));

  const where = and(...conds);
  const items = await db.select().from(notifications).where(where).orderBy(desc(notifications.createdAt)).limit(limit);

  const unreadConds: any[] = [eq(notifications.status, "unread"), eq(notifications.agencyId, agencyId)];
  if (role && (ROLES as readonly string[]).includes(role)) unreadConds.push(eq(notifications.recipientRole, role));
  if (plot) unreadConds.push(eq(notifications.plotName, plot));
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(notifications).where(and(...unreadConds));

  return jsonOk({ items, unread: Number(count) || 0 });
});

/** POST /api/notifications — create a notification (body: title, message, recipientRole, type, plotName, ...) */
export const POST = withApi(async (req: NextRequest) => {
  const agencyId = await agencyIdOf(req);
  const body = await readJsonBody(req);
  const title = String(body.title || "").trim();
  const message = String(body.message || "").trim();
  if (!title && !message) return jsonError("title or message required", 400);
  const recipientRole = (ROLES as readonly string[]).includes(String(body.recipientRole || "").toLowerCase()) ? String(body.recipientRole).toLowerCase() : "admin";
  const [row] = await db.insert(notifications).values({
    agencyId,
    type: body.type || "info",
    title: title || message.slice(0, 80),
    message,
    recipientRole,
    plotName: body.plotName || "",
    houseNo: body.houseNo || "",
    tenantName: body.tenantName || "",
    phone: body.phone || "",
    amount: Number(body.amount) || 0,
    paymentId: body.paymentId && !String(body.paymentId).startsWith("temp-") ? body.paymentId : null,
    tenantId: body.tenantId && !String(body.tenantId).startsWith("temp-") ? body.tenantId : null,
    status: "unread",
  }).returning();
  return jsonOk(row, 201);
});

/**
 * PUT /api/notifications
 *  { id, status: "read"|"unread" }                → mark one
 *  { markAllRead: true, role?, plot? }            → mark many
 */
export const PUT = withApi(async (req: NextRequest) => {
  const agencyId = await agencyIdOf(req);
  const body = await readJsonBody(req);
  if (body.markAllRead) {
    const conds: any[] = [eq(notifications.status, "unread"), eq(notifications.agencyId, agencyId)];
    if (body.role && (ROLES as readonly string[]).includes(String(body.role))) conds.push(eq(notifications.recipientRole, String(body.role)));
    if (body.plot) conds.push(eq(notifications.plotName, String(body.plot)));
    const rows = await db.update(notifications).set({ status: "read", readAt: new Date() }).where(and(...conds)).returning({ id: notifications.id });
    return jsonOk({ ok: true, updated: rows.length });
  }
  if (!body.id) return jsonError("id required (or markAllRead: true)", 400);
  const status = body.status === "unread" ? "unread" : "read";
  const [row] = await db.update(notifications).set({ status, readAt: status === "read" ? new Date() : null }).where(and(eq(notifications.id, body.id), eq(notifications.agencyId, agencyId))).returning();
  if (!row) return jsonError("Notification not found", 404);
  return jsonOk(row);
});

/** DELETE /api/notifications?id=<uuid>  or  ?all=1&role=&plot=  (clear) */
export const DELETE = withApi(async (req: NextRequest) => {
  const agencyId = await agencyIdOf(req);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (id) {
    await db.delete(notifications).where(and(eq(notifications.id, id), eq(notifications.agencyId, agencyId)));
    return jsonOk({ ok: true });
  }
  if (searchParams.get("all") === "1") {
    const role = searchParams.get("role") || "";
    const plot = searchParams.get("plot") || "";
    const conds: any[] = [eq(notifications.agencyId, agencyId)];
    if (role && (ROLES as readonly string[]).includes(role)) conds.push(eq(notifications.recipientRole, role));
    if (plot) conds.push(eq(notifications.plotName, plot));
    const rows = await db.delete(notifications).where(and(...conds)).returning({ id: notifications.id });
    return jsonOk({ ok: true, deleted: rows.length });
  }
  return jsonError("id or all=1 required", 400);
});
