import { db } from "@/db";
import { agencies, settings, tenants } from "@/db/schema";
import { asc, eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody } from "@/lib/api-utils";
import { PLAN_KEYS, PLANS, planOf, resolveAgency, subscriptionOf, hashPassword, newAgencySecret, settingsFor, TRIAL_DAYS, trialEndFrom } from "@/lib/tenant";
import { platformWebhookKey, tillConfig, subscriptionPaymentSummary, TILL_NUMBER, TILL_NAME } from "@/lib/subscription-pay";

export const dynamic = "force-dynamic";

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

/** GET /api/agencies — PLATFORM OWNER ONLY: every agency with plan, status, unit counts, renewal date. */
export const GET = withApi(async (req: NextRequest) => {
  const me = await resolveAgency(req);
  if (!me.isPrimary) return jsonError("Platform Owner access only", 403);
  const rows = await db.select().from(agencies).orderBy(asc(agencies.createdAt));
  const counts = await db.execute(sql`select agency_id, count(*)::int as units from tenants where status not in ('Vacated','Vacant') group by agency_id`);
  const cRows: any[] = ((counts as any).rows ?? (counts as any)) || [];
  const unitMap = new Map<string, number>(cRows.map((r: any) => [r.agency_id, Number(r.units || 0)]));
  const out = rows.map((a: any) => {
    const sub = subscriptionOf(a);
    const plan = planOf(a.plan);
    const units = unitMap.get(a.id) || 0;
    const limit = PLANS[plan].unitLimit;
    return {
      id: a.id, slug: a.slug, name: a.name, ownerName: a.ownerName, email: a.email, phone: a.phone,
      plan, planLabel: PLANS[plan].label, unitLimit: limit, units, overLimit: limit > 0 && units > limit,
      status: sub.status, writable: sub.writable, daysLeft: sub.daysLeft,
      currentPeriodEnd: a.currentPeriodEnd, trialEndsAt: a.trialEndsAt, graceDays: a.graceDays,
      monthlyFeeKes: a.monthlyFeeKes, isPrimary: a.isPrimary, notes: a.notes, createdAt: a.createdAt,
    };
  });
  const totals = {
    agencies: out.length,
    units: out.reduce((s, a) => s + a.units, 0),
    active: out.filter(a => a.status === "active" || a.status === "trial").length,
    grace: out.filter(a => a.status === "grace").length,
    expired: out.filter(a => a.status === "expired" || a.status === "suspended").length,
    mrr: out.filter(a => a.status === "active").reduce((s, a) => s + a.monthlyFeeKes, 0),
  };
  const pay = await subscriptionPaymentSummary();
  const key = await platformWebhookKey();
  const cfg = tillConfig(me as any);
  return jsonOk({
    ok: true, agencies: out, plans: PLANS, totals,
    till: { tillNumber: cfg.tillNumber || TILL_NUMBER, tillName: cfg.tillName || TILL_NAME, webhookKey: key, webhookPath: "/api/platform/till-sms" },
    receipts: pay.receipts, claims: pay.claims.map((c: any) => ({ ...c, agencyName: out.find(a => a.id === c.agencyId)?.name || "—" })), paymentTotals: pay.totals,
  });
});

/** POST /api/agencies — PUBLIC self-service registration of a new agency workspace (30-day / 1-month free trial). */
export const POST = withApi(async (req: NextRequest) => {
  const body = await readJsonBody(req);
  const name = String(body.name || "").trim();
  const ownerName = String(body.ownerName || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const phone = String(body.phone || "").trim();
  const password = String(body.password || "");
  const plan = planOf(body.plan);
  if (!name) return jsonError("Agency name is required", 400);
  if (!ownerName) return jsonError("Your name is required", 400);
  if (!/^\S+@\S+\.\S+$/.test(email)) return jsonError("A valid email is required", 400);
  if (password.length < 6) return jsonError("Password must be at least 6 characters", 400);
  const existing = await db.select().from(agencies).where(eq(agencies.email, email));
  if (existing.length) return jsonError("An agency with that email already exists — sign in instead.", 409);
  let slug = slugify(name) || `agency-${Date.now().toString(36)}`;
  if ((await db.select().from(agencies).where(eq(agencies.slug, slug))).length) slug = `${slug}-${Math.random().toString(36).slice(2, 5)}`;
  const trialEnd = trialEndFrom(); // 1 full month (30 days) from signup
  const [row] = await db.insert(agencies).values({
    slug, name, ownerName, email, phone,
    passwordHash: hashPassword(password),
    plan, status: "trial", trialEndsAt: trialEnd,
    monthlyFeeKes: PLANS[plan].monthlyFeeKes,
  }).returning();
  // Branding row for the new workspace
  const st: any = await settingsFor(row.id);
  await db.update(settings).set({
    agencyName: name, managerName: ownerName, phone: phone || st.phone,
    paybillBank: "M-PESA", paybillNumber: "247247", paybillAccount: slug.toUpperCase().slice(0, 12), paybillName: name,
    landlordName: ownerName || "Landlord", smsWebhookKey: newAgencySecret(),
    stampData: "", logoData: "",
  }).where(eq(settings.agencyId, row.id));
  return jsonOk({
    ok: true,
    agency: { id: row.id, slug: row.slug, name: row.name, email: row.email, plan, status: "trial", trialEndsAt: row.trialEndsAt, trialDays: TRIAL_DAYS, monthlyFeeKes: PLANS[plan].monthlyFeeKes, planLabel: PLANS[plan].label, unitLimit: PLANS[plan].unitLimit },
    trialDays: TRIAL_DAYS,
    plans: PLANS,
    planKeys: PLAN_KEYS,
  }, 201);
});
