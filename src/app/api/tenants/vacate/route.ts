import { db } from "@/db";
import { tenants, vacantUnits, notifications } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody, roleOf, denyRoles } from "@/lib/api-utils";
import { agencyIdOf } from "@/lib/tenant";
import { and } from "drizzle-orm";

export const dynamic = "force-dynamic";

/** Official vacate acknowledgment — generated server-side so it is always stored with the notice. */
function ordinalDate(iso: string) {
  const d = new Date(iso + "T00:00:00");
  if (isNaN(d.getTime())) return iso;
  const day = d.getDate(); const sfx = ["th", "st", "nd", "rd"], v = day % 100;
  return `${day}${sfx[(v - 20) % 10] || sfx[v] || sfx[0]} ${d.toLocaleDateString("en-KE", { month: "short", year: "numeric" })}`;
}
function buildAck(t: any, dueDate: string) {
  const agency = "Ambua Nest Realty";
  return `Hello ${t.fullName}, ${agency} confirms receipt of your vacating notice for ${t.plotName} - House ${t.houseNo}. Please ensure you vacate and hand over the keys latest by ${ordinalDate(dueDate)} before 2:00 PM. Upon inspection and clearance of any damages or pending utility/rent balances, your refundable security deposit of KSh ${Number(t.securityDeposit || 0).toLocaleString("en-KE")} will be processed within 30 days after vacating. Thank you — ${agency} (Eldoret).`;
}

/**
 * Vacate approval workflow
 *   POST { id, action: "request", vacateDate, notes }  — caretaker or admin → status stays Active, vacateRequestStatus = "Pending Approval"
 *   POST { id, action: "approve", note? }              — ADMIN ONLY → tenant becomes Vacant, unit listed under Vacant Units, caretaker notified
 *   POST { id, action: "reject", note }                — ADMIN ONLY → request Rejected (tenant stays Active), caretaker notified
 *   POST { id, action: "cancel" }                      — withdraw a pending request (caretaker/admin)
 */
