import { db } from "@/db";
import { settings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, readJsonBody, denyRoles } from "@/lib/api-utils";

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

export const GET = withApi(async () => {
  const rows = await db.select().from(settings).where(eq(settings.id, 1));
  if (!rows.length) {
    const [row] = await db.insert(settings).values({ id: 1 }).returning();
    return jsonOk(row);
  }
  return jsonOk(rows[0]);
});

export const PUT = withApi(async (req: NextRequest) => {
  denyRoles(req, ["caretaker", "landlord", "tenant"], "changing settings");
  const body = await readJsonBody(req);
  const existing = await db.select().from(settings).where(eq(settings.id, 1));
  const prev: any = existing[0] || {};
  // Merge: body value wins, else previous DB value, else default
  const merged: any = {};
  (Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]).forEach(k => {
    merged[k] = body[k] ?? prev[k] ?? DEFAULTS[k];
  });
  merged.managementFeePercent = Number(merged.managementFeePercent) || 0;
  if (!existing.length) {
    const [row] = await db.insert(settings).values({ id: 1, ...merged }).returning();
    return jsonOk(row);
  }
  const [row] = await db.update(settings).set({ ...merged, updatedAt: new Date() }).where(eq(settings.id, 1)).returning();
  return jsonOk(row);
});
