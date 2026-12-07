import { db } from "@/db";
import { settings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, readJsonBody, denyRoles } from "@/lib/api-utils";
import { resolveAgency, settingsFor, subscriptionOf, planOf, agencyUnitCount, PLANS } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const DEFAULTS = {
  agencyName: "Ambua Nest Realty Property Management",
  managerName: "Beavon Atambo",
  phone: "0722712935",
  location: "Eldoret House Finder",
  messageTemplate: "",
  reminderTemplate: "",
  paybillBank: "HFCB",
  paybillNumber: "100400",
  paybillAccount: "Benom",
  paybillName: "Benom Enterprises",
  landlordBank: "Equity Bank",
  landlordPaybill: "247247",
  landlordAccount: "407352",
  landlordName: "Benedict Nyatangi",
  managementFeePercent: 10,
  caretakerPin: "1234",
  adminPin: "1234",
  landlordPin: "1234",
  logoData: "",
  stampData: "",
  smsWebhookKey: "",
};

export const GET = withApi(async (req: NextRequest) => {
  const agency = await resolveAgency(req);
  const row: any = await settingsFor(agency.id);
  const sub = subscriptionOf(agency);
  const units = await agencyUnitCount(agency.id);
  const plan = planOf(agency.plan);
  return jsonOk({
    ...row,
    agency: {
      id: agency.id, slug: agency.slug, name: agency.name, plan, planLabel: PLANS[plan].label,
      status: sub.status, writable: sub.writable, daysLeft: sub.daysLeft,
      periodEnd: agency.currentPeriodEnd, trialEndsAt: agency.trialEndsAt,
      unitLimit: PLANS[plan].unitLimit, units, isPrimary: agency.isPrimary,
      monthlyFeeKes: agency.monthlyFeeKes,
    },
  });
});

export const PUT = withApi(async (req: NextRequest) => {
  denyRoles(req, ["caretaker", "landlord", "tenant"], "changing settings");
  const agency = await resolveAgency(req);
  const body = await readJsonBody(req);
  const existing = await db.select().from(settings).where(eq(settings.agencyId, agency.id));
  const prev: any = existing[0] || {};
  // Merge: body value wins, else previous DB value, else default
  const merged: any = {};
  (Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]).forEach(k => {
    merged[k] = body[k] ?? prev[k] ?? DEFAULTS[k];
  });
  merged.managementFeePercent = Number(merged.managementFeePercent) || 0;
  if (!existing.length) {
    const row: any = await settingsFor(agency.id);
    const [updated] = await db.update(settings).set({ ...merged, updatedAt: new Date() }).where(eq(settings.id, row.id)).returning();
    return jsonOk(updated);
  }
  const [row] = await db.update(settings).set({ ...merged, updatedAt: new Date() }).where(eq(settings.agencyId, agency.id)).returning();
  return jsonOk(row);
});
