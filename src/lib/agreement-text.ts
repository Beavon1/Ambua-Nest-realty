/**
 * AMBUA NEST REALTY — RESIDENTIAL TENANCY AGREEMENT
 * Single source of truth for the agreement wording. Used by:
 *  - AgreementDocument.tsx (on-screen + print view)
 *  - agreement-pdf.tsx     (A4 PDF via @react-pdf/renderer)
 */

export type AgreementLike = {
  refNo: string;
  status: string;
  agreementDate: string;   // YYYY-MM-DD
  startDate: string;       // YYYY-MM-DD
  landlordName?: string | null;
  landlordIdNo?: string | null;
  landlordPhone?: string | null;
  tenantName: string;
  tenantIdNo?: string | null;
  tenantPhone?: string | null;
  houseNo: string;
  unitType: string;
  plotName: string;
  building?: string | null;
  town?: string | null;
  monthlyRent: number;
  deposit: number;
  waterType: string;
  powerType: string;
  payAccountName?: string | null;
  payBank?: string | null;
  payNumber?: string | null;
  payAccount?: string | null;
  caretakerName?: string | null;
  caretakerNotPresent?: boolean | null;
  agentName?: string | null;
  tenantSignedAt?: string | Date | null;
  caretakerSignedAt?: string | Date | null;
  landlordSignedAt?: string | Date | null;
  agentStampedAt?: string | Date | null;
};

export const AGREEMENT_TITLE = "RESIDENTIAL TENANCY AGREEMENT";
export const AGREEMENT_SUBTITLE = "REPUBLIC OF KENYA - STANDARD RESIDENTIAL LEASE FRAMEWORK";
export const AGENCY_NAME = "AMBUA NEST REALTY";
export const AGENCY_TAGLINE = "Where every nest becomes a home";
export const UNIT_TYPE_OPTIONS = ["Single Room", "One Bedroom", "Bed Sitter", "Shop"] as const;

export const ksh = (n: number | null | undefined) => `KSh ${Number(n || 0).toLocaleString("en-KE")}`;

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
export function longDate(iso?: string | null) {
  if (!iso) return "____________";
  const d = new Date(iso + (iso.length === 10 ? "T00:00:00" : ""));
  if (isNaN(d.getTime())) return iso;
  return `${ordinal(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
export function dateParts(iso?: string | null) {
  const d = iso ? new Date(iso + (iso.length === 10 ? "T00:00:00" : "")) : new Date();
  const ok = !isNaN(d.getTime());
  return { day: ok ? ordinal(d.getDate()) : "____", month: ok ? MONTHS[d.getMonth()] : "__________", yy: ok ? String(d.getFullYear()).slice(2) : "__" };
}
export function fmtDateTime(v?: string | Date | null) {
  if (!v) return "";
  const d = typeof v === "string" ? new Date(v) : v;
  if (isNaN(d.getTime())) return String(v);
  return d.toLocaleString("en-KE", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Human description of a billing type as configured on the unit. */
export function utilityWording(kind: "water" | "power", type: string) {
  const t = (type || "").toLowerCase();
  const label = kind === "water" ? "water" : "electricity";
  if (t === "prepaid") return kind === "water"
    ? "PREPAID — the Tenant purchases water tokens/units in advance for the unit's water meter; no monthly water arrears are permitted."
    : "PREPAID (token meter) — the Tenant purchases electricity tokens in advance for the unit's meter/sub-meter; the Landlord/Agent is not liable for disconnection due to exhausted tokens.";
  if (t === "postpaid") return kind === "water"
    ? "POSTPAID — water is billed monthly in arrears per the unit's meter reading or the Landlord's standing water charge and is payable together with rent on or before the 5th day of the month."
    : "POSTPAID (billed) — electricity consumed is billed monthly per the unit's meter/sub-meter reading and is payable together with rent on or before the 5th day of the month.";
  if (t === "metered") return `METERED — ${label} is read monthly from the unit's dedicated meter and billed at the prevailing utility rate.`;
  if (t === "fixed") return `FIXED — a fixed monthly ${label} charge agreed with the Landlord is payable together with rent.`;
  if (t === "included") return `INCLUDED — ${label} is included in the monthly rent; abuse or wastage may be charged separately.`;
  return `${type || "As configured"} — as agreed between the parties and configured on the unit.`;
}

export type Section = { heading: string; paragraphs: string[]; items?: string[]; note?: string };

