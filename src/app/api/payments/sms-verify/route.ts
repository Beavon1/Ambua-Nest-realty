import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { agencies, payments } from "@/db/schema";
import { ensureBootstrapped } from "@/db/bootstrap";
import { parseBulkSmsMessages } from "@/lib/sms-parser";
import { jsonError } from "@/lib/api-utils";
import { and, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const body = await req.json().catch(() => null);
    const keyHeader =
      req.headers.get("x-agency-key") ||
      req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
      String(body?.key || "");

    if (!keyHeader) {
      return jsonError("Missing x-agency-key header.", 401);
    }

    const agencyRows = await db
      .select()
      .from(agencies)
      .where(eq(agencies.smsWebhookKey, keyHeader.trim()))
      .limit(1);

    const agency = agencyRows[0];
    if (!agency) {
      return jsonError("Invalid agency SMS webhook key.", 403);
    }

    const rawText = String(body?.message || body?.text || body?.rawSms || "");
    const parsed = parseBulkSmsMessages(rawText);
    if (parsed.length === 0) {
      return jsonError("No M-Pesa/Bank transaction codes found in payload.", 400);
    }

    const agencyPayments = await db
      .select()
      .from(payments)
      .where(eq(payments.agencyId, agency.id));

    const matched: string[] = [];
    const mismatches: Array<{ txnCode: string; smsAmount: number; loggedAmount: number }> = [];
    const unmatched: string[] = [];

    for (const item of parsed) {
      const found = agencyPayments.find(
        (p) => p.txnCode.toUpperCase() === item.txnCode.toUpperCase()
      );
      if (!found) {
        unmatched.push(item.txnCode);
        continue;
      }
      if (item.amount > 0 && item.amount !== found.amount) {
        mismatches.push({
          txnCode: item.txnCode,
          smsAmount: item.amount,
          loggedAmount: found.amount,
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
          reviewNote: "Verified automatically via Android SMS Webhook",
        })
        .where(and(eq(payments.id, found.id), eq(payments.agencyId, agency.id)));
      matched.push(found.txnCode);
    }

    return NextResponse.json({
      ok: true,
      matched,
      mismatches,
      unmatched,
      summary: `${matched.length} auto-confirmed, ${mismatches.length} mismatches, ${unmatched.length} unmatched.`,
    });
  } catch (err) {
    console.error("POST /api/payments/sms-verify error:", err);
    return jsonError(err instanceof Error ? err.message : "SMS webhook processing failed.", 500);
  }
}
