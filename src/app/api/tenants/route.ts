import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { plots, tenants, units } from "@/db/schema";
import { fail, isUniqueViolation, requireAgency } from "@/lib/auth";
import { tenantsWithBalance } from "@/lib/balances";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await requireAgency();
  if ("error" in g) return g.error;
  const agencyId = g.ctx.agency.id;
  const list = await tenantsWithBalance(agencyId);
  const plotRows = await db.select().from(plots).where(eq(plots.agencyId, agencyId));
  const unitRows = await db.select().from(units).where(eq(units.agencyId, agencyId));
  const plotName = new Map(plotRows.map((p) => [p.id, p.name]));
  const unitNo = new Map(unitRows.map((u) => [u.id, u.unitNumber]));
  return NextResponse.json({
    tenants: list.map((t) => ({
      ...t,
      plotName: plotName.get(t.plotId) ?? "",
      unitNumber: unitNo.get(t.unitId) ?? "",
    })),
  });
}

export async function POST(req: Request) {
  const g = await requireAgency(true);
  if ("error" in g) return g.error;
  const agencyId = g.ctx.agency.id;
  const body = await req.json().catch(() => ({}));
  const name = String(body.name ?? "").trim();
  const phone = String(body.phone ?? "").trim();
  const idNumber = String(body.idNumber ?? "").trim();
  const unitId = Number(body.unitId);
  const moveInDate = String(body.moveInDate ?? "").trim() || new Date().toISOString().slice(0, 10);
  if (!name || !phone || !unitId) return fail("Name, phone and unit are required");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(moveInDate)) return fail("Invalid move-in date");

  // Plot is derived server-side from the unit, scoped to this agency.
  const [unit] = await db
    .select()
    .from(units)
    .where(and(eq(units.id, unitId), eq(units.agencyId, agencyId)))
    .limit(1);
  if (!unit) return fail("Unit not found", 404);
  const rent = body.rent === undefined || body.rent === "" ? unit.rent : Number(body.rent);
  if (!Number.isFinite(rent) || rent < 0) return fail("Enter a valid rent amount");

  try {
    const [row] = await db
      .insert(tenants)
      .values({ agencyId, plotId: unit.plotId, unitId: unit.id, name, phone, idNumber, rent, moveInDate })
      .returning();
    return NextResponse.json({ tenant: row }, { status: 201 });
  } catch (e) {
    if (isUniqueViolation(e)) return fail("This unit already has an active tenant", 409);
    throw e;
  }
}

export async function PATCH(req: Request) {
  const g = await requireAgency(true);
  if ("error" in g) return g.error;
  const body = await req.json().catch(() => ({}));
  const id = Number(body.id);
  if (!id) return fail("Tenant id required");
  const res = await db
    .update(tenants)
    .set({ status: "vacated" })
    .where(and(eq(tenants.id, id), eq(tenants.agencyId, g.ctx.agency.id)))
    .returning({ id: tenants.id });
  if (!res.length) return fail("Tenant not found", 404);
  return NextResponse.json({ ok: true });
}
