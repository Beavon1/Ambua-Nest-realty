import { db } from "@/db";
import { payments, notifications } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

/**
 * Payment review actions (manual — never sends WhatsApp in the background):
 *  - approve            : status "Approved"      (reviewedBy, reviewNotes, approvedAt, reviewedAt)
 *  - reject             : status "Not Approved"  (reviewedBy, reviewNotes, reviewedAt)
 *  - pending            : status "Pending"       (back to Pending / Under Review)
 *  - batch_approve      : ids[] -> "Approved"    (landlord "Confirm & Approve All Payments Received")
 *  - notified_under_review : stamps notifiedUnderReviewAt (user tapped the WhatsApp button)
 *  - notified_confirmed    : stamps notifiedConfirmedAt
 * Every status change also writes an in-app notification row.
 */
export async function POST(req: NextRequest) {
  const body = await req.json();
  const action = body.action || "approve";
  const reviewedBy = (body.reviewedBy || "Admin").toString().slice(0, 60);
  const reviewNotes = (body.reviewNotes || "").toString().slice(0, 500);
  const now = new Date();

  const notify = async (p: typeof payments.$inferSelect, type: string, title: string, message: string) => {
    await db.insert(notifications).values({
      type, title, message,
      paymentId: p.id, tenantId: p.tenantId || null,
      tenantName: p.tenantName, plotName: p.plotName, houseNo: p.houseNo, phone: p.phone,
    });
  };

  if (action === "batch_approve") {
    const ids: string[] = Array.isArray(body.ids) ? body.ids : [];
    if (!ids.length) return NextResponse.json({ error: "ids[] required" }, { status: 400 });
    const rows = await db.update(payments)
      .set({ status: "Approved", approvedAt: now, reviewedAt: now, reviewedBy, reviewNotes })
      .where(inArray(payments.id, ids)).returning();
    for (const p of rows) {
      await notify(p, "confirmed", `Payment confirmed — ${p.tenantName} (H${p.houseNo})`, `${reviewedBy} confirmed KSh ${p.amount.toLocaleString()} ${p.txnCode ? `(${p.txnCode}) ` : ""}for ${p.plotName}. Tap "Send Confirmation (WhatsApp)" to notify the tenant.`);
    }
    await db.insert(notifications).values({ type: "batch_approval", title: `${reviewedBy} confirmed & approved ${rows.length} payment(s)`, message: `Total KSh ${rows.reduce((s, p) => s + p.amount, 0).toLocaleString()} approved after landlord review${reviewNotes ? ` — ${reviewNotes}` : ""}.` });
    return NextResponse.json({ ok: true, approved: rows });
  }

  if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });

  if (action === "approve") {
    const [row] = await db.update(payments).set({ status: "Approved", approvedAt: now, reviewedAt: now, reviewedBy, reviewNotes }).where(eq(payments.id, body.id)).returning();
    if (row) await notify(row, "confirmed", `Payment confirmed — ${row.tenantName} (H${row.houseNo})`, `${reviewedBy} approved KSh ${row.amount.toLocaleString()} ${row.txnCode ? `(${row.txnCode}) ` : ""}for ${row.plotName}. Tap "Send Confirmation (WhatsApp)" to notify the tenant.`);
    return NextResponse.json(row);
  }
  if (action === "reject") {
    const [row] = await db.update(payments).set({ status: "Not Approved", approvedAt: null, reviewedAt: now, reviewedBy, reviewNotes }).where(eq(payments.id, body.id)).returning();
    if (row) await notify(row, "not_approved", `Payment NOT approved — ${row.tenantName} (H${row.houseNo})`, `${reviewedBy} marked KSh ${row.amount.toLocaleString()} ${row.txnCode ? `(${row.txnCode}) ` : ""}as Not Approved${reviewNotes ? `: ${reviewNotes}` : ""}. No confirmation receipt will be sent.`);
    return NextResponse.json(row);
  }
  if (action === "pending") {
    const [row] = await db.update(payments).set({ status: "Pending", approvedAt: null, reviewedAt: null, reviewedBy: "", reviewNotes }).where(eq(payments.id, body.id)).returning();
    if (row) await notify(row, "under_review", `Back to Under Review — ${row.tenantName} (H${row.houseNo})`, `KSh ${row.amount.toLocaleString()} ${row.txnCode ? `(${row.txnCode}) ` : ""}is pending review with the landlord.`);
    return NextResponse.json(row);
  }
  if (action === "notified_under_review") {
    const [row] = await db.update(payments).set({ notifiedUnderReviewAt: now }).where(eq(payments.id, body.id)).returning();
    return NextResponse.json(row);
  }
  if (action === "notified_confirmed") {
    const [row] = await db.update(payments).set({ notifiedConfirmedAt: now }).where(eq(payments.id, body.id)).returning();
    return NextResponse.json(row);
  }
  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
