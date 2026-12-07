import { NextRequest } from "next/server";
import { db } from "@/db";
import { agencies, renewalClaims, tillReceipts } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { withApi, jsonOk, jsonError, readJsonBody } from "@/lib/api-utils";
import { resolveAgency, planOf, PLANS } from "@/lib/tenant";
import { renewAgency, monthsForAmount } from "@/lib/subscription-pay";

export const dynamic = "force-dynamic";

/** POST { id, action: "confirm" | "reject", months?, note? } — Platform Owner decides a pending renewal claim. */
export const POST = withApi(async (req: NextRequest) => {
  const me = await resolveAgency(req);
  if (!me.isPrimary) return jsonError("Platform Owner access only", 403);
  const body = await readJsonBody(req);
  const id = String(body.id || "");
  if (!id) return jsonError("id required", 400);
  const claim = (await db.select().from(renewalClaims).where(eq(renewalClaims.id, id)))[0] as any;
  if (!claim) return jsonError("Claim not found", 404);
  if (claim.status !== "pending") return jsonError(`Claim already ${claim.status}`, 409);
  const agency = (await db.select().from(agencies).where(eq(agencies.id, claim.agencyId)))[0] as any;
  if (!agency) return jsonError("Agency not found", 404);

  const action = String(body.action || "confirm").toLowerCase();
  if (action === "reject") {
    await db.update(renewalClaims).set({ status: "rejected", reviewedAt: new Date(), note: String(body.note || "Rejected by platform owner").slice(0, 300) }).where(eq(renewalClaims.id, id));
    await db.update(tillReceipts).set({ status: "rejected" }).where(eq(tillReceipts.mpesaCode, claim.mpesaCode));
    return jsonOk({ ok: true, status: "rejected" });
  }

  const fee = agency.monthlyFeeKes || PLANS[planOf(agency.plan)].monthlyFeeKes;
  const months = Math.max(1, Math.min(12, Number(body.months) || claim.months || monthsForAmount(claim.amount, fee)));
  const row = await renewAgency(agency.id, months, `Confirmed by platform owner (claim ${claim.mpesaCode})`);
  await db.update(renewalClaims).set({ status: "approved", reviewedAt: new Date(), months, note: String(body.note || "Confirmed by platform owner").slice(0, 300) }).where(eq(renewalClaims.id, id));
  await db.update(tillReceipts).set({ status: "redeemed", redeemedByAgencyId: agency.id, redeemedAt: new Date(), monthsGranted: months }).where(eq(tillReceipts.mpesaCode, claim.mpesaCode));
  return jsonOk({ ok: true, status: "approved", months, agency: agency.name, periodEnd: (row as any).currentPeriodEnd });
});
