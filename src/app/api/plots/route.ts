import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { plots } from "@/db/schema";
import { resolveAuthenticatedAgency } from "@/lib/tenant";
import { assertWritableAgency, jsonError } from "@/lib/api-utils";
import { and, asc, eq } from "drizzle-orm";
import crypto from "crypto";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    if (!agency) return jsonError("Unauthorized", 401);
    const rows = await db
      .select()
      .from(plots)
      .where(eq(plots.agencyId, agency.id))
      .orderBy(asc(plots.createdAt));
    return NextResponse.json({ ok: true, plots: rows });
  } catch (err) {
    console.error("GET /api/plots error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to load plots.", 500);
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

    const name = String(body.name || "").trim();
    if (!name) return jsonError("Plot name is required.", 400);

    const baseSlug =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "plot";
    const slug = `${baseSlug}-${crypto.randomBytes(2).toString("hex")}`;

    const [created] = await db
      .insert(plots)
      .values({
        agencyId: agency.id,
        slug,
        name,
        location: String(body.location || agency.location || "Eldoret").trim(),
        totalUnits: Math.max(0, Number(body.totalUnits || 0)),
        landlordName: String(body.landlordName || "Landlord").trim(),
        landlordIdNo: String(body.landlordIdNo || "").trim(),
        landlordPhone: String(body.landlordPhone || "").trim(),
        caretakerName: String(body.caretakerName || "Plot Caretaker").trim(),
        caretakerPhone: String(body.caretakerPhone || "").trim(),
        caretakerPin: String(body.caretakerPin || "1234").trim().slice(0, 4) || "1234",
        caretakerRoomAvailable: Boolean(body.caretakerRoomAvailable),
        caretakerRoomNotes: String(body.caretakerRoomNotes || "").trim(),
        paybillBusinessNo: String(body.paybillBusinessNo || agency.paybillBusinessNo || "100400").trim(),
        paybillAccountNo: String(body.paybillAccountNo || agency.paybillAccountNo || "BENOM").trim(),
        paybillAccountName: String(body.paybillAccountName || agency.paybillAccountName || "BENOM ENTERPRISES").trim(),
        commissionPct: Math.max(0, Math.min(50, Number(body.commissionPct ?? agency.commissionPct ?? 10))),
        payoutBank: String(body.payoutBank || agency.payoutBank || "Equity Bank").trim(),
        payoutPaybill: String(body.payoutPaybill || agency.payoutPaybill || "247247").trim(),
        payoutAccount: String(body.payoutAccount || agency.payoutAccount || "407352").trim(),
        payoutAccountName: String(body.payoutAccountName || agency.payoutAccountName || agency.managerName).trim(),
      })
      .returning();

    return NextResponse.json({ ok: true, plot: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/plots error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to create plot.", 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    const lockErr = assertWritableAgency(agency);
    if (lockErr) return lockErr;
    if (!agency) return jsonError("Unauthorized", 401);

    const body = await req.json().catch(() => null);
    if (!body?.id) return jsonError("Plot id is required.", 400);

    const updates: Partial<typeof plots.$inferInsert> = {};
    if (typeof body.name === "string" && body.name.trim()) updates.name = body.name.trim();
    if (typeof body.location === "string") updates.location = body.location.trim();
    if (body.totalUnits !== undefined) updates.totalUnits = Math.max(0, Number(body.totalUnits || 0));
    if (typeof body.landlordName === "string") updates.landlordName = body.landlordName.trim();
    if (typeof body.landlordIdNo === "string") updates.landlordIdNo = body.landlordIdNo.trim();
    if (typeof body.landlordPhone === "string") updates.landlordPhone = body.landlordPhone.trim();
    if (typeof body.caretakerName === "string") updates.caretakerName = body.caretakerName.trim();
    if (typeof body.caretakerPhone === "string") updates.caretakerPhone = body.caretakerPhone.trim();
    if (typeof body.caretakerPin === "string" && /^\d{4}$/.test(body.caretakerPin.trim())) {
      updates.caretakerPin = body.caretakerPin.trim();
    }
    if (typeof body.caretakerRoomAvailable === "boolean") {
      updates.caretakerRoomAvailable = body.caretakerRoomAvailable;
    }
    if (typeof body.caretakerRoomNotes === "string") updates.caretakerRoomNotes = body.caretakerRoomNotes.trim();
    if (typeof body.paybillBusinessNo === "string") updates.paybillBusinessNo = body.paybillBusinessNo.trim();
    if (typeof body.paybillAccountNo === "string") updates.paybillAccountNo = body.paybillAccountNo.trim();
    if (typeof body.paybillAccountName === "string") updates.paybillAccountName = body.paybillAccountName.trim();
    if (body.commissionPct !== undefined) {
      updates.commissionPct = Math.max(0, Math.min(50, Number(body.commissionPct || 10)));
    }
    if (typeof body.payoutBank === "string") updates.payoutBank = body.payoutBank.trim();
    if (typeof body.payoutPaybill === "string") updates.payoutPaybill = body.payoutPaybill.trim();
    if (typeof body.payoutAccount === "string") updates.payoutAccount = body.payoutAccount.trim();
    if (typeof body.payoutAccountName === "string") updates.payoutAccountName = body.payoutAccountName.trim();

    const [updated] = await db
      .update(plots)
      .set(updates)
      .where(and(eq(plots.id, String(body.id)), eq(plots.agencyId, agency.id)))
      .returning();

    if (!updated) return jsonError("Plot not found.", 404);
    return NextResponse.json({ ok: true, plot: updated });
  } catch (err) {
    console.error("PATCH /api/plots error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to update plot.", 500);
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
      return jsonError("Caretakers and Landlords cannot delete plots.", 403);
    }
    if (!id) return jsonError("Plot id is required.", 400);

    const deleted = await db
      .delete(plots)
      .where(and(eq(plots.id, id), eq(plots.agencyId, agency.id)))
      .returning();

    if (deleted.length === 0) return jsonError("Plot not found.", 404);
    return NextResponse.json({ ok: true, deletedId: id });
  } catch (err) {
    console.error("DELETE /api/plots error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to delete plot.", 500);
  }
}
