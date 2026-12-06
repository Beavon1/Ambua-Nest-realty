import { db } from "@/db";
import { tenants, plots, UNIT_TYPES, METER_TYPES } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const rows = await db.select().from(tenants).orderBy(tenants.plotName, tenants.houseNo);
  return jsonOk(rows);
});

async function ensurePlot(plotName: string) {
  const name = (plotName || "").trim();
  if (!name) return null;
  const existing = await db.select().from(plots).where(eq(plots.name, name));
  if (existing.length) return existing[0];
  const [row] = await db.insert(plots).values({ name }).returning();
  return row;
}

function tenantValues(body: any, plotId: string | null) {
  return {
    plotId,
    plotName: String(body.plotName || "").trim(),
    houseNo: String(body.houseNo || "").trim(),
    fullName: String(body.fullName || "").trim(),
    phone: body.phone || "",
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
  const body = await readJsonBody(req);
  if (!body.plotName || !body.houseNo || !body.fullName) {
    return jsonError("Plot, House No and Full Name required", 400);
  }
  const plot = await ensurePlot(body.plotName);
  const [row] = await db.insert(tenants).values(tenantValues(body, plot?.id || null)).returning();
  return jsonOk(row, 201);
});

export const PUT = withApi(async (req: NextRequest) => {
  const body = await readJsonBody(req);
  if (!body.id) return jsonError("id required", 400);
  if (String(body.id).startsWith("temp-")) return jsonError("Tenant not yet synced to cloud — sync first", 409);
  if (!body.plotName || !body.houseNo || !body.fullName) {
    return jsonError("Plot, House No and Full Name required", 400);
  }
  const plot = await ensurePlot(body.plotName);
  const [row] = await db
    .update(tenants)
    .set({ ...tenantValues(body, plot?.id || body.plotId || null), updatedAt: new Date() })
    .where(eq(tenants.id, body.id))
    .returning();
  if (!row) return jsonError("Tenant not found", 404);
  return jsonOk(row);
});

export const DELETE = withApi(async (req: NextRequest) => {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return jsonError("id required", 400);
  if (id.startsWith("temp-")) return jsonOk({ ok: true, skipped: "temp id" });
  // Keep payment history: payments.tenantId set null via FK, snapshot fields remain
  await db.delete(tenants).where(eq(tenants.id, id));
  return jsonOk({ ok: true });
});
