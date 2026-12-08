import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { agreements, agreementPhotos } from "@/db/schema";
import { ensureBootstrapped } from "@/db/bootstrap";
import { resolveAuthenticatedAgency } from "@/lib/tenant";
import { assertWritableAgency, jsonError } from "@/lib/api-utils";
import { computeSha256 } from "@/lib/crypto";
import { and, asc, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    if (!agency) return jsonError("Unauthorized", 401);
    const rows = await db
      .select()
      .from(agreementPhotos)
      .where(eq(agreementPhotos.agencyId, agency.id))
      .orderBy(asc(agreementPhotos.uploadedAt));
    return NextResponse.json({ ok: true, photos: rows });
  } catch (err) {
    console.error("GET /api/agreement-photos error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to load condition photos.", 500);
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

    const imageData = String(body.imageData || "").trim();
    const unitLabel = String(body.unitLabel || "").trim();
    const stage = body.stage === "move_out" ? "move_out" : "move_in";
    const uploaderRole = body.uploaderRole === "Caretaker" ? "Caretaker" : "Agent";

    if (!imageData || !unitLabel) {
      return jsonError("Photo image data and unit identifier are required.", 400);
    }

    const nowIso = new Date().toISOString();
    const sha256Hash = computeSha256(`${imageData}|${unitLabel}|${stage}|${nowIso}`);

    // Append-only insert: never overwrites existing photos
    const [created] = await db
      .insert(agreementPhotos)
      .values({
        agencyId: agency.id,
        agreementId: body.agreementId ? String(body.agreementId) : null,
        tenantId: body.tenantId ? String(body.tenantId) : null,
        plotId: body.plotId ? String(body.plotId) : null,
        unitLabel,
        stage,
        imageData,
        caption: String(body.caption || "").trim(),
        uploaderRole,
        originalFileDate: String(body.originalFileDate || nowIso),
        sha256Hash,
        lockedByTenant: false,
      })
      .returning();

    return NextResponse.json({ ok: true, photo: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/agreement-photos error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to upload photo.", 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const body = await req.json().catch(() => null);
    if (!body) return jsonError("Invalid JSON body.", 400);

    if (body.action !== "tenant-approve-lock") {
      return jsonError("Tamper-proof photos cannot be edited once uploaded.", 403);
    }

    const stage = body.stage === "move_out" ? "move_out" : "move_in";
    const tenantApprovedBy = String(body.tenantName || "").trim();
    const tenantApprovedId = String(body.tenantNationalId || "").trim();

    if (!tenantApprovedBy) {
      return jsonError("Tenant name is required to approve and lock condition photos.", 400);
    }

    const now = new Date();

    // Supports either standalone agreement ref OR authenticated agency tenant/agreement
    if (body.refCode) {
      const agRows = await db
        .select()
        .from(agreements)
        .where(eq(agreements.refCode, String(body.refCode)))
        .limit(1);
      if (!agRows[0]) return jsonError("Agreement not found.", 404);
      const locked = await db
        .update(agreementPhotos)
        .set({
          lockedByTenant: true,
          tenantApprovedAt: now,
          tenantApprovedBy,
          tenantApprovedId: tenantApprovedId || "Approved by Tenant",
        })
        .where(
          and(
            eq(agreementPhotos.agreementId, agRows[0].id),
            eq(agreementPhotos.stage, stage),
            eq(agreementPhotos.lockedByTenant, false)
          )
        )
        .returning();
      return NextResponse.json({ ok: true, lockedCount: locked.length, photos: locked });
    }

    const { agency } = await resolveAuthenticatedAgency();
    const lockErr = assertWritableAgency(agency);
    if (lockErr) return lockErr;
    if (!agency) return jsonError("Unauthorized", 401);

    const conditions = [
      eq(agreementPhotos.agencyId, agency.id),
      eq(agreementPhotos.stage, stage),
      eq(agreementPhotos.lockedByTenant, false),
    ];
    if (body.agreementId) {
      conditions.push(eq(agreementPhotos.agreementId, String(body.agreementId)));
    } else if (body.tenantId) {
      conditions.push(eq(agreementPhotos.tenantId, String(body.tenantId)));
    } else if (body.photoId) {
      conditions.push(eq(agreementPhotos.id, String(body.photoId)));
    }

    const locked = await db
      .update(agreementPhotos)
      .set({
        lockedByTenant: true,
        tenantApprovedAt: now,
        tenantApprovedBy,
        tenantApprovedId: tenantApprovedId || "Approved by Tenant",
      })
      .where(and(...conditions))
      .returning();

    return NextResponse.json({ ok: true, lockedCount: locked.length, photos: locked });
  } catch (err) {
    console.error("PATCH /api/agreement-photos error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to lock photos.", 500);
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
    if (!id) return jsonError("Photo id is required.", 400);

    const rows = await db
      .select()
      .from(agreementPhotos)
      .where(and(eq(agreementPhotos.id, id), eq(agreementPhotos.agencyId, agency.id)))
      .limit(1);

    if (!rows[0]) return jsonError("Photo not found.", 404);

    // Hard lock enforced for ALL roles including Admin/Agent
    if (rows[0].lockedByTenant) {
      return jsonError(
        "Locked by tenant condition approval — cannot be edited or deleted by any role, including Admin.",
        403
      );
    }

    await db
      .delete(agreementPhotos)
      .where(and(eq(agreementPhotos.id, id), eq(agreementPhotos.agencyId, agency.id)));

    return NextResponse.json({ ok: true, deletedId: id });
  } catch (err) {
    console.error("DELETE /api/agreement-photos error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to delete photo.", 500);
  }
}
