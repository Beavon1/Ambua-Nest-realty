import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { agencies, renewalClaims, tillReceipts } from "@/db/schema";
import { resolveAuthenticatedAgency, serializeAgencyPublic } from "@/lib/tenant";
import { parseSingleSms } from "@/lib/sms-parser";
import { TILL_NAME, TILL_NUMBER } from "@/lib/types";
import { jsonError } from "@/lib/api-utils";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    if (!agency) return jsonError("Unauthorized", 401);

    const body = await req.json().catch(() => null);
    const rawSms = String(body?.rawSms || "").trim();
    if (!rawSms) {
      return jsonError("Please paste your M-Pesa confirmation SMS message.", 400);
    }

    const parsed = parseSingleSms(rawSms);
    if (!parsed || !parsed.txnCode) {
      return jsonError(
        "Could not detect a valid 10-character M-Pesa transaction code in the pasted message.",
        400
      );
    }
    if (parsed.amount <= 0) {
      return jsonError(
        "Could not detect the KSh payment amount in the pasted M-Pesa message.",
        400
      );
    }

    const code = parsed.txnCode.toUpperCase();

    // Reject if already redeemed in till_receipts or already claimed
    const existingReceiptRows = await db
      .select()
      .from(tillReceipts)
      .where(eq(tillReceipts.txnCode, code))
      .limit(1);
    const existingReceipt = existingReceiptRows[0];

    if (existingReceipt?.redeemed) {
      return jsonError(
        `M-Pesa code ${code} has already been redeemed by an agency.`,
        409
      );
    }

    const existingClaimRows = await db
      .select()
      .from(renewalClaims)
      .where(eq(renewalClaims.txnCode, code))
      .limit(1);

    if (existingClaimRows.length > 0) {
      return jsonError(
        `M-Pesa code ${code} has already been submitted (${existingClaimRows[0].status}).`,
        409
      );
    }

    // Immediate Auto-Renew if Till Receipt already received via Platform Owner Till SMS Webhook
    if (existingReceipt && !existingReceipt.redeemed) {
      if (existingReceipt.amount < agency.monthlyFee) {
        return jsonError(
          `Till receipt ${code} shows KSh ${existingReceipt.amount.toLocaleString()}, which is less than your monthly plan fee of KSh ${agency.monthlyFee.toLocaleString()}.`,
          400
        );
      }

      const now = new Date();
      const base =
        agency.currentPeriodEnd && new Date(agency.currentPeriodEnd) > now
          ? new Date(agency.currentPeriodEnd)
          : now;
      const extended = new Date(base.getTime() + 30 * 24 * 60 * 60 * 1000);

      const [updatedAgency] = await db
        .update(agencies)
        .set({ status: "active", currentPeriodEnd: extended })
        .where(eq(agencies.id, agency.id))
        .returning();

      await db
        .update(tillReceipts)
        .set({
          redeemed: true,
          redeemedByAgencyId: agency.id,
          redeemedAt: now,
        })
        .where(eq(tillReceipts.id, existingReceipt.id));

      await db.insert(renewalClaims).values({
        agencyId: agency.id,
        agencyName: agency.name,
        txnCode: code,
        amount: existingReceipt.amount,
        plan: agency.plan,
        rawSms,
        status: "approved",
        resolvedAt: now,
      });

      return NextResponse.json({
        ok: true,
        autoRenewed: true,
        agency: serializeAgencyPublic(updatedAgency),
        message: `Verified via Till ${TILL_NUMBER}! Your ${agency.name} subscription is now active for 30 days.`,
      });
    }

    // Otherwise require valid plan amount + mention of Beavon Atambo / 9597373 to create Pending Renewal Claim
    if (parsed.amount < agency.monthlyFee) {
      return jsonError(
        `Amount detected (KSh ${parsed.amount.toLocaleString()}) is below your plan fee of KSh ${agency.monthlyFee.toLocaleString()}.`,
        400
      );
    }

    if (!parsed.mentionsTillOrName) {
      return jsonError(
        `Message must confirm payment to Till ${TILL_NUMBER} or ${TILL_NAME}.`,
        400
      );
    }

    const [claim] = await db
      .insert(renewalClaims)
      .values({
        agencyId: agency.id,
        agencyName: agency.name,
        txnCode: code,
        amount: parsed.amount,
        plan: agency.plan,
        rawSms,
        status: "pending",
      })
      .returning();

    return NextResponse.json({
      ok: true,
      autoRenewed: false,
      claim,
      message: `Renewal claim ${code} (KSh ${parsed.amount.toLocaleString()}) submitted! It will activate automatically as soon as Till ${TILL_NUMBER} confirms or upon Platform Owner 1-click verification.`,
    });
  } catch (err) {
    console.error("POST /api/platform/renew-claim error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to verify renewal SMS.", 500);
  }
}