export const POST = withApi(async (req: NextRequest) => {
  const body = await readJsonBody(req);
  const action = String(body.action || "request").toLowerCase();
  // The ONLY write a Landlord may perform: acknowledging receipt of a vacate notice.
  const role = denyRoles(req, action === "landlord-ack" ? [] : ["landlord"], "vacate requests");
  if (!body.id) return jsonError("id required", 400);
  if (String(body.id).startsWith("temp-")) return jsonError("Tenant not yet synced to cloud — sync first", 409);
  const agencyId = await agencyIdOf(req);
  const rows = await db.select().from(tenants).where(and(eq(tenants.id, body.id), eq(tenants.agencyId, agencyId)));
  if (!rows.length) return jsonError("Tenant not found", 404);
  const t: any = rows[0];
  const note = String(body.note || body.notes || "").trim();

  /* ---------------- LOG a vacate notice (tenant gave notice by message/call) ---------------- */
  if (action === "log") {
    if (t.status === "Vacant" || t.status === "Vacated") return jsonError("Unit is already vacant", 409);
    const dueDate = String(body.vacateDueDate || body.vacateDate || "").trim();
    if (!dueDate) return jsonError("Expected vacate date required", 400);
    const rawVia = String(body.vacateNoticeVia || "").trim();
    const via = /in.?person/i.test(rawVia) ? "In-Person"
      : /phone|call/i.test(rawVia) ? "Phone Call"
      : /letter/i.test(rawVia) ? "Letter"
      : "Message (WhatsApp/SMS)";
    const noticeDate = String(body.vacateNoticeDate || new Date().toISOString().slice(0, 10)).trim();
    const cutoff = "14:00";
    const ref = `ANR-VAC-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const notes = String(body.notes || "").trim();
    const [row] = await db.update(tenants).set({
      status: "Notice Given",
      vacateNoticeDate: noticeDate,
      vacateNoticeVia: via,
      vacateDueDate: dueDate,
      vacateCutoffTime: cutoff,
      vacateNoticeNotes: notes,
      vacateNoticeLoggedBy: role,
      vacateNoticeLoggedAt: new Date(),
      vacateNoticeRef: ref,
      vacateAckMessage: String(body.ackMessage || "").trim() || buildAck(t, dueDate),
      landlordNoticeAckAt: null,
      landlordNoticeAckBy: "",
      noticeDate,
      expectedMoveOut: dueDate,
      noticeNotes: notes,
      updatedAt: new Date(),
    }).where(eq(tenants.id, t.id)).returning();
    try {
      await db.insert(notifications).values({ agencyId, type: "vacate_notice_logged", title: `🚪 Vacate Notice Logged — ${t.fullName} • H${t.houseNo}`, message: `${t.plotName} — ${t.fullName} gave notice via ${via}. Vacate & key handover due ${dueDate} by 2:00 PM (ref ${ref}).${notes ? ` Notes: ${notes}` : ""} Schedule the Move-Out condition photos before the deadline.`, recipientRole: "admin", plotName: t.plotName, houseNo: t.houseNo, tenantName: t.fullName, phone: t.phone, tenantId: t.id, status: "unread" });
      await db.insert(notifications).values({ agencyId, type: "vacate_notice_logged", title: `🚪 Move-Out due ${dueDate} by 2:00 PM — H${t.houseNo}`, message: `${t.plotName} — ${t.fullName} is vacating. Take Move-Out condition photos and inspect before 2:00 PM on ${dueDate}. Ref ${ref}.`, recipientRole: "caretaker", plotName: t.plotName, houseNo: t.houseNo, tenantName: t.fullName, phone: t.phone, tenantId: t.id, status: "unread" });
      await db.insert(notifications).values({ agencyId, type: "vacate_notice_logged", title: `🚪 Tenant vacating — H${t.houseNo} (${t.plotName})`, message: `${t.fullName} gave notice via ${via}. Due to vacate ${dueDate} by 2:00 PM. Deposit KSh ${Number(t.securityDeposit || 0).toLocaleString("en-KE")} refundable after inspection. Ref ${ref}.`, recipientRole: "landlord", plotName: t.plotName, houseNo: t.houseNo, tenantName: t.fullName, phone: t.phone, tenantId: t.id, status: "unread" });
    } catch {}
    return jsonOk(row, 201);
  }

  /* ---------------- LANDLORD acknowledges receipt (one tap) ---------------- */
  if (action === "landlord-ack") {
    if (role !== "landlord" && role !== "admin") return jsonError("Only the Landlord (or Admin) can record the landlord acknowledgment", 403);
    if (t.status === "Vacant" || t.status === "Vacated") return jsonError("Unit is already vacant", 409);
    if (t.landlordNoticeAckAt) return jsonError("Landlord has already acknowledged this notice", 409);
    const ackBy = "Benedict Nyatangi";
    const patch: any = { landlordNoticeAckAt: new Date(), landlordNoticeAckBy: ackBy, updatedAt: new Date() };
    let generated = false;

    // If no notice had been logged yet (tenant told the landlord directly), log it now:
    // deadline = 5th of next month, fixed 2:00 PM cutoff, 30-day deposit-refund rule.
    if (!t.vacateNoticeRef || !t.vacateDueDate) {
      const now = new Date();
      const thisMonth5 = new Date(now.getFullYear(), now.getMonth(), 5);
      const due = (now.getDate() < 5 ? thisMonth5 : new Date(now.getFullYear(), now.getMonth() + 1, 5));
      const dueIso = due.toISOString().slice(0, 10);
      const ref = `ANR-VAC-${now.getFullYear()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const rawVia = String(body.vacateNoticeVia || "").trim();
      const via = /phone|call/i.test(rawVia) ? "Phone Call"
        : /message|whatsapp|sms/i.test(rawVia) ? "Message (WhatsApp/SMS)"
        : /letter/i.test(rawVia) ? "Letter"
        : "In-Person";
      Object.assign(patch, {
        status: "Notice Given",
        vacateNoticeDate: now.toISOString().slice(0, 10),
        vacateNoticeVia: via,
        vacateDueDate: dueIso,
        vacateCutoffTime: "14:00",
        vacateNoticeNotes: String(body.notes || `Tenant gave notice directly to the Landlord (${ackBy}).`).trim(),
        vacateNoticeLoggedBy: "landlord",
        vacateNoticeLoggedAt: now,
        vacateNoticeRef: ref,
        vacateAckMessage: buildAck(t, dueIso),
        noticeDate: now.toISOString().slice(0, 10),
        expectedMoveOut: dueIso,
        noticeNotes: String(body.notes || "Tenant gave notice directly to the Landlord.").trim(),
      });
      generated = true;
    }
    const [row] = await db.update(tenants).set(patch).where(eq(tenants.id, t.id)).returning();
    try {
      const due = row.vacateDueDate;
      await db.insert(notifications).values({ agencyId, type: "landlord_notice_ack", title: `✓ Landlord acknowledged vacate notice — ${t.fullName} • H${t.houseNo}`, message: `${ackBy} acknowledged receipt of the vacating notice for ${t.fullName} (House ${t.houseNo}, ${t.plotName})${generated ? " — no notice had been logged, so it was created automatically" : ""}. Vacate & key handover due ${due} by 2:00 PM (ref ${row.vacateNoticeRef}). ${generated ? "Send the official WhatsApp confirmation message to the tenant." : ""}`.trim(), recipientRole: "admin", plotName: t.plotName, houseNo: t.houseNo, tenantName: t.fullName, phone: t.phone, tenantId: t.id, status: "unread" });
      await db.insert(notifications).values({ agencyId, type: "landlord_notice_ack", title: `✓ Landlord received notice — H${t.houseNo}`, message: `${t.plotName} — schedule the Move-Out condition photos on ${due} before 2:00 PM and inspect on key handover.`, recipientRole: "caretaker", plotName: t.plotName, houseNo: t.houseNo, tenantName: t.fullName, phone: t.phone, tenantId: t.id, status: "unread" });
      await db.insert(notifications).values({ agencyId, type: "landlord_notice_ack", title: `✓ Notice acknowledged by ${ackBy}`, message: `House ${t.houseNo}, ${t.plotName} — ${t.fullName}. Vacate due ${due} by 2:00 PM.`, recipientRole: "landlord", plotName: t.plotName, houseNo: t.houseNo, tenantName: t.fullName, phone: t.phone, tenantId: t.id, status: "unread" });
    } catch {}
    return jsonOk({ ...row, noticeGenerated: generated }, 201);
  }

  /* ---------------- ACK sent (one-tap WhatsApp / SMS / copy) ---------------- */
  if (action === "ack-sent") {
    const [row] = await db.update(tenants).set({ vacateAckSentAt: new Date(), updatedAt: new Date() }).where(eq(tenants.id, t.id)).returning();
    return jsonOk(row);
  }

  /* ---------------- REVERT a logged notice (Admin only) ---------------- */
  if (action === "revert-notice") {
    if (role !== "admin") return jsonError("Only Admin/Manager can revert a logged vacate notice", 403);
    if (t.vacateRequestStatus === "Approved") return jsonError("Vacate already approved — the unit is vacated", 409);
    const [row] = await db.update(tenants).set({
      status: "Active", noticeDate: "", expectedMoveOut: "", noticeNotes: "",
      vacateNoticeDate: "", vacateNoticeVia: "", vacateDueDate: "", vacateNoticeNotes: "",
      vacateNoticeRef: "", vacateAckMessage: "", vacateAckSentAt: null,
      landlordNoticeAckAt: null, landlordNoticeAckBy: "",
      updatedAt: new Date(),
    }).where(eq(tenants.id, t.id)).returning();
    return jsonOk(row);
  }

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
      await db.insert(notifications).values({ agencyId, type: "vacate_request", title: `🚪 Vacate request: ${t.fullName} • H${t.houseNo} (${t.plotName})`, message: `${role === "caretaker" ? "Caretaker" : "Admin"} requested vacate for ${t.fullName}, House ${t.houseNo}, ${t.plotName}${row.vacateRequestDate ? ` on ${row.vacateRequestDate}` : ""}.${note ? ` Notes: ${note}` : ""} Approve or reject in ✅ Approvals.`, recipientRole: "admin", plotName: t.plotName, houseNo: t.houseNo, tenantName: t.fullName, phone: t.phone, tenantId: t.id, status: "unread" });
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
