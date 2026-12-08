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
  // Strictly one row per tenant: no joins are used, and DISTINCT ON (id) makes that
  // guarantee explicit so payments/agreements/photos can never multiply the list.
  const rows = await db.select().from(tenants).where(eq(tenants.agencyId, agencyId)).orderBy(tenants.plotName, tenants.houseNo);
  const seen = new Set<string>();
  const unique = rows.filter((t: any) => (seen.has(t.id) ? false : (seen.add(t.id), true)));
  return jsonOk(unique);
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
  const plotName = String(body.plotName).trim();
  const unit = String(body.houseNo).trim();
  const fullName = String(body.fullName).trim();
  const phone9 = String(body.phone || "").replace(/\D/g, "").slice(-9);

  // 1) The unit already has an ACTIVE tenant → "An active tenant already exists in this unit"
  const activeInUnit = await db.select().from(tenants).where(sql`
    ${tenants.agencyId} = ${agencyId}
    AND lower(trim(${tenants.plotName})) = lower(trim(${plotName}))
    AND lower(trim(${tenants.houseNo})) = lower(trim(${unit}))
    AND ${tenants.status} = 'Active'`);
  if (activeInUnit.length) {
    return jsonError(`An active tenant already exists in this unit (House ${unit}, ${plotName} — ${activeInUnit[0].fullName}). Edit that record or complete a vacate before adding another.`, 409, { duplicate: true, unit: unit, plot: plotName, existingTenantId: activeInUnit[0].id });
  }

  // 2) Same tenant (name and/or phone) already active in another unit → likely a double-submit
  const sameTenant = await db.select().from(tenants).where(sql`
    ${tenants.agencyId} = ${agencyId}
    AND ${tenants.status} = 'Active'
    AND lower(trim(${tenants.fullName})) = lower(trim(${fullName}))
    ${phone9 ? sql`AND right(regexp_replace(coalesce(${tenants.phone}, ''), '\D', '', 'g'), 9) = ${phone9}` : sql``}`);
  if (sameTenant.length) {
    return jsonError(`${sameTenant[0].fullName} is already registered as an active tenant in House ${sameTenant[0].houseNo} (${sameTenant[0].plotName}). This looks like a duplicate submission.`, 409, { duplicate: true, existingTenantId: sameTenant[0].id });
  }

  // 3) A unit under notice is still occupied
  const noticeInUnit = await db.select().from(tenants).where(sql`
    ${tenants.agencyId} = ${agencyId}
    AND lower(trim(${tenants.plotName})) = lower(trim(${plotName}))
    AND lower(trim(${tenants.houseNo})) = lower(trim(${unit}))
    AND ${tenants.status} = 'Notice Given'`);
  if (noticeInUnit.length) return jsonError(`House ${unit} in ${plotName} is still occupied by ${noticeInUnit[0].fullName} (vacating). Complete the vacate first.`, 409, { duplicate: true });
  const plot = await ensurePlot(body.plotName, agencyId);
  let row: any;
  try {
    [row] = await db.insert(tenants).values({ ...tenantValues(body, plot?.id || null), agencyId, onboardedBy: role === "caretaker" ? "caretaker" : "admin" }).returning();
  } catch (err: any) {
    // Partial unique index (agency_id, plot, unit) WHERE status='Active' — two requests raced.
    const code = err?.code || err?.cause?.code;
    const detail = String(err?.detail || err?.cause?.detail || err?.message || "");
    if (code === "23505" && /tenants_active_unit_uidx|agency_id.*plot_name.*house_no/i.test(detail)) {
      return jsonError("An active tenant already exists in this unit. Refresh the list — your record may have already been saved.", 409, { duplicate: true });
    }
    throw err;
  }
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
  // Cannot move a tenant into a unit that already has another ACTIVE tenant
  const occupied = await db.select().from(tenants).where(sql`
    ${tenants.agencyId} = ${agencyId}
    AND ${tenants.id} <> ${body.id}
    AND lower(trim(${tenants.plotName})) = lower(trim(${String(body.plotName).trim()}))
    AND lower(trim(${tenants.houseNo})) = lower(trim(${String(body.houseNo).trim()}))
    AND ${tenants.status} = 'Active'`);
  if (occupied.length && (body.status || "Active") === "Active") {
    return jsonError(`An active tenant already exists in this unit (${occupied[0].fullName}).`, 409, { duplicate: true, existingTenantId: occupied[0].id });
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
