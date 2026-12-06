import { db } from "@/db";
import { plots, tenants, payments, settings, vacantUnits, notifications } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { withApi, jsonError, readJsonBody, denyRoles } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const [p, t, pay, s, v] = await Promise.all([
    db.select().from(plots),
    db.select().from(tenants),
    db.select().from(payments),
    db.select().from(settings),
    db.select().from(vacantUnits),
  ]);
  const data = {
    exportedAt: new Date().toISOString(),
    version: "ambua-nest-v3",
    plots: p,
    tenants: t,
    payments: pay,
    vacantUnits: v,
    settings: s[0] || null,
  };
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="ambua-nest-rent-backup-${new Date().toISOString().slice(0,10)}.json"`,
    },
  });
});

export const POST = withApi(async (req: NextRequest) => {
  denyRoles(req, ["caretaker", "landlord", "tenant"], "restoring backups");
  const body = await readJsonBody(req);
  // body can be { plots, tenants, payments, settings } or { data: {...} }
  const data = body.data || body;
  if (!data || (!data.tenants && !data.payments)) {
    return jsonError("Invalid backup file — expected tenants/payments arrays", 400);
  }

  // Clear existing (order matters)
  await db.delete(notifications);
  await db.delete(payments);
  await db.delete(tenants);
  await db.delete(vacantUnits);
  await db.delete(plots);

  // Restore plots
  if (data.plots?.length) {
    for (const p of data.plots) {
      await db.insert(plots).values({ id: p.id, name: p.name, location: p.location || "Eldoret", landlordBank: p.landlordBank || "Equity Bank", landlordPaybill: p.landlordPaybill || "247247", landlordAccount: p.landlordAccount || "407352", landlordName: p.landlordName || "Benedict Nyatangi", managementFeePercent: p.managementFeePercent ?? 10, caretakerPin: p.caretakerPin || "1234", caretakerRoom: !!p.caretakerRoom, caretakerName: p.caretakerName || "", caretakerPhone: p.caretakerPhone || "", caretakerRoomNotes: p.caretakerRoomNotes || "" }).onConflictDoNothing();
    }
  }
  // Restore tenants
  if (data.tenants?.length) {
    for (const t of data.tenants) {
      await db.insert(tenants).values({
        id: t.id,
        plotId: t.plotId || null,
        plotName: t.plotName,
        houseNo: t.houseNo,
        fullName: t.fullName,
        phone: t.phone || "",
        monthlyRent: t.monthlyRent || 0,
        securityDeposit: t.securityDeposit || 0,
        moveInDate: t.moveInDate || "",
        status: t.status || "Active",
        rentDueDay: t.rentDueDay || 5,
        electricityBill: t.electricityBill || 0,
        waterBill: t.waterBill || 0,
        penaltyAmount: t.penaltyAmount || 0,
        noticeDate: t.noticeDate || "",
        expectedMoveOut: t.expectedMoveOut || "",
        noticeNotes: t.noticeNotes || "",
        unitType: ["One Bedroom", "Bed Sitter", "Single Room", "Shop"].includes(t.unitType) ? t.unitType : "Bed Sitter",
        caretakerRoom: !!t.caretakerRoom,
        caretakerRoomNotes: t.caretakerRoomNotes || "",
        caretakerName: t.caretakerName || "",
        caretakerPhone: t.caretakerPhone || "",
        waterType: t.waterType === "Prepaid" ? "Prepaid" : "Postpaid",
        waterMeterNo: t.waterMeterNo || "",
        powerType: t.powerType === "Postpaid" ? "Postpaid" : "Prepaid",
        powerMeterNo: t.powerMeterNo || "",
        onboardedBy: t.onboardedBy || "admin",
        vacateRequestStatus: t.vacateRequestStatus || "",
        vacateRequestDate: t.vacateRequestDate || "",
        vacateRequestNotes: t.vacateRequestNotes || "",
        vacateRequestedBy: t.vacateRequestedBy || "",
        vacateReviewNote: t.vacateReviewNote || "",
      }).onConflictDoNothing();
    }
  }
  // Restore payments
  if (data.payments?.length) {
    for (const pay of data.payments) {
      await db.insert(payments).values({
        id: pay.id,
        tenantId: pay.tenantId || null,
        plotName: pay.plotName || "",
        houseNo: pay.houseNo || "",
        tenantName: pay.tenantName || "",
        phone: pay.phone || "",
        amount: pay.amount || 0,
        forMonth: pay.forMonth,
        channel: pay.channel || "M-Pesa Paybill",
        txnCode: pay.txnCode || "",
        receiptCode: pay.receiptCode,
        paymentDate: pay.paymentDate,
        notes: pay.notes || "",
        status: pay.status || "Approved",
        approvedAt: pay.approvedAt ? new Date(pay.approvedAt) : null,
        reviewNote: pay.reviewNote || "",
        payerPhone: pay.payerPhone || "",
        paidTime: pay.paidTime || "",
        mpesaMessage: pay.mpesaMessage || "",
        submittedBy: pay.submittedBy || "admin",
      }).onConflictDoNothing();
    }
  }
  // Restore vacant units
  if (data.vacantUnits?.length) {
    for (const vu of data.vacantUnits) {
      await db.insert(vacantUnits).values({ id: vu.id, plotName: vu.plotName, houseNo: vu.houseNo, unitType: ["One Bedroom", "Bed Sitter", "Single Room", "Shop"].includes(vu.unitType) ? vu.unitType : "Bed Sitter", monthlyRent: vu.monthlyRent || 0, status: vu.status || "Ready to Let", notes: vu.notes || "", caretakerRoom: !!vu.caretakerRoom, caretakerRoomNotes: vu.caretakerRoomNotes || "", waterType: vu.waterType === "Prepaid" ? "Prepaid" : "Postpaid", waterMeterNo: vu.waterMeterNo || "", powerType: vu.powerType === "Postpaid" ? "Postpaid" : "Prepaid", powerMeterNo: vu.powerMeterNo || "" }).onConflictDoNothing();
    }
  }
  if (data.settings) {
    const existing = await db.select().from(settings).where(eq(settings.id, 1));
    if (existing.length) {
      await db.update(settings).set({
        agencyName: data.settings.agencyName,
        managerName: data.settings.managerName,
        phone: data.settings.phone,
        location: data.settings.location,
        messageTemplate: data.settings.messageTemplate || "",
        reminderTemplate: data.settings.reminderTemplate || "",
        paybillBank: data.settings.paybillBank || "HFCB",
        paybillNumber: data.settings.paybillNumber || "100400",
        paybillAccount: data.settings.paybillAccount || "Benom",
        paybillName: data.settings.paybillName || "Benom Enterprises",
        landlordBank: data.settings.landlordBank || "Equity Bank",
        landlordPaybill: data.settings.landlordPaybill || "247247",
        landlordAccount: data.settings.landlordAccount || "407352",
        landlordName: data.settings.landlordName || "Benedict Nyatangi",
        managementFeePercent: data.settings.managementFeePercent ?? 10,
        caretakerPin: data.settings.caretakerPin || "1234",
        adminPin: data.settings.adminPin || "1234",
        landlordPin: data.settings.landlordPin || "1234",
        logoData: data.settings.logoData || "",
        stampData: data.settings.stampData || "",
      }).where(eq(settings.id, 1));
    } else {
      await db.insert(settings).values({ id: 1, agencyName: data.settings.agencyName, managerName: data.settings.managerName, phone: data.settings.phone, location: data.settings.location, messageTemplate: data.settings.messageTemplate || "", reminderTemplate: data.settings.reminderTemplate || "", paybillBank: data.settings.paybillBank || "HFCB", paybillNumber: data.settings.paybillNumber || "100400", paybillAccount: data.settings.paybillAccount || "Benom", paybillName: data.settings.paybillName || "Benom Enterprises", landlordBank: data.settings.landlordBank || "Equity Bank", landlordPaybill: data.settings.landlordPaybill || "247247", landlordAccount: data.settings.landlordAccount || "407352", landlordName: data.settings.landlordName || "Benedict Nyatangi", managementFeePercent: data.settings.managementFeePercent ?? 10, caretakerPin: data.settings.caretakerPin || "1234", adminPin: data.settings.adminPin || "1234", landlordPin: data.settings.landlordPin || "1234", logoData: data.settings.logoData || "", stampData: data.settings.stampData || "" });
    }
  }
  return NextResponse.json({ ok: true, restored: { plots: data.plots?.length || 0, tenants: data.tenants?.length || 0, payments: data.payments?.length || 0, vacantUnits: data.vacantUnits?.length || 0 } });
});

export const DELETE = withApi(async (req: NextRequest) => {
  denyRoles(req, ["caretaker", "landlord", "tenant"], "resetting data");
  await db.delete(notifications);
  await db.delete(payments);
  await db.delete(tenants);
  await db.delete(vacantUnits);
  await db.delete(plots);
  return NextResponse.json({ ok: true });
});
