import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  agencies,
  platformConfig,
  renewalClaims,
  tenants,
  tillReceipts,
} from "@/db/schema";
import { ensureBootstrapped } from "@/db/bootstrap";
import { computeEffectiveBilling, resolveAuthenticatedAgency } from "@/lib/tenant";
import { SUBSCRIPTION_PLANS, TILL_NAME, TILL_NUMBER, type PlanKey } from "@/lib/types";
import { jsonError } from "@/lib/api-utils";
import { and, desc, eq, sql } from "drizzle-orm";
import crypto from "crypto";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureBootstrapped();
    const { agency } = await resolveAuthenticatedAgency();

    // Strict Privacy Boundary: ONLY primary Platform Owner can view /api/platform
    if (!agency || !agency.isPrimary) {
      return jsonError(
        "Forbidden: Platform billing dashboard is strictly restricted to the primary Platform Owner.",
        403
      );
    }

    const [allAgencies, unitCounts, claims, receipts, cfgRows] = await Promise.all([
      db.select().from(agencies).orderBy(desc(agencies.createdAt)),
      db
        .select({
          agencyId: tenants.agencyId,
          unitCount: sql<number>`count(*)::int`,
        })
        .from(tenants)
        .where(eq(tenants.status, "active"))
        .groupBy(tenants.agencyId),
      db.select().from(renewalClaims).orderBy(desc(renewalClaims.createdAt)).limit(50),
      db.select().from(tillReceipts).orderBy(desc(tillReceipts.receivedAt)).limit(50),
      db.select().from(platformConfig).where(eq(platformConfig.id, "default")).limit(1),
    ]);

    const countMap = new Map<string, number>();
    for (const row of unitCounts) {
      countMap.set(row.agencyId, Number(row.unitCount || 0));
    }

    // Strict Privacy Isolation: ONLY return billing metadata + integer unit_count.
    // NEVER return tenant names, plot names, agreements, photos, or agency secrets!
    const sanitizedAgencies = allAgencies.map((a) => ({
      id: a.id,
      name: a.name,
      owner: a.managerName,
      email: a.email,
      phone: a.phone,
      plan: a.plan,
      status: a.status,
      isPrimary: a.isPrimary,
      trial_ends_at: a.trialEndsAt.toISOString(),
      current_period_end: a.currentPeriodEnd ? a.currentPeriodEnd.toISOString() : null,
      fee: a.monthlyFee,
      unit_count: countMap.get(a.id) ?? 0,
      effectiveBilling: computeEffectiveBilling(a),
    }));

    return NextResponse.json({
      ok: true,
      tillNumber: TILL_NUMBER,
      tillName: TILL_NAME,
      platformWebhookKey: cfgRows[0]?.webhookKey || "",
      agencies: sanitizedAgencies,
      renewalClaims: claims,
      tillReceipts: receipts,
    });
  } catch (err) {
    console.error("GET /api/platform error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to load platform billing.", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const { agency } = await resolveAuthenticatedAgency();

    if (!agency || !agency.isPrimary) {
      return jsonError(
        "Forbidden: Platform billing controls are restricted to the primary Platform Owner.",
        403
      );
    }

    const body = await req.json().catch(() => null);
    if (!body) return jsonError("Invalid JSON body.", 400);

    const action = String(body.action || "");
    const targetAgencyId = String(body.agencyId || "");
    const now = new Date();
    const plus30Days = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    if (action === "regenerate-webhook-key") {
      const nextKey = `till9597373_${crypto.randomBytes(16).toString("hex")}`;
      await db
        .update(platformConfig)
        .set({ webhookKey: nextKey, updatedAt: now })
        .where(eq(platformConfig.id, "default"));
      return NextResponse.json({ ok: true, platformWebhookKey: nextKey });
    }

    if (action === "approve-claim") {
      const claimId = String(body.claimId || "");
      const claimRows = await db
        .select()
        .from(renewalClaims)
        .where(eq(renewalClaims.id, claimId))
        .limit(1);
      const claim = claimRows[0];
      if (!claim) return jsonError("Renewal claim not found.", 404);

      const targetRows = await db
        .select()
        .from(agencies)
        .where(eq(agencies.id, claim.agencyId))
        .limit(1);
      const target = targetRows[0];
      if (!target) return jsonError("Agency not found.", 404);

      const baseDate =
        target.currentPeriodEnd && new Date(target.currentPeriodEnd) > now
          ? new Date(target.currentPeriodEnd)
          : now;
      const extended = new Date(baseDate.getTime() + 30 * 24 * 60 * 60 * 1000);

      await db
        .update(agencies)
        .set({ status: "active", currentPeriodEnd: extended })
        .where(eq(agencies.id, target.id));

      await db
        .update(renewalClaims)
        .set({ status: "approved", resolvedAt: now })
        .where(eq(renewalClaims.id, claim.id));

      return NextResponse.json({
        ok: true,
        message: `${target.name} renewed for 30 days via claim ${claim.txnCode}.`,
      });
    }

    if (action === "reject-claim") {
      const claimId = String(body.claimId || "");
      await db
        .update(renewalClaims)
        .set({ status: "rejected", resolvedAt: now })
        .where(eq(renewalClaims.id, claimId));
      return NextResponse.json({ ok: true, message: "Claim rejected." });
    }

    if (!targetAgencyId) return jsonError("Target agencyId is required.", 400);

    const targetRows = await db
      .select()
      .from(agencies)
      .where(eq(agencies.id, targetAgencyId))
      .limit(1);
    const target = targetRows[0];
    if (!target) return jsonError("Agency not found.", 404);

    if (action === "extend-trial-30") {
      const baseDate =
        target.trialEndsAt && new Date(target.trialEndsAt) > now
          ? new Date(target.trialEndsAt)
          : now;
      const nextTrial = new Date(baseDate.getTime() + 30 * 24 * 60 * 60 * 1000);
      await db
        .update(agencies)
        .set({ status: "trial", trialEndsAt: nextTrial })
        .where(eq(agencies.id, target.id));
      return NextResponse.json({ ok: true, message: "Granted +30-day free trial." });
    }

    if (action === "renew-30-days") {
      const baseDate =
        target.currentPeriodEnd && new Date(target.currentPeriodEnd) > now
          ? new Date(target.currentPeriodEnd)
          : now;
      const extended = new Date(baseDate.getTime() + 30 * 24 * 60 * 60 * 1000);
      await db
        .update(agencies)
        .set({ status: "active", currentPeriodEnd: extended })
        .where(eq(agencies.id, target.id));
      return NextResponse.json({ ok: true, message: "Renewed subscription by 30 days." });
    }

    if (action === "update-plan") {
      const planRaw = String(body.plan || "starter").toLowerCase();
      const plan: PlanKey = planRaw in SUBSCRIPTION_PLANS ? (planRaw as PlanKey) : "starter";
      await db
        .update(agencies)
        .set({ plan, monthlyFee: SUBSCRIPTION_PLANS[plan].monthlyFee })
        .where(eq(agencies.id, target.id));
      return NextResponse.json({ ok: true, message: `Updated plan to ${plan}.` });
    }

    if (action === "set-status") {
      if (target.isPrimary) return jsonError("Cannot lock primary workspace.", 400);
      const nextStatus = String(body.status || "expired");
      await db
        .update(agencies)
        .set({
          status: nextStatus,
          currentPeriodEnd: nextStatus === "active" ? plus30Days : target.currentPeriodEnd,
        })
        .where(and(eq(agencies.id, target.id), eq(agencies.isPrimary, false)));
      return NextResponse.json({ ok: true, message: `Updated status to ${nextStatus}.` });
    }

    return jsonError("Unsupported platform action.", 400);
  } catch (err) {
    console.error("POST /api/platform error:", err);
    return jsonError(err instanceof Error ? err.message : "Platform action failed.", 500);
  }
}
