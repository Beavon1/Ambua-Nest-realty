import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { notifications, payments, tenants } from "@/db/schema";
import { resolveAuthenticatedAgency } from "@/lib/tenant";
import { assertWritableAgency, jsonError } from "@/lib/api-utils";
import { parseBulkSmsMessages } from "@/lib/sms-parser";
import { and, desc, eq, sql } from "drizzle-orm";
import crypto from "crypto";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    if (!agency) return jsonError("Unauthorized", 401);

    const rows = await db
      .select()
      .from(payments)
      .where(eq(payments.agencyId, agency.id))
      .orderBy(desc(payments.createdAt));

    return NextResponse.json({ ok: true, payments: rows });
  } catch (err) {
    console.error("GET /api/payments error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to load payments.", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    const lockErr = assertWritableAgency(agency);
    if (lockErr) return lockErr;
    if (!agency) return jsonError("Unauthorized", 401);

    const body = await req.json().catch(() => null);
    if (!body) return jsonError("Invalid JSON body.", 400);

    const role = String(body.role || "admin").toLowerCase();
    if (role === "landlord") {
      return jsonError("Landlord view is read-only and cannot submit payments.", 403);
    }

    const txnCode = String(body.txnCode || "").trim().toUpperCase();
    const amount = Math.round(Number(body.amount || 0));
    const forMonth = String(body.forMonth || new Date().toISOString().slice(0, 7)).trim();
    const channel = String(body.channel || "M-Pesa Paybill").trim();
    const paidAt = String(body.paidAt || new Date().toISOString().slice(0, 10)).trim();
    const tenantId = body.tenantId ? String(body.tenantId).trim() : null;

    if (!txnCode || amount <= 0) {
      return jsonError("Valid M-Pesa / Transaction Code and Amount (KSh) are required.", 400);
    }

    // Duplicate transaction code guard (case-insensitive within agency)
    const dup = await db
      .select({
        id: payments.id,
        receiptCode: payments.receiptCode,
        txnCode: payments.txnCode,
      })
      .from(payments)
      .where(
        and(
          eq(payments.agencyId, agency.id),
          sql`LOWER(${payments.txnCode}) = LOWER(${txnCode})`
        )
      )
      .limit(1);

    if (dup.length > 0) {
      return jsonError(
        `Duplicate M-Pesa / Transaction Code "${txnCode}" already used on receipt ${dup[0].receiptCode}.`,
        409
      );
    }

    let plotId: string | null = body.plotId ? String(body.plotId) : null;
    let plotName = String(body.plotName || "").trim();
    let houseNo = String(body.houseNo || "").trim();
    let tenantName = String(body.tenantName || "").trim();
    let phone = String(body.phone || "").trim();

    if (tenantId) {
      const tRows = await db
        .select()
        .from(tenants)
        .where(and(eq(tenants.id, tenantId), eq(tenants.agencyId, agency.id)))
        .limit(1);
      if (tRows[0]) {
        plotId = tRows[0].plotId;
        plotName = tRows[0].plotName;
        houseNo = tRows[0].unitNumber;
        tenantName = tRows[0].fullName;
        phone = phone || tRows[0].phone;
      }
    }

    if (!plotName || !houseNo || !tenantName) {
      return jsonError("Plot, House No., and Tenant Name are required.", 400);
    }

    const year = new Date().getFullYear();
    const suffix = crypto.randomBytes(2).toString("hex").toUpperCase();
    const receiptCode =
      String(body.receiptCode || "").trim() || `ANR-${year}-${suffix}`;

    const isCaretaker = role === "caretaker";
    const status = isCaretaker
      ? "Pending"
      : body.status === "Pending"
      ? "Pending"
      : "Approved";

    const [created] = await db
      .insert(payments)
      .values({
        agencyId: agency.id,
        tenantId,
        plotId,
        plotName,
        houseNo,
        tenantName,
        phone,
        amount,
        forMonth,
        channel,
        txnCode,
        receiptCode,
        paidAt,
        rawSms: String(body.rawSms || "").trim(),
        notes: String(body.notes || "").trim(),
        status,
        submittedByRole: isCaretaker ? "Caretaker" : "Admin",
        approvedAt: status === "Approved" ? new Date() : null,
        reviewNote: "",
        landlordSmsVerified: false,
      })
      .returning();

    if (status === "Pending") {
      await db.insert(notifications).values({
        agencyId: agency.id,
        type: "payment",
        title: `Payment Pending Approval — ${plotName} ${houseNo}`,
        message: `${tenantName} • KSh ${amount.toLocaleString()} (${txnCode}) submitted by Caretaker.`,
      });
    }

    return NextResponse.json({ ok: true, payment: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/payments error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to save payment.", 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    const lockErr = assertWritableAgency(agency);
    if (lockErr) return lockErr;
    if (!agency) return jsonError("Unauthorized", 401);

    const body = await req.json().catch(() => null);
    if (!body) return jsonError("Invalid JSON body.", 400);

    const action = String(body.action || "");

    // Bulk SMS Paste & Auto-Match (Landlord & Admin)
    if (action === "landlord-sms-match") {
      const rawText = String(body.rawSms || "");
      const parsed = parseBulkSmsMessages(rawText);
      if (parsed.length === 0) {
        return jsonError(
          "No valid 10-character M-Pesa/Bank transaction codes found in the pasted SMS text.",
          400
        );
      }

      const allAgencyPayments = await db
        .select()
        .from(payments)
        .where(eq(payments.agencyId, agency.id));

      const matched: Array<{ paymentId: string; txnCode: string; tenantName: string; amount: number }> = [];
      const mismatches: Array<{ txnCode: string; smsAmount: number; loggedAmount: number; tenantName: string }> = [];
      const unmatched: Array<{ txnCode: string; amount: number; phone: string }> = [];

      for (const smsItem of parsed) {
        const found = allAgencyPayments.find(
          (p) => p.txnCode.toUpperCase() === smsItem.txnCode.toUpperCase()
        );
        if (!found) {
          unmatched.push({
            txnCode: smsItem.txnCode,
            amount: smsItem.amount,
            phone: smsItem.phone,
          });
          continue;
        }

        if (smsItem.amount > 0 && smsItem.amount !== found.amount) {
          mismatches.push({
            txnCode: smsItem.txnCode,
            smsAmount: smsItem.amount,
            loggedAmount: found.amount,
            tenantName: found.tenantName,
          });
          continue;
        }

        const now = new Date();
        await db
          .update(payments)
          .set({
            landlordSmsVerified: true,
            landlordSmsVerifiedAt: now,
            status: found.status === "Pending" ? "Approved" : found.status,
            approvedAt: found.approvedAt || now,
            reviewNote:
              found.reviewNote || "Verified by Landlord SMS Auto-Match",
          })
          .where(and(eq(payments.id, found.id), eq(payments.agencyId, agency.id)));

        matched.push({
          paymentId: found.id,
          txnCode: found.txnCode,
          tenantName: found.tenantName,
          amount: found.amount,
        });
      }

      return NextResponse.json({
        ok: true,
        parsedCount: parsed.length,
        matched,
        mismatches,
        unmatched,
        summary: `${matched.length} payment${matched.length === 1 ? "" : "s"} auto-confirmed, ${mismatches.length} mismatch${mismatches.length === 1 ? "" : "es"}, ${unmatched.length} unmatched.`,
      });
    }

    // Admin Approve / Not Approved
    const id = String(body.id || "");
    const role = String(body.role || "admin").toLowerCase();
    if (role !== "admin") {
      return jsonError("Only Admin can approve or reject individual payment entries.", 403);
    }
    if (!id) return jsonError("Payment id is required.", 400);

    if (action === "approve") {
      const [updated] = await db
        .update(payments)
        .set({
          status: "Approved",
          approvedAt: new Date(),
          reviewNote: String(body.reviewNote || "Approved by Admin").trim(),
        })
        .where(and(eq(payments.id, id), eq(payments.agencyId, agency.id)))
        .returning();
      if (!updated) return jsonError("Payment not found.", 404);
      return NextResponse.json({ ok: true, payment: updated });
    }

    if (action === "reject") {
      const [updated] = await db
        .update(payments)
        .set({
          status: "Not Approved",
          reviewNote: String(body.reviewNote || "Details require verification").trim(),
        })
        .where(and(eq(payments.id, id), eq(payments.agencyId, agency.id)))
        .returning();
      if (!updated) return jsonError("Payment not found.", 404);
      return NextResponse.json({ ok: true, payment: updated });
    }

    return jsonError("Unsupported payment action.", 400);
  } catch (err) {
    console.error("PATCH /api/payments error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to update payment.", 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    const lockErr = assertWritableAgency(agency);
    if (lockErr) return lockErr;
    if (!agency) return jsonError("Unauthorized", 401);

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const role = (searchParams.get("role") || "admin").toLowerCase();
    if (role !== "admin") {
      return jsonError("Caretakers and Landlords cannot delete payment records.", 403);
    }
    if (!id) return jsonError("Payment id is required.", 400);

    const deleted = await db
      .delete(payments)
      .where(and(eq(payments.id, id), eq(payments.agencyId, agency.id)))
      .returning();

    if (deleted.length === 0) return jsonError("Payment not found.", 404);
    return NextResponse.json({ ok: true, deletedId: id });
  } catch (err) {
    console.error("DELETE /api/payments error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to delete payment.", 500);
  }
}