/** Build all numbered sections with the agreement's values filled in. */
export function buildSections(a: AgreementLike): Section[] {
  const town = a.town || "Eldoret";
  const building = a.building || a.plotName;
  const payLine = [a.payBank, a.payNumber ? `Paybill / Till / Account No. ${a.payNumber}` : "", a.payAccount ? `Account: ${a.payAccount}` : "", a.payAccountName ? `Account Name: ${a.payAccountName}` : ""].filter(Boolean).join(" • ") || "the account designated in writing by the Landlord/Agent";
  return [
    {
      heading: "1. THE PROPERTY",
      paragraphs: [
        `The Landlord hereby lets and the Tenant hereby takes the residential premises described as House / Unit No. ${a.houseNo} (Unit Type: ${a.unitType}) situated at ${building}, ${town}, Republic of Kenya (hereinafter "the Premises"), together with the fixtures and fittings therein as recorded at move-in.`,
      ],
    },
    {
      heading: "2. DURATION OF LEASE",
      paragraphs: [
        `This tenancy commences on ${longDate(a.startDate)} and shall continue on a month-to-month basis thereafter.`,
        "Either party may terminate this tenancy by giving the other party one (1) calendar month's written notice, or by paying one (1) month's rent in lieu of such notice. Notice from the Tenant shall be served through the Agent (Ambua Nest Realty) and the Landlord; notice from the Landlord shall be served on the Tenant at the Premises.",
      ],
    },
    {
      heading: "3. RENT & PAYMENT TERMS",
      paragraphs: [
        `Monthly Rent: ${ksh(a.monthlyRent)} (Kenya Shillings), payable in advance on or before the 5th day of every calendar month, without deduction or set-off.`,
        `Payment shall be made via M-Pesa / Bank Account to: ${payLine}. The Tenant shall quote the House/Unit No. as the payment reference and retain the M-Pesa / bank confirmation. Only payments confirmed and receipted by Ambua Nest Realty shall be recognised.`,
        "Late Payment: Rent that remains unpaid after the 10th day of the month may attract a late payment penalty fee as communicated by the Agent, without prejudice to the Landlord's other remedies under Section 8.",
      ],
    },
    {
      heading: "4. SECURITY DEPOSIT",
      paragraphs: [
        `The Tenant shall pay a refundable Security Deposit of ${ksh(a.deposit)} upon signing this Agreement. The deposit shall not be treated as rent for any month.`,
        "The deposit shall be refundable within thirty (30) days after the Tenant vacates the Premises, subject to deductions for damages beyond fair wear and tear, cleaning, unreturned keys, and any outstanding financial obligations (including rent, utilities and penalties) due under this Agreement.",
      ],
    },
    {
      heading: "5. UTILITIES (WATER & ELECTRICITY)",
      paragraphs: [
        `Water billing for this unit: ${utilityWording("water", a.waterType)}`,
        `Electricity billing for this unit: ${utilityWording("power", a.powerType)}`,
        "Where a meter or sub-meter serves the Premises, the Tenant shall allow reasonable access for reading and shall not tamper with, bypass or damage any meter. Tampering constitutes a material breach and all reconnection and penalty costs shall be borne by the Tenant.",
        "The Tenant shall settle all utility charges attributable to the period of occupation up to and including the date of vacating, and shall surrender meter readings and any prepaid tokens/receipts on handover.",
      ],
    },
    {
      heading: "6. TENANT'S OBLIGATIONS",
      paragraphs: ["The Tenant covenants and agrees:"],
      items: [
        "To pay rent, utilities and all other charges punctually in the manner set out in Sections 3 and 5.",
        "To use the Premises strictly for residential purposes (or the shop use stated above where the Unit Type is Shop) and not for any illegal, immoral or noisy activity, nor to sub-let, assign or share possession without the Landlord's/Agent's written consent.",
        "To keep the interior of the Premises, fixtures, fittings, doors, windows, sanitary ware and electrical fittings clean and in good tenantable repair, and to make good at own cost any damage caused by the Tenant, family or visitors.",
        "Not to make structural alterations, additions, painting or installations (including satellite dishes, grills or partitions) without prior written consent of the Landlord/Agent.",
        "To dispose of refuse responsibly, keep common areas and drainage clear, and not to keep livestock or dangerous pets.",
        "To permit the Landlord/Agent/Caretaker, on reasonable notice (or without notice in an emergency), to enter and inspect the Premises, carry out repairs, or show the Premises to prospective tenants during the notice period.",
        "To be responsible for the conduct of all occupants and visitors and to maintain peace and good neighbourliness, observing any estate/plot rules communicated by the Caretaker.",
        "Not to store flammable, hazardous or illegal materials and to take reasonable care against fire, flooding and burglary; the Landlord is not liable for loss of the Tenant's personal property.",
        "On termination, to yield up the Premises in the same condition as at commencement (fair wear and tear excepted), return all keys, clear all utility and rent arrears, and sign the move-out inspection report.",
      ],
    },
    {
      heading: "7. LANDLORD'S OBLIGATIONS",
      paragraphs: ["The Landlord covenants and agrees:"],
      items: [
        "To give the Tenant quiet and peaceful enjoyment of the Premises for the duration of the tenancy, provided the Tenant performs the obligations herein.",
        "To keep the structure, roof, main walls, main drains, external pipes and common areas in good repair and to attend to structural repairs within a reasonable time after notice.",
        "To refund the Security Deposit in accordance with Section 4 and to issue proper receipts (through Ambua Nest Realty) for all monies received.",
      ],
    },
    {
      heading: "8. BREACH, DEFAULT & LOCKOUT PENALTY",
      paragraphs: [
        "Lockout / Unlock Penalty: Where the Tenant is lawfully locked out of the Premises for non-payment of rent or other breach, an unlock penalty of KSh 1,000 (One Thousand Kenya Shillings) shall be payable in addition to all arrears before access is restored.",
        "Default & Eviction: If rent or any other sum remains unpaid for fourteen (14) days after it falls due, or the Tenant commits any other material breach of this Agreement and fails to remedy it within fourteen (14) days of written notice, the Landlord/Agent may terminate this tenancy and recover possession of the Premises in accordance with the laws of Kenya, and the Tenant shall remain liable for all arrears, damages and costs of recovery.",
        "Surrender of Premises: Upon termination for any reason the Tenant shall peacefully surrender the Premises with vacant possession, remove all personal belongings, and hand over all keys to the Caretaker or Agent. Any property left behind after seven (7) days may be removed and disposed of to recover amounts owed.",
        "Governing Law: This Agreement shall be governed by the laws of the Republic of Kenya. Any dispute shall first be referred to Ambua Nest Realty for amicable resolution before any other remedy is pursued.",
      ],
    },
  ];
}

