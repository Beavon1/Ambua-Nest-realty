import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { plots, tenants, units } from "@/db/schema";
import { fail, isUniqueViolation, requireAgency } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await requireAgency();
  if ("error" in g) return g.error;
  const agencyId = g.ctx.agency.id;
  const rows = await db.select().from(units).where(eq(units.agencyId, agencyId)).orderBy(units.plotId, units.id);
  const plotRows = await db.select().from(plots).where(eq(plots.agencyId, agencyId));
  const active = await db
    .select({ unitId: tenants.unitId, name: tenants.name })
    .from(tenants)
    .where(and(eq(tenants.agencyId, agencyId), eq(tenants.status, "active")));
  const plotName = new Map(plotRows.map((p) => [p.id, p.name]));
  const occupant = new Map(active.map((t) => [t.unitId, t.name]));
  return NextResponse.json({
    units: rows.map((u) => ({
      ...u,
      plotName: plotName.get(u.plotId) ?? "",
      occupant: occupant.get(u.id) ?? null,
    })),
  });
}

export async function POST(req: Request) {
  const g = await requireAgency(true);
  if ("error" in g) return g.error;
  const agencyId = g.ctx.agency.id;
  const body = await req.json().catch(() => ({}));
  const plotId = Number(body.plotId);
  const unitNumber = String(body.unitNumber ?? "").trim();
  const rent = Number(body.rent ?? 0);
  if (!plotId || !unitNumber) return fail("Plot and unit number are required");
  if (!Number.isFinite(rent) || rent < 0) return fail("Enter a valid rent amount");

  const [plot] = await db
    .select({ id: plots.id })
    .from(plots)
    .where(and(eq(plots.id, plotId), eq(plots.agencyId, agencyId)))
    .limit(1);
  if (!plot) return fail("Plot not found", 404);

  try {
    const [row] = await db.insert(units).values({ agencyId, plotId, unitNumber, rent }).returning();
    return NextResponse.json({ unit: row }, { status: 201 });
  } catch (e) {
    if (isUniqueViolation(e)) return fail("This unit already exists in the selected plot", 409);
    throw e;
  }
}
