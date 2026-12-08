import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { notifications, plots, tenants, vacantUnits } from "@/db/schema";
import { checkUnitCapacity, resolveAuthenticatedAgency } from "@/lib/tenant";
import { assertWritableAgency, jsonError } from "@/lib/api-utils";
import { getDefaultNextMonthFifth } from "@/lib/messages";
import { and, asc, eq, sql } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    if (!agency) return jsonError("Unauthorized", 401);

    // Strictly query tenants alone — zero LEFT JOIN multiplication!
    const rows = await db
      .select()
      .from(tenants)
      .where(eq(tenants.agencyId, agency.id))
      .orderBy(asc(tenants.plotName), asc(tenants.unitNumber));

    return NextResponse.json({ ok: true, tenants: rows });
  } catch (err) {
    console.error("GET /api/tenants error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to load tenants.", 500);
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

    const role = String(body.role || "admin").toLowerCase();
    if (role === "landlord") {
      return jsonError("Landlord view is read-only and cannot add tenants.", 403);
    }

    const fullName = String(body.fullName || "").trim();
    const phone = String(body.phone || "").trim();
    const unitNumber = String(body.unitNumber || "").trim();
    let plotId = String(body.plotId || "").trim();
    const plotNameInput = String(body.plotName || "").trim();

    if (!fullName || !phone || !unitNumber || (!plotId && !plotNameInput)) {
      return jsonError(
        "Plot, House/Unit No., Tenant Full Name, and Phone Number are required.",
        400
      );
    }

    // Resolve plot or auto-create if plotName supplied by Admin
    let plotRow = null;
    if (plotId) {
      const found = await db
        .select()
        .from(plots)
        .where(and(eq(plots.id, plotId), eq(plots.agencyId, agency.id)))
        .limit(1);
      plotRow = found[0] || null;
    } else if (plotNameInput) {
      const found = await db
        .select()
        .from(plots)
        .where(
          and(
            eq(plots.agencyId, agency.id),
            sql`LOWER(TRIM(${plots.name})) = LOWER(TRIM(${plotNameInput}))`
          )
        )
        .limit(1);
      plotRow = found[0] || null;
      if (!plotRow && role === "admin") {
        const slug = plotNameInput
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "");
        const [newPlot] = await db
          .insert(plots)
          .values({
            agencyId: agency.id,
            slug: `${slug || "plot"}-${Date.now().toString(36)}`,
            name: plotNameInput,
            location: agency.location || "Eldoret",
            totalUnits: 1,
            landlordName: agency.isPrimary ? "Benedict Nyatangi" : agency.managerName,
            paybillBusinessNo: agency.paybillBusinessNo,
            paybillAccountNo: agency.paybillAccountNo,
            paybillAccountName: agency.paybillAccountName,
            commissionPct: agency.commissionPct,
            payoutBank: agency.payoutBank,
            payoutPaybill: agency.payoutPaybill,
            payoutAccount: agency.payoutAccount,
            payoutAccountName: agency.payoutAccountName,
          })
          .returning();
        plotRow = newPlot;
      }
    }

    if (!plotRow) {
      return jsonError("Selected plot was not found in your agency.", 404);
    }
    plotId = plotRow.id;

    const status = String(body.status || "active").toLowerCase() === "vacated" ? "vacated" : "active";

    // Enforce plan unit limits
    if (status === "active") {
      const cap = await checkUnitCapacity(agency);
      if (!cap.allowed) {
        return jsonError(
          `Your ${agency.plan.toUpperCase()} plan limit of ${cap.maxUnits} active units has been reached (${cap.activeUnits}/${cap.maxUnits}). Upgrade your plan to add more units.`,
          403
        );
      }

      // Duplicate active unit guard (case-insensitive trimmed unit_number)
      const dupUnit = await db
        .select({ id: tenants.id, fullName: tenants.fullName })
        .from(tenants)
        .where(
          and(
            eq(tenants.agencyId, agency.id),
            eq(tenants.plotId, plotId),
            eq(tenants.status, "active"),
            sql`LOWER(TRIM(${tenants.unitNumber})) = LOWER(TRIM(${unitNumber}))`
          )
        )
        .limit(1);

      if (dupUnit.length > 0) {
        return jsonError(
          `An active tenant already exists in this unit (${unitNumber} — ${dupUnit[0].fullName}).`,
          409
        );
      }

      // Duplicate active phone + unit guard
      const dupPhone = await db
        .select({ id: tenants.id })
        .from(tenants)
        .where(
          and(
            eq(tenants.agencyId, agency.id),
            eq(tenants.plotId, plotId),
            eq(tenants.status, "active"),
            sql`LOWER(TRIM(${tenants.phone})) = LOWER(TRIM(${phone}))`,
            sql`LOWER(TRIM(${tenants.unitNumber})) = LOWER(TRIM(${unitNumber}))`
          )
        )
        .limit(1);

      if (dupPhone.length > 0) {
        return jsonError("An active tenant already exists in this unit.", 409);
      }
    }

    const [created] = await db
      .insert(tenants)
      .values({
        agencyId: agency.id,
        plotId,
        plotName: plotRow.name,
        unitNumber,
        unitType: String(body.unitType || "Bed Sitter").trim(),
        fullName,
        nationalId: String(body.nationalId || "").trim(),
        phone,
        rentAmount: Math.max(0, Number(body.rentAmount || 0)),
        depositAmount: Math.max(0, Number(body.depositAmount ?? body.rentAmount ?? 0)),
        rentDueDay: Math.max(1, Math.min(28, Number(body.rentDueDay || 5))),
        moveInDate: String(body.moveInDate || new Date().toISOString().slice(0, 10)),
        status,
        waterType: String(body.waterType || "Postpaid").trim(),
        waterMeterNo: String(body.waterMeterNo || "").trim(),
        waterBill: Math.max(0, Number(body.waterBill || 0)),
        powerType: String(body.powerType || "Prepaid").trim(),
        powerMeterNo: String(body.powerMeterNo || "").trim(),
        electricityBill: Math.max(0, Number(body.electricityBill || 0)),
        penaltyAmount: Math.max(0, Number(body.penaltyAmount || 0)),
        penaltyNotes: String(body.penaltyNotes || "").trim(),
        caretakerRoomAvailable: Boolean(
          body.caretakerRoomAvailable ?? plotRow.caretakerRoomAvailable
        ),
        caretakerRoomNotes: String(
          body.caretakerRoomNotes || plotRow.caretakerRoomNotes || ""
        ).trim(),
        onboardedBy: role === "caretaker" ? "Caretaker" : "Admin",
      })
      .returning();

    // Remove matching vacant unit record if tenant was assigned into a vacant unit
    if (status === "active") {
      await db
        .delete(vacantUnits)
        .where(
          and(
            eq(vacantUnits.agencyId, agency.id),
            eq(vacantUnits.plotId, plotId),
            sql`LOWER(TRIM(${vacantUnits.unitNumber})) = LOWER(TRIM(${unitNumber}))`
          )
        );
    }

    return NextResponse.json({ ok: true, tenant: created }, { status: 201 });
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr?.code === "23505") {
      return jsonError("An active tenant already exists in this unit.", 409);
    }
    console.error("POST /api/tenants error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to save tenant.", 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    const lockErr = assertWritableAgency(agency);
    if (lockErr) return lockErr;
    if (!agency) return jsonError("Unauthorized", 401);

    const body = await req.json().catch(() => null);
    if (!body?.id) return jsonError("Tenant id is required.", 400);

    const existingRows = await db
      .select()
      .from(tenants)
      .where(and(eq(tenants.id, String(body.id)), eq(tenants.agencyId, agency.id)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) return jsonError("Tenant not found.", 404);

    const action = String(body.action || "update");
    const role = String(body.role || "admin").toLowerCase();

    // 1. Caretaker scoped edit (ONLY Unit Type & Water/Electricity details)
    if (action === "caretaker-unit-edit") {
      const [updated] = await db
        .update(tenants)
        .set({
          unitType: String(body.unitType || existing.unitType).trim(),
          waterType: String(body.waterType || existing.waterType).trim(),
          waterMeterNo: String(body.waterMeterNo ?? existing.waterMeterNo).trim(),
          powerType: String(body.powerType || existing.powerType).trim(),
          powerMeterNo: String(body.powerMeterNo ?? existing.powerMeterNo).trim(),
        })
        .where(and(eq(tenants.id, existing.id), eq(tenants.agencyId, agency.id)))
        .returning();
      return NextResponse.json({ ok: true, tenant: updated });
    }

    // 2. Log Vacate Notice (Admin OR Caretaker)
    if (action === "log-vacate-notice") {
      if (role === "landlord") {
        return jsonError("Use Landlord Notice Received action.", 403);
      }
      const vacateDate = String(body.vacateDate || getDefaultNextMonthFifth()).trim();
      const vacateChannel = String(body.vacateChannel || "Message (WhatsApp/SMS)").trim();
      const vacateLoggedBy = role === "caretaker" ? "Caretaker" : "Admin";
      const vacateNotes = String(body.vacateNotes || "").trim();
      const vacateStatus = role === "caretaker" ? "pending_approval" : "notice_logged";

      const [updated] = await db
        .update(tenants)
        .set({
          vacateStatus,
          vacateDate,
          vacateCutoff: "2:00 PM (14:00 EAT)",
          vacateChannel,
          vacateLoggedBy,
          vacateLoggedAt: new Date(),
          vacateNotes,
        })
        .where(and(eq(tenants.id, existing.id), eq(tenants.agencyId, agency.id)))
        .returning();

      await db.insert(notifications).values({
        agencyId: agency.id,
        type: "vacate",
        title: `Vacate Notice Logged — ${existing.plotName} ${existing.unitNumber}`,
        message: `${existing.fullName} vacate notice logged by ${vacateLoggedBy} via ${vacateChannel}. Due ${vacateDate} latest by 2:00 PM.`,
      });

      return NextResponse.json({ ok: true, tenant: updated });
    }

    // 3. Landlord Notice Received (Benedict Nyatangi one-tap acknowledgment)
    if (action === "landlord-notice-received") {
      const plotRows = await db
        .select()
        .from(plots)
        .where(and(eq(plots.id, existing.plotId), eq(plots.agencyId, agency.id)))
        .limit(1);
      const landlordName =
        plotRows[0]?.landlordName ||
        (agency.isPrimary ? "Benedict Nyatangi" : "Landlord");

      const hadNotice = existing.vacateStatus !== "none";
      const nextDate = existing.vacateDate || getDefaultNextMonthFifth();

      const [updated] = await db
        .update(tenants)
        .set({
          vacateStatus: hadNotice ? existing.vacateStatus : "notice_logged",
          vacateDate: nextDate,
          vacateCutoff: "2:00 PM (14:00 EAT)",
          vacateChannel: existing.vacateChannel || "Direct to Landlord",
          vacateLoggedBy: existing.vacateLoggedBy || "Landlord",
          vacateLoggedAt: existing.vacateLoggedAt || new Date(),
          vacateNotes:
            existing.vacateNotes ||
            String(body.vacateNotes || "Tenant notified Landlord directly. 30-day deposit refund rule applies."),
          landlordNoticeReceived: true,
          landlordNoticeReceivedAt: new Date(),
          landlordNoticeReceivedBy: landlordName,
        })
        .where(and(eq(tenants.id, existing.id), eq(tenants.agencyId, agency.id)))
        .returning();

      await db.insert(notifications).values({
        agencyId: agency.id,
        type: "vacate",
        title: `Landlord Notice Received — ${existing.plotName} ${existing.unitNumber}`,
        message: `${landlordName} confirmed vacate notice receipt for ${existing.fullName} (Due ${nextDate} before 2:00 PM).`,
      });

      return NextResponse.json({ ok: true, tenant: updated });
    }

    // 4. Admin Final Vacate Clearance (moves unit to Vacated + adds to Vacant Units)
    if (action === "approve-vacate-clearance") {
      if (role !== "admin") {
        return jsonError("Only Admin can complete final vacate clearance.", 403);
      }

      const [updated] = await db
        .update(tenants)
        .set({
          status: "vacated",
          vacateStatus: "approved_vacated",
        })
        .where(and(eq(tenants.id, existing.id), eq(tenants.agencyId, agency.id)))
        .returning();

      await db.insert(vacantUnits).values({
        agencyId: agency.id,
        plotId: existing.plotId,
        plotName: existing.plotName,
        unitNumber: existing.unitNumber,
        unitType: existing.unitType,
        monthlyRent: existing.rentAmount,
        waterType: existing.waterType,
        powerType: existing.powerType,
        caretakerRoomAvailable: existing.caretakerRoomAvailable,
        status: "Ready to Let",
        notes: `Vacated by ${existing.fullName} — final Admin clearance completed`,
      });

      return NextResponse.json({ ok: true, tenant: updated });
    }

    // 5. Full Admin Update
    if (role !== "admin") {
      return jsonError("Only Admin can modify full tenant billing and profile details.", 403);
    }

    const updates: Partial<typeof tenants.$inferInsert> = {};
    if (typeof body.fullName === "string" && body.fullName.trim()) updates.fullName = body.fullName.trim();
    if (typeof body.nationalId === "string") updates.nationalId = body.nationalId.trim();
    if (typeof body.phone === "string" && body.phone.trim()) updates.phone = body.phone.trim();
    if (typeof body.unitNumber === "string" && body.unitNumber.trim()) updates.unitNumber = body.unitNumber.trim();
    if (typeof body.unitType === "string") updates.unitType = body.unitType.trim();
    if (body.rentAmount !== undefined) updates.rentAmount = Math.max(0, Number(body.rentAmount || 0));
    if (body.depositAmount !== undefined) updates.depositAmount = Math.max(0, Number(body.depositAmount || 0));
    if (body.rentDueDay !== undefined) updates.rentDueDay = Math.max(1, Math.min(28, Number(body.rentDueDay || 5)));
    if (typeof body.moveInDate === "string") updates.moveInDate = body.moveInDate.trim();
    if (typeof body.status === "string") updates.status = body.status === "vacated" ? "vacated" : "active";
    if (typeof body.waterType === "string") updates.waterType = body.waterType.trim();
    if (typeof body.waterMeterNo === "string") updates.waterMeterNo = body.waterMeterNo.trim();
    if (body.waterBill !== undefined) updates.waterBill = Math.max(0, Number(body.waterBill || 0));
    if (typeof body.powerType === "string") updates.powerType = body.powerType.trim();
    if (typeof body.powerMeterNo === "string") updates.powerMeterNo = body.powerMeterNo.trim();
    if (body.electricityBill !== undefined) updates.electricityBill = Math.max(0, Number(body.electricityBill || 0));
    if (body.penaltyAmount !== undefined) updates.penaltyAmount = Math.max(0, Number(body.penaltyAmount || 0));
    if (typeof body.penaltyNotes === "string") updates.penaltyNotes = body.penaltyNotes.trim();
    if (typeof body.caretakerRoomAvailable === "boolean") updates.caretakerRoomAvailable = body.caretakerRoomAvailable;
    if (typeof body.caretakerRoomNotes === "string") updates.caretakerRoomNotes = body.caretakerRoomNotes.trim();

    if (body.plotId && String(body.plotId) !== existing.plotId) {
      const plotRows = await db
        .select()
        .from(plots)
        .where(and(eq(plots.id, String(body.plotId)), eq(plots.agencyId, agency.id)))
        .limit(1);
      if (!plotRows[0]) return jsonError("Target plot not found.", 404);
      updates.plotId = plotRows[0].id;
      updates.plotName = plotRows[0].name;
    }

    const [updated] = await db
      .update(tenants)
      .set(updates)
      .where(and(eq(tenants.id, existing.id), eq(tenants.agencyId, agency.id)))
      .returning();

    return NextResponse.json({ ok: true, tenant: updated });
  } catch (err: unknown) {
    const pgErr = err as { code?: string };
    if (pgErr?.code === "23505") {
      return jsonError("An active tenant already exists in this unit.", 409);
    }
    console.error("PATCH /api/tenants error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to update tenant.", 500);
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

    if (role !== "admin") {
      return jsonError("Caretakers and Landlords cannot delete tenants.", 403);
    }
    if (!id) return jsonError("Tenant id is required.", 400);

    const found = await db
      .select()
      .from(tenants)
      .where(and(eq(tenants.id, id), eq(tenants.agencyId, agency.id)))
      .limit(1);
    if (!found[0]) return jsonError("Tenant not found.", 404);

    if (
      found[0].vacateStatus === "notice_logged" ||
      found[0].vacateStatus === "pending_approval"
    ) {
      return jsonError(
        "Unit deletion is locked while a Vacate Notice is active. Complete Final Vacate Clearance first.",
        409
      );
    }

    await db
      .delete(tenants)
      .where(and(eq(tenants.id, id), eq(tenants.agencyId, agency.id)));

    return NextResponse.json({ ok: true, deletedId: id });
  } catch (err) {
    console.error("DELETE /api/tenants error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to delete tenant.", 500);
  }
}