export const SIGNING_ORDER = ["tenant", "landlord", "agent"] as const;

/**
 * Workflow (one-tap approvals, sequence enforced server-side):
 *   Awaiting Tenant
 *   → Signed by Tenant — Awaiting Agent Stamp & Caretaker Witness
 *   → Stamped by Agent — Awaiting Landlord Approval
 *   → Fully Approved & Executed
 */
export const STATUS_AWAITING_TENANT = "Awaiting Tenant";
export const STATUS_TENANT_SIGNED = "Signed by Tenant — Awaiting Agent Stamp & Caretaker Witness";
export const STATUS_AGENT_STAMPED = "Stamped by Agent — Awaiting Landlord Approval";
export const STATUS_FULLY_APPROVED = "Fully Approved & Executed";
export const STATUS_VOIDED = "Voided";

/** Tenant executed = a drawn signature, a recorded National ID, or an uploaded pen-signed scan. */
export const tenantHasExecuted = (a: any) => !!(a.tenantSignature || a.tenantSignedAt || a.tenantIdVerified || a.offlineScanData);
/** Landlord approved = one-tap approval or a legacy drawn signature. */
export const landlordHasApproved = (a: any) => !!(a.landlordApprovedAt || a.landlordSignedAt || a.landlordSignature);
export const caretakerHasConfirmed = (a: any) => !!(a.caretakerApprovedAt || a.caretakerSignedAt || a.caretakerNotPresent);
export const agentHasStamped = (a: any) => !!(a.agentStampedAt);

export function deriveStatus(a: { tenantSignature?: string | null; tenantSignedAt?: any; tenantIdVerified?: boolean | null; offlineScanData?: string | null; landlordApprovedAt?: any; landlordSignedAt?: any; landlordSignature?: string | null; agentStampedAt?: any; status?: string }) {
  if (a.status === STATUS_VOIDED) return STATUS_VOIDED;
  if (a.agentStampedAt && landlordHasApproved(a)) return STATUS_FULLY_APPROVED;
  if (a.agentStampedAt) return STATUS_AGENT_STAMPED;
  if (tenantHasExecuted(a)) return STATUS_TENANT_SIGNED;
  return STATUS_AWAITING_TENANT;
}

/** Short status for tables/pills. */
export function statusShort(status: string) {
  if (status === STATUS_FULLY_APPROVED) return "Fully Approved";
  if (status === STATUS_AGENT_STAMPED) return "Awaiting Landlord";
  if (status === STATUS_TENANT_SIGNED) return "Awaiting Stamp";
  if (status === STATUS_AWAITING_TENANT) return "Awaiting Tenant";
  return status;
}
