import { db } from "@/db";
import { agencies, renewalClaims, tillReceipts } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody } from "@/lib/api-utils";
import { resolveAgency, planOf, PLANS } from "@/lib/tenant";
import { parseTillSms, looksFakeCode, storeTillReceipt, autoApproveMatchingClaims, renewAgency, tillConfig, TILL_NUMBER, TILL_NAME } from "@/lib/subscription-pay";

export const dynamic = "force-dynamic";

/**
 * POST /api/agencies/renew — agent pastes their M-Pesa confirmation SMS.
 * Body: { text }
 * 1. Reject fake/duplicate codes (a code can only ever be redeemed once, by any agency).
 * 2. If a matching UNUSED till_receipt exists (same code, amount ≥ plan fee) → redeem + extend 30 days × months.
 * 3. Otherwise, if the code looks valid and the SMS references the Till/fee → create a Pending Renewal Claim
 *    for the Platform Owner; it auto-approves if the Till SMS later arrives via the webhook.
 */
export const POST = withApi(async (req: NextRequest) => {
  const agency = await resolveAgency(req);
  const body = await readJsonBody(req);
  const text = String(body.text || body.sms || "").trim();
  if (!text) return jsonError("Paste your M-Pesa confirmation SMS first", 400);
  const fee = agency.monthlyFeeKes || PLANS[planOf(agency.plan)].monthlyFeeKes;
  const cfg = tillConfig(agency);

  const parsed = parseTillSms(text);
  if (!parsed.valid) return jsonError(parsed.reason || "Could not read the M-Pesa message", 422, { parsed });
  if (looksFakeCode(parsed.code)) return jsonError(`“${parsed.code}” is not a valid M-Pesa confirmation code.`, 422, { parsed });
  if (parsed.amount < fee) return jsonError(`The amount (KSh ${parsed.amount.toLocaleString("en-KE")}) is below the ${PLANS[planOf(agency.plan)].label} monthly fee of KSh ${fee.toLocaleString("en-KE")}.`, 422, { parsed, fee });

  // Already used anywhere?
  const usedReceipt = (await db.select().from(tillReceipts).where(eq(tillReceipts.mpesaCode, parsed.code)))[0] as any;
  if (usedReceipt && usedReceipt.status === "redeemed") {
    return jsonError(`M-Pesa code ${parsed.code} has already been redeemed${usedReceipt.redeemedByAgencyId === agency.id ? " by your workspace" : " by another agency"}.`, 409, { code: parsed.code });
  }

  // Confirmed Till receipt (arrived via the webhook) → redeem immediately
  if (usedReceipt && (usedReceipt.status === "unused" || (usedReceipt.status === "pending-claim" && usedReceipt.claimedByAgencyId === agency.id))) {
    if (Number(usedReceipt.amount) < fee) return jsonError(`The Till receipt for ${parsed.code} is KSh ${usedReceipt.amount.toLocaleString("en-KE")} — below your KSh ${fee.toLocaleString("en-KE")} plan fee.`, 422);
    const months = Math.max(1, Math.floor(Number(usedReceipt.amount) / fee));
    const row = await renewAgency(agency.id, months, `Renewed by M-Pesa Till receipt ${parsed.code} (KSh ${usedReceipt.amount.toLocaleString("en-KE")})`);
    await db.update(tillReceipts).set({ status: "redeemed", redeemedByAgencyId: agency.id, redeemedAt: new Date(), monthsGranted: months, claimedByAgencyId: agency.id }).where(eq(tillReceipts.mpesaCode, parsed.code));
    await db.update(renewalClaims).set({ status: "approved", reviewedAt: new Date(), note: "Auto-approved by verified Till receipt" }).where(and(eq(renewalClaims.mpesaCode, parsed.code), eq(renewalClaims.status, "pending")));
    return jsonOk({ ok: true, outcome: "renewed", months, code: parsed.code, amount: usedReceipt.amount, periodEnd: (row as any).currentPeriodEnd, status: "active", tillNumber: cfg.tillNumber, tillName: cfg.tillName });
  }

  // Also allow a claim that was already saved by this agency (webhook later auto-approves it)
  const existingClaim = (await db.select().from(renewalClaims).where(and(eq(renewalClaims.mpesaCode, parsed.code), eq(renewalClaims.status, "pending"))))[0] as any;
  if (existingClaim) {
    return jsonOk({ ok: true, outcome: "pending", code: parsed.code, amount: parsed.amount, message: "This code is already pending confirmation by the platform owner. You'll be renewed automatically once the Till SMS is received." });
  }

  // Save the receipt as a pending claim + a renewal claim for the Platform Owner
  const stored = await storeTillReceipt(parsed, "agent-claim", agency.id);
  if (!stored.ok && !stored.duplicate) return jsonError(stored.error || "Could not save the claim", 422);
  const [claim] = await db.insert(renewalClaims).values({
    agencyId: agency.id, mpesaCode: parsed.code, amount: parsed.amount,
    months: Math.max(1, Math.floor(parsed.amount / fee)), rawSms: parsed.raw.slice(0, 1200),
    status: "pending", note: `Claimed by ${agency.name} — awaiting Till SMS confirmation`,
  }).returning();
  return jsonOk({
    ok: true, outcome: "pending", claimId: claim.id, code: parsed.code, amount: parsed.amount,
    tillNumber: cfg.tillNumber, tillName: cfg.tillName,
    message: `Claim saved for ${parsed.code}. The platform owner will confirm it, or it will auto-approve when the Till SMS arrives.`,
  }, 201);
});
