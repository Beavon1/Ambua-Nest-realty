import { db } from "@/db";
import { payments, tenants, notifications } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody, roleOf, denyRoles } from "@/lib/api-utils";
import { agencyIdOf } from "@/lib/tenant";
import { and } from "drizzle-orm";

export const dynamic = "force-dynamic";

export const GET = withApi(async (req: NextRequest) => {
  const agencyId = await agencyIdOf(req);
  const rows = await db.select().from(payments).where(eq(payments.agencyId, agencyId)).orderBy(sql`${payments.paymentDate} DESC`, sql`${payments.createdAt} DESC`);
  return jsonOk(rows);
});

export const POST = withApi(async (req: NextRequest) => {
  const role = denyRoles(req, ["landlord", "tenant"], "recording payments");
  const agencyId = await agencyIdOf(req);
  const body = await readJsonBody(req);
  if (!body.tenantId && !body.tenantName) return jsonError("Tenant required", 400);
  if (!body.amount || Number(body.amount) <= 0) return jsonError("Valid amount required", 400);
  if (!body.forMonth) return jsonError("For Month required", 400);

  // Duplicate txn code protection (case-insensitive)
  const txn = (body.txnCode || "").trim();
  if (txn) {
    const dup = await db.select().from(payments).where(sql`${payments.agencyId} = ${agencyId} AND LOWER(${payments.txnCode}) = LOWER(${txn})`);
    if (dup.length) {
      return jsonError(`Duplicate transaction code: ${txn} already used in receipt ${dup[0].receiptCode} for ${dup[0].tenantName}`, 409, { duplicateOf: dup[0] });
    }
  }

  // Resolve tenant snapshot
  let tenantRow: any = null;
  if (body.tenantId && !String(body.tenantId).startsWith("temp-")) {
    const found = await db.select().from(tenants).where(and(eq(tenants.id, body.tenantId), eq(tenants.agencyId, agencyId)));
    if (found.length) tenantRow = found[0];
  }

  let receiptCode = (body.receiptCode || "").trim() || `ANR-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  // Receipt uniqueness — regenerate instead of failing when a client-side code collides
  const dupReceipt = await db.select().from(payments).where(eq(payments.receiptCode, receiptCode));
  if (dupReceipt.length) {
    receiptCode = `ANR-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}${Date.now().toString(36).slice(-2).toUpperCase()}`;
  }

  // Caretaker submissions ALWAYS enter the approval queue
  const status = role === "caretaker" || body.status === "Pending" ? "Pending" : "Approved";
  const [row] = await db.insert(payments).values({
    agencyId,
    tenantId: tenantRow?.id || null,
    plotName: body.plotName || tenantRow?.plotName || "",
    houseNo: body.houseNo || tenantRow?.houseNo || "",
    tenantName: body.tenantName || tenantRow?.fullName || "",
    phone: body.phone || tenantRow?.phone || "",
    amount: Number(body.amount),
    forMonth: body.forMonth,
    channel: body.channel || "M-Pesa Paybill",
    txnCode: txn,
    receiptCode,
    paymentDate: body.paymentDate || new Date().toISOString().slice(0, 10),
    notes: body.notes || "",
    status,
    approvedAt: status === "Approved" ? new Date() : null,
    reviewNote: "",
    payerPhone: String(body.payerPhone || "").trim(),
    paidTime: String(body.paidTime || "").trim(),
    mpesaMessage: String(body.mpesaMessage || "").trim().slice(0, 2000),
    submittedBy: role === "caretaker" ? "caretaker" : "admin",
  }).returning();

  // Caretaker entry → Admin inbox (best-effort; never blocks the save)
  if (status === "Pending") {
    try {
      const fmt = (n: number) => `KSh ${Number(n || 0).toLocaleString("en-KE")}`;
      await db.insert(notifications).values({
        type: "payment_pending",
        title: `⏳ New caretaker entry: ${row.tenantName} • H${row.houseNo} • ${fmt(row.amount)}`,
        message: `${row.plotName} — ${row.tenantName} (House ${row.houseNo}) paid ${fmt(row.amount)}${row.txnCode ? ` • Code ${row.txnCode}` : ""}${row.payerPhone ? ` • from ${row.payerPhone}` : ""}${row.paidTime ? ` at ${row.paidTime}` : ""} for ${row.forMonth}. Awaiting your approval in the ✅ Approvals tab.`,
        recipientRole: "admin",
        agencyId,
        plotName: row.plotName,
        houseNo: row.houseNo,
        tenantName: row.tenantName,
        phone: row.phone,
        amount: row.amount,
        paymentId: row.id,
        tenantId: row.tenantId,
        status: "unread",
      });
    } catch (e) { console.warn("[payments] notification insert skipped:", (e as any)?.message); }
  }
  return jsonOk(row, 201);
});

export const PUT = withApi(async (req: NextRequest) => {
  denyRoles(req, ["caretaker", "landlord", "tenant"], "editing payments");
  const agencyId = await agencyIdOf(req);
  const body = await readJsonBody(req);
  if (!body.id) return jsonError("id required", 400);
  if (!body.amount || Number(body.amount) <= 0) return jsonError("Valid amount required", 400);
  if (!body.forMonth) return jsonError("For Month required", 400);

  const txn = (body.txnCode || "").trim();
  if (txn) {
    const dup = await db.select().from(payments).where(sql`${payments.agencyId} = ${agencyId} AND LOWER(${payments.txnCode}) = LOWER(${txn}) AND ${payments.id} != ${body.id}`);
    if (dup.length) {
      return jsonError(`Duplicate transaction code: ${txn} already used in receipt ${dup[0].receiptCode} for ${dup[0].tenantName}`, 409);
    }
  }

  const receiptCode = (body.receiptCode || "").trim();
  if (receiptCode) {
    const dupReceipt = await db.select().from(payments).where(sql`${payments.receiptCode} = ${receiptCode} AND ${payments.id} != ${body.id}`);
    if (dupReceipt.length) return jsonError(`Receipt code ${receiptCode} already exists`, 409);
  }

  let tenantRow: any = null;
  if (body.tenantId && !String(body.tenantId).startsWith("temp-")) {
    const found = await db.select().from(tenants).where(and(eq(tenants.id, body.tenantId), eq(tenants.agencyId, agencyId)));
    if (found.length) tenantRow = found[0];
  }

  const updateData: any = {
    tenantId: tenantRow?.id || null,
    plotName: body.plotName || tenantRow?.plotName || "",
    houseNo: body.houseNo || tenantRow?.houseNo || "",
    tenantName: body.tenantName || tenantRow?.fullName || "",
    phone: body.phone || tenantRow?.phone || "",
    amount: Number(body.amount),
    forMonth: body.forMonth,
    channel: body.channel || "M-Pesa Paybill",
    txnCode: txn,
    receiptCode: receiptCode || undefined,
    paymentDate: body.paymentDate,
    notes: body.notes || "",
  };
  if (body.status === "Approved") { updateData.status = "Approved"; updateData.approvedAt = new Date(); }
  else if (["Pending", "Under Review", "Not Approved"].includes(body.status)) { updateData.status = body.status; updateData.approvedAt = null; }
  if (typeof body.reviewNote === "string") updateData.reviewNote = body.reviewNote;
  if (typeof body.payerPhone === "string") updateData.payerPhone = body.payerPhone.trim();
  if (typeof body.paidTime === "string") updateData.paidTime = body.paidTime.trim();
  if (typeof body.mpesaMessage === "string") updateData.mpesaMessage = body.mpesaMessage.trim().slice(0, 2000);

  const [row] = await db.update(payments).set(updateData).where(and(eq(payments.id, body.id), eq(payments.agencyId, agencyId))).returning();
  if (!row) return jsonError("Payment not found", 404);
  return jsonOk(row);
});

export const DELETE = withApi(async (req: NextRequest) => {
  denyRoles(req, ["caretaker", "landlord", "tenant"], "deleting payments");
  const agencyId = await agencyIdOf(req);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return jsonError("id required", 400);
  if (id.startsWith("temp-")) return jsonOk({ ok: true, skipped: "temp id" });
  await db.delete(payments).where(and(eq(payments.id, id), eq(payments.agencyId, agencyId)));
  return jsonOk({ ok: true });
});
