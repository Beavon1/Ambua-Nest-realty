import { db } from "@/db";
import { vacantUnits, plots } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

export async function GET() {
  const rows = await db.select().from(vacantUnits).orderBy(vacantUnits.plotName, vacantUnits.houseNo);
  return NextResponse.json(rows);
}

async function ensurePlot(plotName: string) {
  const name = (plotName || "").trim();
  if (!name) return null;
  const existing = await db.select().from(plots).where(eq(plots.name, name));
  if (existing.length) return existing[0];
  const [row] = await db.insert(plots).values({ name }).returning();
  return row;
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  if (!body.plotName || !body.houseNo) return NextResponse.json({ error: "Plot and House/Unit Code required" }, { status: 400 });
  await ensurePlot(body.plotName);
  const [row] = await db.insert(vacantUnits).values({
    plotName: body.plotName.trim(),
    houseNo: String(body.houseNo).trim(),
    unitType: body.unitType || "House",
    monthlyRent: Number(body.monthlyRent) || 0,
    status: body.status || "Ready to Let",
    notes: body.notes || "",
  }).returning();
  return NextResponse.json(row, { status: 201 });
}

export async function PUT(req: NextRequest) {
  const body = await req.json();
  if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });
  await ensurePlot(body.plotName);
  const [row] = await db.update(vacantUnits).set({
    plotName: body.plotName.trim(),
    houseNo: String(body.houseNo).trim(),
    unitType: body.unitType || "House",
    monthlyRent: Number(body.monthlyRent) || 0,
    status: body.status || "Ready to Let",
    notes: body.notes || "",
    updatedAt: new Date(),
  }).where(eq(vacantUnits.id, body.id)).returning();
  return NextResponse.json(row);
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });
  await db.delete(vacantUnits).where(eq(vacantUnits.id, id));
  return NextResponse.json({ ok: true });
}
