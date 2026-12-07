import { db } from "@/db";
import { payments, notifications } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody, denyRoles } from "@/lib/api-utils";
import { agencyIdOf } from "@/lib/tenant";
import { and } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * Two-stage approval flow:
 *   Pending / Under Review  →  Approved | Not Approved
 * action: "approve" | "reject" | "review" | "pending"
 */
const ACTION_TO_STATUS: Record<string, string> = {
  approve: "Approved",
  reject: "Not Approved",
  review: "Under Review",
  pending: "Pending",
};

export const POST = withApi(async (req: NextRequest) => {
  denyRoles(req, ["caretaker", "landlord", "tenant"], "approving or rejecting payments");
  const agencyId = await agencyIdOf(req);
  const body = await readJsonBody(req);
  if (!body.id) return jsonError("id required", 400);
  if (String(body.id).startsWith("temp-")) return jsonError("This entry has not synced to the cloud yet — sync first, then approve.", 409);
  const action = String(body.action || "approve").toLowerCase();
  const status = ACTION_TO_STATUS[action];
  if (!status) return jsonError("action must be approve|reject|review|pending", 400);

  const note = String(body.note || "").trim();
  const [row] = await db
    .update(payments)
    .set({
      status,
      approvedAt: status === "Approved" ? new Date() : null,
      reviewNote: note || (status === "Not Approved" ? "Not approved by Admin" : status === "Under Review" ? "Under review by Admin" : ""),
    })
    .where(and(eq(payments.id, body.id), eq(payments.agencyId, agencyId)))
    .returning();
  if (!row) return jsonError("Payment not found", 404);

  // Best-effort notification to the caretaker/plot inbox — never fails the approval itself
  try {
    const fmt = (n: number) => `KSh ${Number(n || 0).toLocaleString("en-KE")}`;
    const emoji = status === "Approved" ? "✅" : status === "Not Approved" ? "❌" : status === "Under Review" ? "🔎" : "⏳";
    await db.insert(notifications).values({
      type: status === "Approved" ? "payment_approved" : status === "Not Approved" ? "payment_not_approved" : status === "Under Review" ? "payment_under_review" : "payment_pending",
      title: `${emoji} ${status}: ${row.tenantName} • H${row.houseNo} • ${fmt(row.amount)}`,
      message: `${row.plotName} — ${row.tenantName} (House ${row.houseNo}) ${fmt(row.amount)}${row.txnCode ? ` • Code ${row.txnCode}` : ""} • Receipt ${row.receiptCode} is now ${status}.${note ? ` Note: ${note}` : ""}`,
      recipientRole: "caretaker",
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
  } catch (e) { console.warn("[approve] notification insert skipped:", (e as any)?.message); }

  return jsonOk(row);
});
