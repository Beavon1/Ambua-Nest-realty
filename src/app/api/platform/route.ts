import { db } from "@/db";
import { agencies } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody } from "@/lib/api-utils";
import { resolveAgency, planOf, PLANS, TRIAL_DAYS, TRIAL_MS } from "@/lib/tenant";

export const dynamic = "force-dynamic";
const MONTH = TRIAL_MS; // 30 days

/** PUT /api/platform — platform-owner billing actions: renew | plan | trial | suspend | resume */
export const PUT = withApi(async (req: NextRequest) => {
  const me = await resolveAgency(req);
  if (!me.isPrimary) return jsonError("Platform Owner access only", 403);
  const body = await readJsonBody(req);
  const id = String(body.id || "");
  if (!id) return jsonError("id required", 400);
  const rows = await db.select().from(agencies).where(eq(agencies.id, id));
  const a: any = rows[0];
  if (!a) return jsonError("Agency not found", 404);
  const action = String(body.action || "renew").toLowerCase();
  const patch: any = { updatedAt: new Date() };
  if (action === "renew") {
    const months = Math.max(1, Math.min(12, Number(body.months) || 1));
    const base = a.currentPeriodEnd && new Date(a.currentPeriodEnd).getTime() > Date.now() ? new Date(a.currentPeriodEnd).getTime() : Date.now();
    patch.currentPeriodEnd = new Date(base + months * MONTH);
    patch.status = "active";
    if (!a.monthlyFeeKes) patch.monthlyFeeKes = PLANS[planOf(a.plan)].monthlyFeeKes;
  } else if (action === "plan") {
    const plan = planOf(body.plan);
    patch.plan = plan;
    patch.monthlyFeeKes = PLANS[plan].monthlyFeeKes;
  } else if (action === "trial") {
    // Grant an extra trial month (30 days) — stacks onto any remaining trial time.
    const days = Math.max(1, Math.min(365, Number(body.days) || TRIAL_DAYS));
    const base = a.status === "trial" && a.trialEndsAt && new Date(a.trialEndsAt).getTime() > Date.now() ? new Date(a.trialEndsAt).getTime() : Date.now();
    patch.status = "trial";
    patch.trialEndsAt = new Date(base + days * 86400000);
  } else if (action === "suspend") {
    patch.status = "suspended";
  } else if (action === "resume") {
    patch.status = "active";
    patch.currentPeriodEnd = new Date(Date.now() + MONTH);
  } else {
    return jsonError("action must be renew|plan|trial|suspend|resume", 400);
  }
  const [row]: any[] = await db.update(agencies).set(patch).where(eq(agencies.id, id)).returning();
  // Billing metadata only — never echo the agency's rows/secrets back.
  return jsonOk({
    ok: true,
    agency: {
      id: row.id, name: row.name, owner: row.ownerName || "", email: row.email || "", phone: row.phone || "",
      plan: planOf(row.plan), status: row.status, trial_ends_at: row.trialEndsAt,
      current_period_end: row.currentPeriodEnd, fee: row.monthlyFeeKes, is_primary: !!row.isPrimary,
    },
  });
});
