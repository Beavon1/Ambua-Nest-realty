import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  agencies,
  platformConfig,
  renewalClaims,
  tillReceipts,
} from "@/db/schema";
import { ensureBootstrapped } from "@/db/bootstrap";
import { parseBulkSmsMessages } from "@/lib/sms-parser";
import { jsonError } from "@/lib/api-utils";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const body = await req.json().catch(() => null);
    const { searchParams } = new URL(req.url);

    const providedKey =
      req.headers.get("x-platform-key") ||
      req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
      searchParams.get("key") ||
      String(body?.key || "");

    const cfgRows = await db
      .select()
      .from(platformConfig)
      .where(eq(platformConfig.id, "default"))
      .limit(1);
    const cfg = cfgRows[0];
    if (!cfg || !providedKey || providedKey.trim() !== cfg.webhookKey) {
      return jsonError("Unauthorized: Invalid Platform Webhook Key.", 401);
    }

    const rawText = String(body?.message || body?.text || body?.rawSms || "");
    const parsedList = parseBulkSmsMessages(rawText);
    if (parsedList.length === 0) {
      return jsonError("No valid M-Pesa transaction code and amount found in SMS.", 400);
    }

    const savedCodes: string[] = [];
    const ignoredDuplicates: string[] = [];
    const autoApprovedClaims: string[] = [];

    for (const entry of parsedList) {
      const code = entry.txnCode.toUpperCase();
      if (!code || entry.amount <= 0) continue;

      const existing = await db
        .select({ id: tillReceipts.id })
        .from(tillReceipts)
        .where(eq(tillReceipts.txnCode, code))
        .limit(1);

      if (existing.length > 0) {
        ignoredDuplicates.push(code);
        continue;
      }

      const [receipt] = await db
        .insert(tillReceipts)
        .values({
          txnCode: code,
          amount: entry.amount,
          senderPhone: entry.phone,
          senderName: entry.senderName,
          rawSms: entry.rawLine,
          redeemed: false,
        })
        .returning();

      savedCodes.push(code);

      // Check if an agency already submitted a pending Renewal Claim for this code
      const claimRows = await db
        .select()
        .from(renewalClaims)
        .where(eq(renewalClaims.txnCode, code))
        .limit(1);
      const claim = claimRows[0];

      if (claim && claim.status === "pending") {
        const agRows = await db
          .select()
          .from(agencies)
          .where(eq(agencies.id, claim.agencyId))
          .limit(1);
        const ag = agRows[0];
        if (ag && entry.amount >= ag.monthlyFee) {
          const now = new Date();
          const base =
            ag.currentPeriodEnd && new Date(ag.currentPeriodEnd) > now
              ? new Date(ag.currentPeriodEnd)
              : now;
          const extended = new Date(base.getTime() + 30 * 24 * 60 * 60 * 1000);

          await db
            .update(agencies)
            .set({ status: "active", currentPeriodEnd: extended })
            .where(eq(agencies.id, ag.id));

          await db
            .update(tillReceipts)
            .set({ redeemed: true, redeemedByAgencyId: ag.id, redeemedAt: now })
            .where(eq(tillReceipts.id, receipt.id));

          await db
            .update(renewalClaims)
            .set({ status: "approved", resolvedAt: now })
            .where(eq(renewalClaims.id, claim.id));

          autoApprovedClaims.push(code);
        }
      }
    }

    return NextResponse.json({
      ok: true,
      savedCodes,
      ignoredDuplicates,
      autoApprovedClaims,
    });
  } catch (err) {
    console.error("POST /api/platform/till-sms error:", err);
    return jsonError(err instanceof Error ? err.message : "Till SMS webhook error.", 500);
  }
}
