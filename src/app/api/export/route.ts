import { db } from "@/db";
import { tenants, payments } from "@/db/schema";
import { NextRequest, NextResponse } from "next/server";
import { withApi, jsonError } from "@/lib/api-utils";
import { agencyIdOf } from "@/lib/tenant";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

/** Official-stamp trailer appended to every export so the stamp travels with the file. */
function stampTrailer(kind: string, refCode: string) {
  const when = new Date().toISOString().slice(0, 16).replace("T", " ");
  return [
    "",
    `"AMBUA NEST REALTY — Where every nest becomes a home — ${kind}"`,
    `"OFFICIAL AGENCY STAMP — Ref ${refCode} — Generated ${when} • Eldoret, Kenya"`,
    `"This report is certified by Ambua Nest Realty. Verify the reference with the agency."`,
  ].join("\n");
}
function toCSV(headers: string[], rows: any[][]) {
  const esc = (v: any) => {
    const s = String(v ?? "");
    if (s.includes(",") || s.includes('"') || s.includes("\n")) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  return [headers.join(","), ...rows.map(r => r.map(esc).join(","))].join("\n");
}

export const GET = withApi(async (req: NextRequest) => {
  const agencyId = await agencyIdOf(req);
  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type") || "payments";
  const date = new Date().toISOString().slice(0, 10);

  if (type === "payments") {
    const rows = await db.select().from(payments).where(eq(payments.agencyId, agencyId)).orderBy(payments.paymentDate);
    const csv = toCSV(
      ["Receipt Code", "Payment Date", "For Month", "Plot", "House No", "Tenant Name", "Phone", "Amount (KSh)", "Channel", "Transaction Code", "Notes"],
      rows.map(r => [r.receiptCode, r.paymentDate, r.forMonth, r.plotName, r.houseNo, r.tenantName, r.phone, r.amount, r.channel, r.txnCode, r.notes])
    ) + stampTrailer("PAYMENTS LEDGER", `ANR-LGR-${date.replace(/-/g, "")}`);
    return new NextResponse(csv, {
      headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="ambua-nest-payments-${date}.csv"` },
    });
  }

  if (type === "tenants") {
    const rows = await db.select().from(tenants).where(eq(tenants.agencyId, agencyId)).orderBy(tenants.plotName, tenants.houseNo);
    const csv = toCSV(
      ["Plot", "House No", "Unit Type", "Tenant Name", "Phone", "Monthly Rent (KSh)", "Rent Due Day", "Electricity Bill (KSh)", "Water Bill (KSh)", "Penalty (KSh)", "Total Monthly Due (KSh)", "Security Deposit (KSh)", "Move-In Date", "Status", "Caretaker Room", "Caretaker Name", "Caretaker Phone", "Water Type", "Water Meter No", "Power Type", "Power Meter No"],
      rows.map(r => [r.plotName, r.houseNo, r.unitType || "Bed Sitter", r.fullName, r.phone, r.monthlyRent, r.rentDueDay, r.electricityBill, r.waterBill, r.penaltyAmount, (r.monthlyRent || 0) + (r.electricityBill || 0) + (r.waterBill || 0), r.securityDeposit, r.moveInDate, r.status, r.caretakerRoom ? "Yes" : "No", r.caretakerName || "", r.caretakerPhone || "", r.waterType || "Postpaid", r.waterMeterNo || "", r.powerType || "Prepaid", r.powerMeterNo || ""])
    ) + stampTrailer("TENANT REGISTER", `ANR-TEN-${date.replace(/-/g, "")}`);
    return new NextResponse(csv, {
      headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="ambua-nest-tenants-${date}.csv"` },
    });
  }

  if (type === "codes") {
    const rows = await db.select().from(payments).where(eq(payments.agencyId, agencyId)).orderBy(payments.paymentDate);
    const withCodes = rows.filter(r => r.txnCode && r.txnCode.trim() !== "");
    const csv = toCSV(
      ["Transaction Code", "Sender / Tenant Name", "Phone Number", "House No", "Unit / Plot Name", "Amount (KSh)", "Payment Date", "For Month", "Channel", "Receipt Code"],
      withCodes.map(r => [r.txnCode, r.tenantName, r.phone, r.houseNo, r.plotName, r.amount, r.paymentDate, r.forMonth, r.channel, r.receiptCode])
    ) + stampTrailer("TRANSACTION CODES REGISTER", `ANR-COD-${date.replace(/-/g, "")}`);
    return new NextResponse(csv, {
      headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="ambua-nest-transaction-codes-${date}.csv"` },
    });
  }

  if (type === "summary") {
    const [t, p] = await Promise.all([db.select().from(tenants).where(eq(tenants.agencyId, agencyId)), db.select().from(payments).where(eq(payments.agencyId, agencyId))]);
    const byPlot: Record<string, { expected: number; collected: number; units: number }> = {};
    t.filter(x => x.status === "Active").forEach(x => {
      if (!byPlot[x.plotName]) byPlot[x.plotName] = { expected: 0, collected: 0, units: 0 };
      byPlot[x.plotName].expected += (x.monthlyRent || 0) + (x.electricityBill || 0) + (x.waterBill || 0);
      byPlot[x.plotName].units += 1;
    });
    p.forEach(x => {
      if (!byPlot[x.plotName]) byPlot[x.plotName] = { expected: 0, collected: 0, units: 0 };
      byPlot[x.plotName].collected += x.amount;
    });
    const csv = toCSV(
      ["Plot", "Active Units", "Expected Monthly Rent", "Total Collected All Time", "Balance (Expected - Collected)"],
      Object.entries(byPlot).map(([plot, v]) => [plot, v.units, v.expected, v.collected, Math.max(0, v.expected - v.collected)])
    ) + stampTrailer("PLOT SUMMARY", `ANR-PLT-${date.replace(/-/g, "")}`);
    return new NextResponse(csv, {
      headers: { "Content-Type": "text/csv", "Content-Disposition": `attachment; filename="ambua-nest-plot-summary-${date}.csv"` },
    });
  }

  return jsonError("type must be payments|tenants|codes|summary", 400);
});
