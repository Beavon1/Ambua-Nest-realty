import { db } from "@/db";
import { tenants, plots, notifications, UNIT_TYPES, METER_TYPES } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody, roleOf, denyRoles } from "@/lib/api-utils";
import { agencyIdOf, agencyById, agencyUnitCount, planOf, PLANS, subscriptionOf } from "@/lib/tenant";
import { and } from "drizzle-orm";

export const dynamic = "force-dynamic";

export const GET = withApi(async (req: NextRequest) => {
  const agencyId = await agencyIdOf(req);
  const rows = await db.select().from(tenants).where(eq(tenants.agencyId, agencyId)).orderBy(tenants.plotName, tenants.houseNo);
  return jsonOk(rows);
});

async function ensurePlot(plotName: string, agencyId: string) {
  const name = (plotName || "").trim();
  if (!name) return null;
  const existing = await db.select().from(plots).where(and(eq(plots.name, name), eq(plots.agencyId, agencyId)));
  if (existing.length) return existing[0];
  const [row] = await db.insert(plots).values({ name, agencyId }).returning();
  return row;
}

function tenantValues(body: any, plotId: string | null) {
  return {
    plotId,
    plotName: String(body.plotName || "").trim(),
    houseNo: String(body.houseNo || "").trim(),
    fullName: String(body.fullName || "").trim(),
    phone: body.phone || "",
    nationalId: String(body.nationalId || "").trim(),
    monthlyRent: Number(body.monthlyRent) || 0,
    securityDeposit: Number(body.securityDeposit) || 0,
    moveInDate: body.moveInDate || "",
    status: body.status || "Active",
    rentDueDay: Math.min(28, Math.max(1, Number(body.rentDueDay) || 5)),
    electricityBill: Number(body.electricityBill) || 0,
    waterBill: Number(body.waterBill) || 0,
    penaltyAmount: Number(body.penaltyAmount) || 0,
    noticeDate: body.noticeDate || "",
    expectedMoveOut: body.expectedMoveOut || "",
    noticeNotes: body.noticeNotes || "",
    unitType: (UNIT_TYPES as readonly string[]).includes(body.unitType) ? body.unitType : "Bed Sitter",
    caretakerRoom: body.caretakerRoom === true || body.caretakerRoom === "true" || body.caretakerRoom === 1,
    caretakerRoomNotes: body.caretakerRoomNotes || "",
    caretakerName: body.caretakerName || "",
    caretakerPhone: body.caretakerPhone || "",
    waterType: (METER_TYPES as readonly string[]).includes(body.waterType) ? body.waterType : "Postpaid",
    waterMeterNo: body.waterMeterNo || "",
    powerType: (METER_TYPES as readonly string[]).includes(body.powerType) ? body.powerType : "Prepaid",
    powerMeterNo: body.powerMeterNo || "",
  };
}

export const POST = withApi(async (req: NextRequest) => {
  const role = denyRoles(req, ["landlord", "tenant"], "adding tenants");
  const agencyId = await agencyIdOf(req);
  const body = await readJsonBody(req);
  if (!body.plotName || !body.houseNo || !body.fullName) {
    return jsonError("Plot, House No and Full Name required", 400);
  }
  // Plan gate: Starter ≤30 units, Growth ≤100, Pro unlimited
  const agency = await agencyById(agencyId);
  if (agency) {
    const sub = subscriptionOf(agency);
    if (!sub.writable) return jsonError(`Subscription ${sub.status} — renew to add tenants.`, 402);
    const limit = PLANS[planOf(agency.plan)].unitLimit;
    if (limit > 0) {
      const used = await agencyUnitCount(agencyId);
      if (used >= limit) return jsonError(`Unit limit reached (${used}/${limit}) on the ${PLANS[planOf(agency.plan)].label} plan. Upgrade to Growth or Pro to add more units.`, 402, { plan: agency.plan, limit, used });
    }
  }
  // A unit already occupied by an active tenant cannot be double-let
  const clash = await db.select().from(tenants).where(sql`${tenants.agencyId} = ${agencyId} AND ${tenants.plotName} = ${String(body.plotName).trim()} AND LOWER(${tenants.houseNo}) = LOWER(${String(body.houseNo).trim()}) AND ${tenants.status} IN ('Active','Notice Given')`);
  if (clash.length) return jsonError(`House ${body.houseNo} in ${body.plotName} is still occupied by ${clash[0].fullName}. Request a vacate first.`, 409);
  const plot = await ensurePlot(body.plotName, agencyId);
  const [row] = await db.insert(tenants).values({ ...tenantValues(body, plot?.id || null), agencyId, onboardedBy: role === "caretaker" ? "caretaker" : "admin" }).returning();
  if (role === "caretaker") {
    try {
      await db.insert(notifications).values({ type: "tenant_onboarded", title: `🏠 Caretaker onboarded ${row.fullName} → H${row.houseNo}`, message: `${row.plotName} — ${row.fullName} (${row.phone || "no phone"}) moved into House ${row.houseNo} (${row.unitType}). Rent ${row.monthlyRent}. Review in Tenants & Units.`, recipientRole: "admin", agencyId, plotName: row.plotName, houseNo: row.houseNo, tenantName: row.fullName, phone: row.phone, amount: row.monthlyRent, tenantId: row.id, status: "unread" });
    } catch {}
  }
  return jsonOk(row, 201);
});

