import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  agreements,
  agreementPhotos,
  notifications,
  plots,
  tenants,
} from "@/db/schema";
import { ensureBootstrapped } from "@/db/bootstrap";
import { resolveAuthenticatedAgency } from "@/lib/tenant";
import { assertWritableAgency, jsonError } from "@/lib/api-utils";
import { and, desc, eq } from "drizzle-orm";
import crypto from "crypto";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    if (!agency) return jsonError("Unauthorized", 401);
    const rows = await db
      .select()
      .from(agreements)
      .where(eq(agreements.agencyId, agency.id))
      .orderBy(desc(agreements.createdAt));
    return NextResponse.json({ ok: true, agreements: rows });
  } catch (err) {
    console.error("GET /api/agreements error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to load agreements.", 500);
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

    const tenantId = body.tenantId ? String(body.tenantId) : null;
    let plotId = String(body.plotId || "");
    let plotName = String(body.plotName || "").trim();
    let unitNumber = String(body.unitNumber || "").trim();
    let unitType = String(body.unitType || "Bed Sitter").trim();
    let tenantName = String(body.tenantName || "").trim();
    let tenantNationalId = String(body.tenantNationalId || "").trim();
    let tenantPhone = String(body.tenantPhone || "").trim();
    let monthlyRent = Math.max(0, Number(body.monthlyRent || 0));
    let depositAmount = Math.max(0, Number(body.depositAmount ?? monthlyRent));
    let waterType = String(body.waterType || "Postpaid").trim();
    let powerType = String(body.powerType || "Prepaid").trim();
    let startDate = String(body.startDate || new Date().toISOString().slice(0, 10));

    if (tenantId) {
      const tRows = await db
        .select()
        .from(tenants)
        .where(and(eq(tenants.id, tenantId), eq(tenants.agencyId, agency.id)))
        .limit(1);
      if (tRows[0]) {
        const t = tRows[0];
        plotId = t.plotId;
        plotName = t.plotName;
        unitNumber = t.unitNumber;
        unitType = t.unitType;
        tenantName = tenantName || t.fullName;
        tenantNationalId = tenantNationalId || t.nationalId;
        tenantPhone = tenantPhone || t.phone;
        monthlyRent = monthlyRent || t.rentAmount;
        depositAmount = depositAmount || t.depositAmount;
        waterType = t.waterType;
        powerType = t.powerType;
        startDate = t.moveInDate || startDate;
      }
    }

    if (!plotId) return jsonError("Plot is required to create an agreement.", 400);

    const pRows = await db
      .select()
      .from(plots)
      .where(and(eq(plots.id, plotId), eq(plots.agencyId, agency.id)))
      .limit(1);

    const plot = pRows[0];
    if (!plot) return jsonError("Plot not found.", 404);

    plotName = plotName || plot.name;
    if (!unitNumber || !tenantName || !tenantPhone) {
      return jsonError("Unit Number, Tenant Name, and Tenant Phone are required.", 400);
    }

    const year = new Date().getFullYear();
    const refCode = `ANR-AGR-${year}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

    const [created] = await db
      .insert(agreements)
      .values({
        agencyId: agency.id,
        refCode,
        plotId: plot.id,
        tenantId,
        plotName,
        unitNumber,
        unitType,
        location: plot.location || agency.location || "Eldoret",
        agreementDate: new Date().toISOString().slice(0, 10),
        startDate,
        monthlyRent,
        depositAmount,
        waterType,
        powerType,
        paybillDetails: `HFCB Paybill ${plot.paybillBusinessNo} | Account: ${plot.paybillAccountNo} (${plot.paybillAccountName})`,
        landlordName: String(body.landlordName || plot.landlordName || (agency.isPrimary ? "Benedict Nyatangi" : agency.managerName)).trim(),
        landlordIdNo: String(body.landlordIdNo || plot.landlordIdNo || "").trim(),
        landlordPhone: String(body.landlordPhone || plot.landlordPhone || "").trim(),
        tenantName,
        tenantNationalId,
        tenantPhone,
        agentName: String(body.agentName || agency.managerName).trim(),
        caretakerName: String(body.caretakerName || plot.caretakerName || "").trim(),
        signingMode: body.signingMode === "offline" ? "offline" : "online",
        status: "Sent to Tenant",
      })
      .returning();

    return NextResponse.json({ ok: true, agreement: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/agreements error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to create agreement.", 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const body = await req.json().catch(() => null);
    if (!body) return jsonError("Invalid JSON body.", 400);

    const action = String(body.action || "");
    const refCode = body.refCode ? String(body.refCode).trim() : "";
    const id = body.id ? String(body.id).trim() : "";

    // Standalone Tenant Sign-Only submission works by refCode without workspace cookie
    if (action === "tenant-sign") {
      if (!refCode && !id) return jsonError("Agreement reference is required.", 400);
      const agRows = await db
        .select()
        .from(agreements)
        .where(refCode ? eq(agreements.refCode, refCode) : eq(agreements.id, id))
        .limit(1);

      const ag = agRows[0];
      if (!ag) return jsonError("Agreement not found.", 404);

      const tenantAgreed = Boolean(body.tenantAgreed);
      const tenantNationalId = String(body.tenantNationalId ?? ag.tenantNationalId).trim();
      const tenantSignatureData = String(body.tenantSignatureData ?? ag.tenantSignatureData).trim();
      const tenantName = body.allowTenantNameEdit && body.tenantName
        ? String(body.tenantName).trim()
        : ag.tenantName;
      const tenantPhone = body.allowTenantNameEdit && body.tenantPhone
        ? String(body.tenantPhone).trim()
        : ag.tenantPhone;

      if (!tenantAgreed) {
        return jsonError(
          "Please tick the agreement confirmation box before submitting.",
          400
        );
      }
      if (!tenantNationalId && !tenantSignatureData) {
        return jsonError(
          "Please provide either your National ID / Passport Number OR a drawn signature.",
          400
        );
      }

      const now = new Date();
      const nextStatus = ag.landlordApproved
        ? "Fully Approved & Executed"
        : ag.agentApproved
        ? "Agent Stamped — Awaiting Landlord Approval"
        : "Signed by Tenant — Awaiting Agent Stamp & Caretaker Witness";

      const [updated] = await db
        .update(agreements)
        .set({
          tenantName,
          tenantPhone,
          tenantNationalId,
          tenantSignatureData,
          tenantAgreed: true,
          tenantSignedAt: now,
          status: nextStatus,
        })
        .where(eq(agreements.id, ag.id))
        .returning();

      // Automatically lock Before Move-In photos upon tenant signing
      await db
        .update(agreementPhotos)
        .set({
          lockedByTenant: true,
          tenantApprovedAt: now,
          tenantApprovedBy: tenantName,
          tenantApprovedId: tenantNationalId || "Signature Verified",
        })
        .where(
          and(
            eq(agreementPhotos.agreementId, ag.id),
            eq(agreementPhotos.stage, "move_in"),
            eq(agreementPhotos.lockedByTenant, false)
          )
        );

      // Update tenant record National ID if present
      if (ag.tenantId && tenantNationalId) {
        await db
          .update(tenants)
          .set({ nationalId: tenantNationalId })
          .where(eq(tenants.id, ag.tenantId));
      }

      await db.insert(notifications).values({
        agencyId: ag.agencyId,
        type: "agreement",
        title: `Tenant Signed Agreement ${ag.refCode}`,
        message: `${tenantName} (${ag.plotName} — ${ag.unitNumber}) signed the tenancy agreement and locked Move-In condition photos.`,
      });

      return NextResponse.json({ ok: true, agreement: updated });
    }

    // All other agreement actions require authenticated agency session
    const { agency } = await resolveAuthenticatedAgency();
    const lockErr = assertWritableAgency(agency);
    if (lockErr) return lockErr;
    if (!agency) return jsonError("Unauthorized", 401);

    const agRows = await db
      .select()
      .from(agreements)
      .where(and(eq(agreements.id, id), eq(agreements.agencyId, agency.id)))
      .limit(1);

    const ag = agRows[0];
    if (!ag) return jsonError("Agreement not found.", 404);

    const now = new Date();

    if (action === "caretaker-witness") {
      const caretakerPresent =
        body.caretakerPresent !== undefined ? Boolean(body.caretakerPresent) : ag.caretakerPresent;
      const caretakerApproved = caretakerPresent ? Boolean(body.caretakerApproved ?? true) : false;
      const [updated] = await db
        .update(agreements)
        .set({
          caretakerName: String(body.caretakerName || ag.caretakerName || "Caretaker").trim(),
          caretakerPresent,
          caretakerApproved,
          caretakerApprovedAt: caretakerApproved ? now : null,
        })
        .where(and(eq(agreements.id, ag.id), eq(agreements.agencyId, agency.id)))
        .returning();
      return NextResponse.json({ ok: true, agreement: updated });
    }

    if (action === "agent-stamp") {
      const nextStatus = ag.landlordApproved
        ? "Fully Approved & Executed"
        : "Agent Stamped — Awaiting Landlord Approval";

      const [updated] = await db
        .update(agreements)
        .set({
          agentName: String(body.agentName || ag.agentName || agency.managerName).trim(),
          agentApproved: true,
          agentApprovedAt: now,
          status: nextStatus,
        })
        .where(and(eq(agreements.id, ag.id), eq(agreements.agencyId, agency.id)))
        .returning();

      await db.insert(notifications).values({
        agencyId: agency.id,
        type: "agreement",
        title: `Agent Stamped & Forwarded — ${ag.refCode}`,
        message: `${agency.name} applied official stamp to ${ag.tenantName}'s agreement and routed it to ${ag.landlordName} for final approval.`,
      });

      return NextResponse.json({ ok: true, agreement: updated });
    }

    if (action === "landlord-approve") {
      const [updated] = await db
        .update(agreements)
        .set({
          landlordApproved: true,
          landlordApprovedAt: now,
          status: "Fully Approved & Executed",
        })
        .where(and(eq(agreements.id, ag.id), eq(agreements.agencyId, agency.id)))
        .returning();

      await db.insert(notifications).values({
        agencyId: agency.id,
        type: "agreement",
        title: `Landlord Approved Agreement — ${ag.refCode}`,
        message: `${ag.landlordName} approved ${ag.tenantName} (${ag.plotName} — ${ag.unitNumber}). Agreement is now Fully Approved & Executed.`,
      });

      return NextResponse.json({ ok: true, agreement: updated });
    }

    if (action === "offline-scan") {
      const scanData = String(body.offlineScanData || "").trim();
      const scanName = String(body.offlineScanName || "signed-scan.jpg").trim();
      if (!scanData) return jsonError("Please attach a photo or PDF scan.", 400);

      const [updated] = await db
        .update(agreements)
        .set({
          signingMode: "offline",
          offlineScanData: scanData,
          offlineScanName: scanName,
          tenantAgreed: true,
          tenantSignedAt: ag.tenantSignedAt || now,
          status: ag.landlordApproved
            ? "Fully Approved & Executed"
            : ag.agentApproved
            ? "Agent Stamped — Awaiting Landlord Approval"
            : "Signed by Tenant — Awaiting Agent Stamp & Caretaker Witness",
        })
        .where(and(eq(agreements.id, ag.id), eq(agreements.agencyId, agency.id)))
        .returning();

      return NextResponse.json({ ok: true, agreement: updated });
    }

    if (action === "admin-edit-tenant") {
      const [updated] = await db
        .update(agreements)
        .set({
          tenantName: String(body.tenantName || ag.tenantName).trim(),
          tenantNationalId: String(body.tenantNationalId ?? ag.tenantNationalId).trim(),
          tenantPhone: String(body.tenantPhone || ag.tenantPhone).trim(),
          unitType: String(body.unitType || ag.unitType).trim(),
          waterType: String(body.waterType || ag.waterType).trim(),
          powerType: String(body.powerType || ag.powerType).trim(),
          monthlyRent: Math.max(0, Number(body.monthlyRent ?? ag.monthlyRent)),
          depositAmount: Math.max(0, Number(body.depositAmount ?? ag.depositAmount)),
          startDate: String(body.startDate || ag.startDate).trim(),
          landlordName: String(body.landlordName || ag.landlordName).trim(),
          landlordIdNo: String(body.landlordIdNo ?? ag.landlordIdNo).trim(),
          landlordPhone: String(body.landlordPhone ?? ag.landlordPhone).trim(),
        })
        .where(and(eq(agreements.id, ag.id), eq(agreements.agencyId, agency.id)))
        .returning();

      return NextResponse.json({ ok: true, agreement: updated });
    }

    return jsonError("Unsupported agreement action.", 400);
  } catch (err) {
    console.error("PATCH /api/agreements error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to update agreement.", 500);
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
    const role = (searchParams.get("role") || "admin").toLowerCase();
    if (role !== "admin") return jsonError("Only Admin can delete agreements.", 403);
    if (!id) return jsonError("Agreement id is required.", 400);

    const deleted = await db
      .delete(agreements)
      .where(and(eq(agreements.id, id), eq(agreements.agencyId, agency.id)))
      .returning();

    if (deleted.length === 0) return jsonError("Agreement not found.", 404);
    return NextResponse.json({ ok: true, deletedId: id });
  } catch (err) {
    console.error("DELETE /api/agreements error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to delete agreement.", 500);
  }
}
