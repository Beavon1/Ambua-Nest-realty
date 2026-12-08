import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  agreements,
  agreementPhotos,
  notifications,
  payments,
  plots,
  tenants,
  vacantUnits,
} from "@/db/schema";
import { resolveAuthenticatedAgency, serializeAgencyPublic } from "@/lib/tenant";
import { assertWritableAgency, jsonError } from "@/lib/api-utils";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    if (!agency) return jsonError("Unauthorized", 401);

    const [
      agencyPlots,
      agencyVacant,
      agencyTenants,
      agencyPayments,
      agencyAgreements,
    ] = await Promise.all([
      db.select().from(plots).where(eq(plots.agencyId, agency.id)),
      db.select().from(vacantUnits).where(eq(vacantUnits.agencyId, agency.id)),
      db.select().from(tenants).where(eq(tenants.agencyId, agency.id)),
      db.select().from(payments).where(eq(payments.agencyId, agency.id)),
      db.select().from(agreements).where(eq(agreements.agencyId, agency.id)),
    ]);

    return NextResponse.json({
      ok: true,
      exportedAt: new Date().toISOString(),
      agency: serializeAgencyPublic(agency),
      plots: agencyPlots,
      vacantUnits: agencyVacant,
      tenants: agencyTenants,
      payments: agencyPayments,
      agreements: agencyAgreements,
    });
  } catch (err) {
    console.error("GET /api/backup error:", err);
    return jsonError(err instanceof Error ? err.message : "Backup export failed.", 500);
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

    if (body.action === "reset") {
      await Promise.all([
        db.delete(agreementPhotos).where(eq(agreementPhotos.agencyId, agency.id)),
        db.delete(agreements).where(eq(agreements.agencyId, agency.id)),
        db.delete(payments).where(eq(payments.agencyId, agency.id)),
        db.delete(tenants).where(eq(tenants.agencyId, agency.id)),
        db.delete(vacantUnits).where(eq(vacantUnits.agencyId, agency.id)),
        db.delete(plots).where(eq(plots.agencyId, agency.id)),
        db.delete(notifications).where(eq(notifications.agencyId, agency.id)),
      ]);
      return NextResponse.json({ ok: true, reset: true });
    }

    if (body.action === "restore" && Array.isArray(body.plots)) {
      const plotIdMap = new Map<string, string>();
      for (const p of body.plots) {
        if (!p?.name) continue;
        const [inserted] = await db
          .insert(plots)
          .values({
            agencyId: agency.id,
            slug: `${String(p.slug || "plot")}-${Date.now().toString(36)}`,
            name: String(p.name),
            location: String(p.location || agency.location),
            totalUnits: Number(p.totalUnits || 0),
            landlordName: String(p.landlordName || "Landlord"),
            landlordIdNo: String(p.landlordIdNo || ""),
            landlordPhone: String(p.landlordPhone || ""),
            caretakerName: String(p.caretakerName || "Caretaker"),
            caretakerPhone: String(p.caretakerPhone || ""),
            caretakerPin: String(p.caretakerPin || "1234"),
            caretakerRoomAvailable: Boolean(p.caretakerRoomAvailable),
            caretakerRoomNotes: String(p.caretakerRoomNotes || ""),
            paybillBusinessNo: String(p.paybillBusinessNo || agency.paybillBusinessNo),
            paybillAccountNo: String(p.paybillAccountNo || agency.paybillAccountNo),
            paybillAccountName: String(p.paybillAccountName || agency.paybillAccountName),
            commissionPct: Number(p.commissionPct ?? agency.commissionPct),
            payoutBank: String(p.payoutBank || agency.payoutBank),
            payoutPaybill: String(p.payoutPaybill || agency.payoutPaybill),
            payoutAccount: String(p.payoutAccount || agency.payoutAccount),
            payoutAccountName: String(p.payoutAccountName || agency.payoutAccountName),
          })
          .returning();
        if (p.id) plotIdMap.set(String(p.id), inserted.id);
      }

      const tenantIdMap = new Map<string, string>();
      if (Array.isArray(body.tenants)) {
        for (const t of body.tenants) {
          const mappedPlotId = plotIdMap.get(String(t.plotId));
          if (!mappedPlotId || !t.fullName || !t.unitNumber) continue;
          try {
            const [insertedT] = await db
              .insert(tenants)
              .values({
                agencyId: agency.id,
                plotId: mappedPlotId,
                plotName: String(t.plotName || ""),
                unitNumber: String(t.unitNumber),
                unitType: String(t.unitType || "Bed Sitter"),
                fullName: String(t.fullName),
                nationalId: String(t.nationalId || ""),
                phone: String(t.phone || ""),
                rentAmount: Number(t.rentAmount || 0),
                depositAmount: Number(t.depositAmount || 0),
                rentDueDay: Number(t.rentDueDay || 5),
                moveInDate: String(t.moveInDate || ""),
                status: t.status === "vacated" ? "vacated" : "active",
                waterType: String(t.waterType || "Postpaid"),
                powerType: String(t.powerType || "Prepaid"),
                waterBill: Number(t.waterBill || 0),
                electricityBill: Number(t.electricityBill || 0),
                penaltyAmount: Number(t.penaltyAmount || 0),
                penaltyNotes: String(t.penaltyNotes || ""),
                caretakerRoomAvailable: Boolean(t.caretakerRoomAvailable),
              })
              .returning();
            if (t.id) tenantIdMap.set(String(t.id), insertedT.id);
          } catch {
            // Skip duplicate active units during restore
          }
        }
      }

      if (Array.isArray(body.payments)) {
        for (const pay of body.payments) {
          if (!pay?.txnCode || !pay?.amount) continue;
          await db.insert(payments).values({
            agencyId: agency.id,
            tenantId: pay.tenantId ? tenantIdMap.get(String(pay.tenantId)) || null : null,
            plotId: pay.plotId ? plotIdMap.get(String(pay.plotId)) || null : null,
            plotName: String(pay.plotName || ""),
            houseNo: String(pay.houseNo || ""),
            tenantName: String(pay.tenantName || ""),
            phone: String(pay.phone || ""),
            amount: Number(pay.amount || 0),
            forMonth: String(pay.forMonth || new Date().toISOString().slice(0, 7)),
            channel: String(pay.channel || "M-Pesa Paybill"),
            txnCode: String(pay.txnCode),
            receiptCode: String(pay.receiptCode || `ANR-${Date.now()}`),
            paidAt: String(pay.paidAt || new Date().toISOString().slice(0, 10)),
            notes: String(pay.notes || ""),
            status: String(pay.status || "Approved"),
          });
        }
      }

      return NextResponse.json({ ok: true, restored: true });
    }

    return jsonError("Unsupported backup payload.", 400);
  } catch (err) {
    console.error("POST /api/backup error:", err);
    return jsonError(err instanceof Error ? err.message : "Restore failed.", 500);
  }
}