const CARETAKER_EDITABLE = ["unitType", "waterType", "waterMeterNo", "powerType", "powerMeterNo"] as const;

export const PUT = withApi(async (req: NextRequest) => {
  const role = denyRoles(req, ["landlord", "tenant"], "editing tenants");
  const agencyId = await agencyIdOf(req);
  const body = await readJsonBody(req);
  if (!body.id) return jsonError("id required", 400);
  if (String(body.id).startsWith("temp-")) return jsonError("Tenant not yet synced to cloud — sync first", 409);

  if (role === "caretaker") {
    // Scoped edit: ONLY unit type + water/electricity details. Everything else is ignored.
    const existing = await db.select().from(tenants).where(and(eq(tenants.id, body.id), eq(tenants.agencyId, agencyId)));
    if (!existing.length) return jsonError("Tenant not found", 404);
    const patch: any = {};
    for (const k of CARETAKER_EDITABLE) if (body[k] !== undefined) patch[k] = body[k];
    if (patch.unitType !== undefined && !(UNIT_TYPES as readonly string[]).includes(patch.unitType)) return jsonError("Invalid unit type", 400);
    if (patch.waterType !== undefined && !(METER_TYPES as readonly string[]).includes(patch.waterType)) return jsonError("Invalid water type", 400);
    if (patch.powerType !== undefined && !(METER_TYPES as readonly string[]).includes(patch.powerType)) return jsonError("Invalid power type", 400);
    const [row] = await db.update(tenants).set({ ...patch, updatedAt: new Date() }).where(eq(tenants.id, body.id)).returning();
    return jsonOk(row);
  }

  if (!body.plotName || !body.houseNo || !body.fullName) {
    return jsonError("Plot, House No and Full Name required", 400);
  }
  const plot = await ensurePlot(body.plotName, agencyId);
  const prev = (await db.select().from(tenants).where(and(eq(tenants.id, body.id), eq(tenants.agencyId, agencyId))))[0] as any;
  const [row] = await db
    .update(tenants)
    .set({
      ...tenantValues(body, plot?.id || body.plotId || null),
      // preserve workflow fields unless explicitly sent
      onboardedBy: prev?.onboardedBy || "admin",
      vacateRequestStatus: body.vacateRequestStatus ?? prev?.vacateRequestStatus ?? "",
      vacateRequestDate: body.vacateRequestDate ?? prev?.vacateRequestDate ?? "",
      vacateRequestNotes: body.vacateRequestNotes ?? prev?.vacateRequestNotes ?? "",
      vacateRequestedBy: body.vacateRequestedBy ?? prev?.vacateRequestedBy ?? "",
      vacateReviewNote: body.vacateReviewNote ?? prev?.vacateReviewNote ?? "",
    vacateNoticeDate: body.vacateNoticeDate ?? prev?.vacateNoticeDate ?? "",
    vacateNoticeVia: body.vacateNoticeVia ?? prev?.vacateNoticeVia ?? "",
    vacateDueDate: body.vacateDueDate ?? prev?.vacateDueDate ?? "",
    vacateCutoffTime: body.vacateCutoffTime ?? prev?.vacateCutoffTime ?? "14:00",
    vacateNoticeNotes: body.vacateNoticeNotes ?? prev?.vacateNoticeNotes ?? "",
    vacateNoticeLoggedBy: body.vacateNoticeLoggedBy ?? prev?.vacateNoticeLoggedBy ?? "",
    vacateNoticeRef: body.vacateNoticeRef ?? prev?.vacateNoticeRef ?? "",
    vacateAckMessage: body.vacateAckMessage ?? prev?.vacateAckMessage ?? "",
    landlordNoticeAckBy: body.landlordNoticeAckBy ?? prev?.landlordNoticeAckBy ?? "",
      updatedAt: new Date(),
    })
    .where(eq(tenants.id, body.id))
    .returning();
  if (!row) return jsonError("Tenant not found", 404);
  return jsonOk(row);
});

export const DELETE = withApi(async (req: NextRequest) => {
  denyRoles(req, ["caretaker", "landlord", "tenant"], "deleting tenants");
  const agencyId = await agencyIdOf(req);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return jsonError("id required", 400);
  if (id.startsWith("temp-")) return jsonOk({ ok: true, skipped: "temp id" });
  // Keep payment history: payments.tenantId set null via FK, snapshot fields remain
  await db.delete(tenants).where(and(eq(tenants.id, id), eq(tenants.agencyId, agencyId)));
  return jsonOk({ ok: true });
});
