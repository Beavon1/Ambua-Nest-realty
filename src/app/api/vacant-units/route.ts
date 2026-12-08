import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { plots, vacantUnits } from "@/db/schema";
import { resolveAuthenticatedAgency } from "@/lib/tenant";
import { assertWritableAgency, jsonError } from "@/lib/api-utils";
import { and, asc, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    if (!agency) return jsonError("Unauthorized", 401);
    const rows = await db
      .select()
      .from(vacantUnits)
      .where(eq(vacantUnits.agencyId, agency.id))
      .orderBy(asc(vacantUnits.plotName), asc(vacantUnits.unitNumber));
    return NextResponse.json({ ok: true, vacantUnits: rows });
  } catch (err) {
    console.error("GET /api/vacant-units error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to load vacant units.", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    const lockErr = assertWritableAgency(agency);
    if (lockErr) return lockErr;
    if (!agency) return jsonError("Unauthorized", 401);

    const body = await req.json().catch(() => null);
    if (!body) return jsonError("Invalid JSON body.", 400);

    const plotId = String(body.plotId || "").trim();
    const unitNumber = String(body.unitNumber || "").trim();
    if (!plotId || !unitNumber) {
      return jsonError("Plot and House / Unit Number are required.", 400);
    }

    const plotRows = await db
      .select()
      .from(plots)
      .where(and(eq(plots.id, plotId), eq(plots.agencyId, agency.id)))
      .limit(1);
    if (!plotRows[0]) return jsonError("Selected plot not found.", 404);

    const [created] = await db
      .insert(vacantUnits)
      .values({
        agencyId: agency.id,
        plotId: plotRows[0].id,
        plotName: plotRows[0].name,
        unitNumber,
        unitType: String(body.unitType || "Bed Sitter").trim(),
        monthlyRent: Math.max(0, Number(body.monthlyRent || 0)),
        waterType: String(body.waterType || "Postpaid").trim(),
        powerType: String(body.powerType || "Prepaid").trim(),
        caretakerRoomAvailable: Boolean(
          body.caretakerRoomAvailable ?? plotRows[0].caretakerRoomAvailable
        ),
        status: String(body.status || "Ready to Let").trim(),
        notes: String(body.notes || "").trim(),
      })
      .returning();

    return NextResponse.json({ ok: true, vacantUnit: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/vacant-units error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to save vacant unit.", 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    const lockErr = assertWritableAgency(agency);
    if (lockErr) return lockErr;
    if (!agency) return jsonError("Unauthorized", 401);

    const body = await req.json().catch(() => null);
    if (!body?.id) return jsonError("Vacant unit id is required.", 400);

    const updates: Partial<typeof vacantUnits.$inferInsert> = {};
    if (typeof body.unitNumber === "string" && body.unitNumber.trim()) updates.unitNumber = body.unitNumber.trim();
    if (typeof body.unitType === "string") updates.unitType = body.unitType.trim();
    if (body.monthlyRent !== undefined) updates.monthlyRent = Math.max(0, Number(body.monthlyRent || 0));
    if (typeof body.waterType === "string") updates.waterType = body.waterType.trim();
    if (typeof body.powerType === "string") updates.powerType = body.powerType.trim();
    if (typeof body.status === "string") updates.status = body.status.trim();
    if (typeof body.notes === "string") updates.notes = body.notes.trim();

    const [updated] = await db
      .update(vacantUnits)
      .set(updates)
      .where(and(eq(vacantUnits.id, String(body.id)), eq(vacantUnits.agencyId, agency.id)))
      .returning();

    if (!updated) return jsonError("Vacant unit not found.", 404);
    return NextResponse.json({ ok: true, vacantUnit: updated });
  } catch (err) {
    console.error("PATCH /api/vacant-units error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to update vacant unit.", 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    const lockErr = assertWritableAgency(agency);
    if (lockErr) return lockErr;
    if (!agency) return jsonError("Unauthorized", 401);

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const role = searchParams.get("role") || "admin";
    if (role !== "admin") {
      return jsonError("Caretakers and Landlords cannot delete units.", 403);
    }
    if (!id) return jsonError("Vacant unit id is required.", 400);

    const deleted = await db
      .delete(vacantUnits)
      .where(and(eq(vacantUnits.id, id), eq(vacantUnits.agencyId, agency.id)))
      .returning();

    if (deleted.length === 0) return jsonError("Vacant unit not found.", 404);
    return NextResponse.json({ ok: true, deletedId: id });
  } catch (err) {
    console.error("DELETE /api/vacant-units error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to delete vacant unit.", 500);
  }
}
