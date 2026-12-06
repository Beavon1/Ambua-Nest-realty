import { db } from "@/db";
import { tenants, vacantUnits, notifications } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody, roleOf, denyRoles } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

/**
 * Vacate approval workflow
 *   POST { id, action: "request", vacateDate, notes }  — caretaker or admin → status stays Active, vacateRequestStatus = "Pending Approval"
 *   POST { id, action: "approve", note? }              — ADMIN ONLY → tenant becomes Vacant, unit listed under Vacant Units, caretaker notified
 *   POST { id, action: "reject", note }                — ADMIN ONLY → request Rejected (tenant stays Active), caretaker notified
 *   POST { id, action: "cancel" }                      — withdraw a pending request (caretaker/admin)
 */
export const POST = withApi(async (req: NextRequest) => {
  const role = denyRoles(req, ["landlord"], "vacate requests");
  const body = await readJsonBody(req);
  if (!body.id) return jsonError("id required", 400);
  if (String(body.id).startsWith("temp-")) return jsonError("Tenant not yet synced to cloud — sync first", 409);
  const action = String(body.action || "request").toLowerCase();
  const rows = await db.select().from(tenants).where(eq(tenants.id, body.id));
  if (!rows.length) return jsonError("Tenant not found", 404);
  const t: any = rows[0];
  const note = String(body.note || body.notes || "").trim();

  if (action === "request") {
    if (t.status === "Vacant" || t.status === "Vacated") return jsonError("Unit is already vacant", 409);
    if (t.vacateRequestStatus === "Pending Approval") return jsonError("A vacate request is already pending Admin approval", 409);
    const [row] = await db.update(tenants).set({
      vacateRequestStatus: "Pending Approval",
      vacateRequestDate: String(body.vacateDate || body.expectedMoveOut || "").trim(),
      vacateRequestNotes: note,
      vacateRequestedBy: role,
      vacateRequestedAt: new Date(),
      vacateReviewNote: "",
      updatedAt: new Date(),
    }).where(eq(tenants.id, t.id)).returning();
    try {
      await db.insert(notifications).values({ type: "vacate_request", title: `🚪 Vacate request: ${t.fullName} • H${t.houseNo} (${t.plotName})`, message: `${role === "caretaker" ? "Caretaker" : "Admin"} requested vacate for ${t.fullName}, House ${t.houseNo}, ${t.plotName}${row.vacateRequestDate ? ` on ${row.vacateRequestDate}` : ""}.${note ? ` Notes: ${note}` : ""} Approve or reject in ✅ Approvals.`, recipientRole: "admin", plotName: t.plotName, houseNo: t.houseNo, tenantName: t.fullName, phone: t.phone, tenantId: t.id, status: "unread" });
    } catch {}
    return jsonOk(row);
  }

  if (action === "cancel") {
    if (t.vacateRequestStatus !== "Pending Approval") return jsonError("No pending vacate request to cancel", 409);
    const [row] = await db.update(tenants).set({ vacateRequestStatus: "", vacateRequestDate: "", vacateRequestNotes: "", vacateRequestedBy: "", vacateRequestedAt: null, updatedAt: new Date() }).where(eq(tenants.id, t.id)).returning();
    return jsonOk(row);
  }

  // approve / reject are Admin/Manager only
  if (role !== "admin") return jsonError("Only Admin/Manager can approve or reject vacate requests.", 403);

  if (action === "reject") {
    const [row] = await db.update(tenants).set({ vacateRequestStatus: "Rejected", vacateReviewNote: note || "Not approved by Admin", updatedAt: new Date() }).where(eq(tenants.id, t.id)).returning();
    try {
      await db.insert(notifications).values({ type: "vacate_rejected", title: `❌ Vacate NOT approved: ${t.fullName} • H${t.houseNo}`, message: `${t.plotName} — vacate request for House ${t.houseNo} was not approved.${note ? ` Reason: ${note}` : ""} The tenant remains Active.`, recipientRole: "caretaker", plotName: t.plotName, houseNo: t.houseNo, tenantName: t.fullName, phone: t.phone, tenantId: t.id, status: "unread" });
    } catch {}
    return jsonOk(row);
  }

  if (action === "approve") {
    const [row] = await db.update(tenants).set({
      status: "Vacant",
      vacateRequestStatus: "Approved",
      vacateReviewNote: note,
      noticeDate: "", expectedMoveOut: "", noticeNotes: "",
      updatedAt: new Date(),
    }).where(eq(tenants.id, t.id)).returning();
    // List the unit as available (if not already)
    try {
      const existing = await db.select().from(vacantUnits).where(sql`${vacantUnits.plotName} = ${t.plotName} AND LOWER(${vacantUnits.houseNo}) = LOWER(${t.houseNo})`);
      if (!existing.length) {
        await db.insert(vacantUnits).values({ plotName: t.plotName, houseNo: t.houseNo, unitType: t.unitType || "Bed Sitter", monthlyRent: t.monthlyRent || 0, status: "Cleaning/Repairs", notes: `Previous tenant: ${t.fullName} (vacated ${row.vacateRequestDate || new Date().toISOString().slice(0, 10)})`, caretakerRoom: !!t.caretakerRoom, caretakerRoomNotes: t.caretakerRoomNotes || "", waterType: t.waterType || "Postpaid", waterMeterNo: t.waterMeterNo || "", powerType: t.powerType || "Prepaid", powerMeterNo: t.powerMeterNo || "" });
      }
    } catch {}
    try {
      await db.insert(notifications).values({ type: "vacate_approved", title: `✅ Vacate approved: H${t.houseNo} is now VACANT`, message: `${t.plotName} — ${t.fullName} has vacated House ${t.houseNo}. The unit is now available for a new tenant — you can onboard one from your Caretaker view.${note ? ` Note: ${note}` : ""}`, recipientRole: "caretaker", plotName: t.plotName, houseNo: t.houseNo, tenantName: t.fullName, phone: t.phone, tenantId: t.id, status: "unread" });
    } catch {}
    return jsonOk(row);
  }

  return jsonError("action must be request|approve|reject|cancel", 400);
});
