import { db } from "@/db";
import { vacantUnits, plots, UNIT_TYPES, METER_TYPES } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody, denyRoles } from "@/lib/api-utils";
import { agencyIdOf } from "@/lib/tenant";
import { and } from "drizzle-orm";

export const dynamic = "force-dynamic";

export const GET = withApi(async (req: NextRequest) => {
  const agencyId = await agencyIdOf(req);
  const rows = await db.select().from(vacantUnits).where(eq(vacantUnits.agencyId, agencyId)).orderBy(vacantUnits.plotName, vacantUnits.houseNo);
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

function values(body: any) {
  return {
    plotName: String(body.plotName || "").trim(),
    houseNo: String(body.houseNo || "").trim(),
    unitType: (UNIT_TYPES as readonly string[]).includes(body.unitType) ? body.unitType : "Bed Sitter",
    monthlyRent: Number(body.monthlyRent) || 0,
    status: body.status || "Ready to Let",
    notes: body.notes || "",
    caretakerRoom: body.caretakerRoom === true || body.caretakerRoom === "true" || body.caretakerRoom === 1,
    caretakerRoomNotes: body.caretakerRoomNotes || "",
    waterType: (METER_TYPES as readonly string[]).includes(body.waterType) ? body.waterType : "Postpaid",
    waterMeterNo: body.waterMeterNo || "",
    powerType: (METER_TYPES as readonly string[]).includes(body.powerType) ? body.powerType : "Prepaid",
    powerMeterNo: body.powerMeterNo || "",
  };
}

export const POST = withApi(async (req: NextRequest) => {
  denyRoles(req, ["landlord", "tenant"], "changing vacant units");
  const agencyId = await agencyIdOf(req);
  const body = await readJsonBody(req);
  if (!body.plotName || !body.houseNo) return jsonError("Plot and House/Unit Code required", 400);
  await ensurePlot(body.plotName, agencyId);
  const [row] = await db.insert(vacantUnits).values({ ...values(body), agencyId }).returning();
  return jsonOk(row, 201);
});

export const PUT = withApi(async (req: NextRequest) => {
  denyRoles(req, ["landlord", "tenant"], "changing vacant units");
  const agencyId = await agencyIdOf(req);
  const body = await readJsonBody(req);
  if (!body.id) return jsonError("id required", 400);
  if (!body.plotName || !body.houseNo) return jsonError("Plot and House/Unit Code required", 400);
  await ensurePlot(body.plotName, agencyId);
  const [row] = await db.update(vacantUnits).set({ ...values(body), updatedAt: new Date() }).where(and(eq(vacantUnits.id, body.id), eq(vacantUnits.agencyId, agencyId))).returning();
  if (!row) return jsonError("Vacant unit not found", 404);
  return jsonOk(row);
});

export const DELETE = withApi(async (req: NextRequest) => {
  denyRoles(req, ["landlord", "tenant"], "changing vacant units");
  const agencyId = await agencyIdOf(req);
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return jsonError("id required", 400);
  await db.delete(vacantUnits).where(and(eq(vacantUnits.id, id), eq(vacantUnits.agencyId, agencyId)));
  return jsonOk({ ok: true });
});
