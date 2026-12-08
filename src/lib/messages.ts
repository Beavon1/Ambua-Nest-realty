import type { AgencyRecord, PlotRecord, TenantRecord } from "./types";

export function normalizeKenyanPhone254(phone: string): string {
  const digits = (phone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("254") && digits.length >= 12) return digits.slice(0, 12);
  if (digits.startsWith("0") && digits.length >= 10) return "254" + digits.slice(1, 10);
  if ((digits.startsWith("7") || digits.startsWith("1")) && digits.length >= 9) {
    return "254" + digits.slice(0, 9);
  }
  return digits;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const p = normalizeKenyanPhone254(phone);
  const encoded = encodeURIComponent(message);
  if (!p) return `https://wa.me/?text=${encoded}`;
  return `https://wa.me/${p}?text=${encoded}`;
}

export function buildSmsUrl(phone: string, message: string): string {
  const digits = (phone || "").replace(/\s+/g, "");
  return `sms:${digits}?body=${encodeURIComponent(message)}`;
}

export function buildTelUrl(phone: string): string {
  const digits = (phone || "").replace(/\s+/g, "");
  return `tel:${digits}`;
}

export function formatKsh(amount: number): string {
  return `KSh ${Number(amount || 0).toLocaleString("en-KE")}`;
}

export function buildFullPaymentMessage(opts: {
  agency: Pick<AgencyRecord, "name" | "location" | "managerName" | "phone">;
  tenant: Pick<TenantRecord, "fullName" | "plotName" | "unitNumber" | "unitType" | "rentAmount">;
  forMonth: string;
  totalPaid: number;
  receiptCode: string;
  txnCode: string;
}): string {
  const { agency, tenant, forMonth, totalPaid, receiptCode, txnCode } = opts;
  return [
    `Hello ${tenant.fullName},`,
    `${agency.name} confirms FULL rent payment received for ${tenant.plotName} — House ${tenant.unitNumber} (${tenant.unitType}) for ${forMonth}.`,
    `Amount Paid: ${formatKsh(totalPaid)}`,
    `Transaction Code: ${txnCode}`,
    `Official Receipt: ${receiptCode}`,
    `Balance Due: KSh 0 (Cleared)`,
    `Thank you for paying on time — ${agency.name} (${agency.location}) • ${agency.phone}.`,
  ].join("\n");
}

export function buildRentReminderMessage(opts: {
  agency: Pick<AgencyRecord, "name" | "location" | "phone" | "paybillBusinessNo" | "paybillAccountNo" | "paybillAccountName" | "payoutPaybill" | "payoutAccount" | "payoutAccountName">;
  plot?: Partial<PlotRecord>;
  tenant: Pick<
    TenantRecord,
    | "fullName"
    | "plotName"
    | "unitNumber"
    | "unitType"
    | "rentAmount"
    | "waterType"
    | "waterBill"
    | "powerType"
    | "electricityBill"
    | "penaltyAmount"
    | "rentDueDay"
  >;
  forMonth: string;
  balanceDue: number;
}): string {
  const { agency, plot, tenant, forMonth, balanceDue } = opts;
  const bizNo = plot?.paybillBusinessNo || agency.paybillBusinessNo || "100400";
  const accNo = plot?.paybillAccountNo || agency.paybillAccountNo || "BENOM";
  const accName = plot?.paybillAccountName || agency.paybillAccountName || "BENOM ENTERPRISES";
  const penaltyPaybill = plot?.payoutPaybill || agency.payoutPaybill || "247247";
  const penaltyAcc = plot?.payoutAccount || agency.payoutAccount || "407352";

  return [
    `Hello ${tenant.fullName},`,
    `Rent Reminder from ${agency.name} (${agency.location}) for ${tenant.plotName} — House ${tenant.unitNumber} (${tenant.unitType}).`,
    `Billing Month: ${forMonth} (Due by day ${tenant.rentDueDay || 5})`,
    `Utilities: Water (${tenant.waterType}) • Power (${tenant.powerType})`,
    `Outstanding Balance: ${formatKsh(balanceDue)}`,
    `Pay Rent via Paybill ${bizNo} | Account: ${accNo} (${accName}).`,
    `Note: Late payment penalties after the 10th are payable to the agency penalty paybill (${penaltyPaybill} Acc: ${penaltyAcc}) and tenancy agreements are subject to annual review.`,
    `Please forward your M-Pesa confirmation message once paid. Thank you — ${agency.phone}.`,
  ].join("\n");
}

export function buildVacateAckMessage(opts: {
  agency: Pick<AgencyRecord, "name" | "location">;
  tenant: Pick<TenantRecord, "fullName" | "plotName" | "unitNumber" | "depositAmount">;
  vacateDateFormatted: string;
}): string {
  const { agency, tenant, vacateDateFormatted } = opts;
  return `Hello ${tenant.fullName}, ${agency.name} confirms receipt of your vacating notice for ${tenant.plotName} - House ${tenant.unitNumber}. Please ensure you vacate and hand over the keys latest by ${vacateDateFormatted} before 2:00 PM. Upon inspection and clearance of any damages or pending utility/rent balances, your refundable security deposit of ${formatKsh(tenant.depositAmount)} will be processed within 30 days after vacating. Thank you — ${agency.name} (${agency.location}).`;
}

export function formatReadableDate(isoDate: string): string {
  if (!isoDate) return "5th of next month";
  const dt = new Date(isoDate + (isoDate.includes("T") ? "" : "T00:00:00"));
  if (Number.isNaN(dt.getTime())) return isoDate;
  const day = dt.getDate();
  const suffix =
    day % 10 === 1 && day !== 11
      ? "st"
      : day % 10 === 2 && day !== 12
      ? "nd"
      : day % 10 === 3 && day !== 13
      ? "rd"
      : "th";
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  return `${day}${suffix} ${months[dt.getMonth()]} ${dt.getFullYear()}`;
}

export function getDefaultNextMonthFifth(): string {
  const now = new Date();
  const year = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
  const month = now.getMonth() === 11 ? 0 : now.getMonth() + 1;
  return `${year}-${String(month + 1).padStart(2, "0")}-05`;
}
