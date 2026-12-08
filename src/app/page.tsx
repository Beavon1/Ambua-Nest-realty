"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { apiFetch, apiGet, apiPost, apiPut, apiDelete, setApiRole } from "@/lib/safe-fetch";
import AgreementPanel from "@/components/AgreementPanel";
import OfficialStamp, { StampChip } from "@/components/OfficialStamp";

/* ---------- Types ---------- */
type Plot = { id: string; name: string; location?: string; landlordBank?: string; landlordPaybill?: string; landlordAccount?: string; landlordName?: string; landlordIdNo?: string; landlordPhone?: string; managementFeePercent?: number; caretakerPin?: string; caretakerRoom?: boolean; caretakerName?: string; caretakerPhone?: string; caretakerRoomNotes?: string };
type Tenant = {
  id: string;
  plotId: string | null;
  plotName: string;
  houseNo: string;
  fullName: string;
  phone: string;
  nationalId?: string;
  monthlyRent: number;
  securityDeposit: number;
  moveInDate: string;
  status: string;
  noticeDate?: string;
  expectedMoveOut?: string;
  noticeNotes?: string;
  rentDueDay?: number;
  electricityBill?: number;
  waterBill?: number;
  penaltyAmount?: number;
  // Unit category, caretaker room & utilities (optional → safe defaults via helpers below)
  unitType?: string;
  caretakerRoom?: boolean;
  caretakerRoomNotes?: string;
  caretakerName?: string;
  caretakerPhone?: string;
  waterType?: string;
  waterMeterNo?: string;
  powerType?: string;
  powerMeterNo?: string;
  onboardedBy?: string;
  vacateNoticeDate?: string;
  vacateNoticeVia?: string;
  vacateDueDate?: string;
  vacateCutoffTime?: string;
  vacateNoticeNotes?: string;
  vacateNoticeLoggedBy?: string;
  vacateNoticeLoggedAt?: string;
  vacateNoticeRef?: string;
  vacateAckMessage?: string;
  vacateAckSentAt?: string | null;
  landlordNoticeAckAt?: string | null;
  landlordNoticeAckBy?: string;
  vacateRequestStatus?: string; // "" | Pending Approval | Approved | Rejected
  vacateRequestDate?: string;
  vacateRequestNotes?: string;
  vacateRequestedBy?: string;
  vacateRequestedAt?: string | null;
  vacateReviewNote?: string;
};
type VacantUnit = {
  id: string;
  plotName: string;
  houseNo: string;
  unitType: string;
  monthlyRent: number;
  status: string;
  notes: string;
  caretakerRoom?: boolean;
  caretakerRoomNotes?: string;
  waterType?: string;
  waterMeterNo?: string;
  powerType?: string;
  powerMeterNo?: string;
};
type Payment = {
  id: string;
  tenantId: string | null;
  plotName: string;
  houseNo: string;
  tenantName: string;
  phone: string;
  amount: number;
  forMonth: string;
  channel: string;
  txnCode: string;
  receiptCode: string;
  paymentDate: string;
  notes: string;
  status: string; // Pending | Under Review | Approved | Not Approved
  approvedAt?: string | null;
  reviewNote?: string;
  payerPhone?: string;
  paidTime?: string;
  mpesaMessage?: string;
  submittedBy?: string;
  smsVerifiedAt?: string | null;
  smsVerifiedBy?: string;
  smsVerifiedAmount?: number;
  smsVerifiedSnippet?: string;
  /** client-only: "pending" while a cloud sync is outstanding, "failed" if last attempt errored */
  syncState?: "pending" | "failed";
  syncError?: string;
};
type Notification = { id: string; type: string; title: string; message: string; recipientRole: string; plotName: string; houseNo: string; tenantName: string; phone: string; amount: number; paymentId: string | null; tenantId: string | null; status: string; readAt: string | null; createdAt: string };
type Settings = { agencyName: string; managerName: string; phone: string; location: string; messageTemplate?: string; reminderTemplate?: string; paybillBank?: string; paybillNumber?: string; paybillAccount?: string; paybillName?: string; landlordBank?: string; landlordPaybill?: string; landlordAccount?: string; landlordName?: string; managementFeePercent?: number; caretakerPin?: string; adminPin?: string; landlordPin?: string; logoData?: string; stampData?: string; smsWebhookKey?: string };
type AgencyMeta = { id: string; slug: string; name: string; plan: string; planLabel: string; status: string; writable: boolean; daysLeft: number; periodEnd?: string | null; trialEndsAt?: string | null; unitLimit: number; units: number; isPrimary: boolean; monthlyFeeKes: number };

const DEFAULT_TEMPLATE = `Hello {tenantName}, thank you for your rent payment! 🏠

✅ FULL PAYMENT RECEIVED
Agency: {agencyName}
Plot: {plotName} • House: {houseNo}
Month: {monthLabel}
Unit: {unitType} • Water: {waterType} • Power: {powerType}
Rent: {rent} | Electricity: {electricity} | Water: {water} | Penalty: {penalty}
Total Due: {totalDue}
Amount Paid: {amountPaid}
Balance: {balance} — Fully Paid 🎉
Receipt: {receiptCode}
Date: {paymentDate}

Pay via {paybillBank} Paybill {paybillNumber} • Account: {paybillAccount} • Name: {paybillName}
Thank you for being a valued tenant!
— {managerName} • {phone} • {location}`;

const DEFAULT_REMINDER = `Hello {tenantName}, this is a friendly rent reminder from {agencyName}. 🏠

⏰ RENT REMINDER — {monthLabel}
Plot: {plotName} • House: {houseNo}
Unit: {unitType} • Water: {waterType} • Power: {powerType}
Total Due: {totalDue} (Rent {rent} + Electricity {electricity} + Water {water}{penaltyLine})
Paid: {amountPaid}
Balance: {balance}
Due Date: {dueDate}{overdueLine}

Please pay via {paybillBank} Paybill {paybillNumber} • Account: {paybillAccount} • Name: {paybillName} or contact {managerName} on {phone}.
Thank you! — {agencyName} • {location}`;

type Tab = "overview" | "tenants" | "payments" | "codes" | "plots" | "backup" | "landlord" | string;

const LS_TENANTS = "ambua_nest_realty_tenants_v2";
const LS_PAYMENTS = "ambua_nest_realty_payments_v2";
const LS_PLOTS = "ambua_nest_realty_plots_v2";
const LS_AGENCY = "ambua_nest_realty_agency_v2";
const LS_PENDING = "ambua_nest_pending_v2";

const CHANNELS = ["M-Pesa Paybill", "M-Pesa Till", "M-Pesa Send Money", "Cash", "Bank"];

/* ---- Unit categories & utilities (safe defaults for legacy records) ---- */
const UNIT_TYPES = ["One Bedroom", "Bed Sitter", "Single Room", "Shop"] as const;
const METER_TYPES = ["Prepaid", "Postpaid"] as const;
const DEFAULT_UNIT_TYPE = "Bed Sitter";
const DEFAULT_WATER_TYPE = "Postpaid";
const DEFAULT_POWER_TYPE = "Prepaid";
type UnitLike = { unitType?: string; caretakerRoom?: boolean; waterType?: string; powerType?: string; caretakerName?: string; caretakerPhone?: string; caretakerRoomNotes?: string; waterMeterNo?: string; powerMeterNo?: string };
const unitTypeOf = (u: UnitLike) => (UNIT_TYPES as readonly string[]).includes(u.unitType || "") ? (u.unitType as string) : DEFAULT_UNIT_TYPE;
const waterTypeOf = (u: UnitLike) => u.waterType === "Prepaid" ? "Prepaid" : DEFAULT_WATER_TYPE;
const powerTypeOf = (u: UnitLike) => u.powerType === "Postpaid" ? "Postpaid" : DEFAULT_POWER_TYPE;
const hasCaretakerRoom = (u: UnitLike) => u.caretakerRoom === true;
const unitTypeIcon = (t: string) => t === "One Bedroom" ? "🛏️" : t === "Single Room" ? "🚪" : t === "Shop" ? "🏪" : "🛋️";
const unitTypeCls = (t: string) => t === "One Bedroom" ? "bg-indigo-100 text-indigo-800" : t === "Single Room" ? "bg-slate-200 text-slate-800" : t === "Shop" ? "bg-pink-100 text-pink-800" : "bg-violet-100 text-violet-800";
const meterCls = (m: string) => m === "Prepaid" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800";
/** One-line summary used in receipts, reminders and WhatsApp messages */
const unitSummary = (u: UnitLike) => `${unitTypeOf(u)} • Water: ${waterTypeOf(u)} • Power: ${powerTypeOf(u)}${hasCaretakerRoom(u) ? " • Caretaker room: Yes" : ""}`;

/** Two-stage approval: Pending / Under Review → Approved / Not Approved */
const isApproved = (p: { status?: string }) => (p.status || "Approved") === "Approved";
const isAwaiting = (p: { status?: string }) => p.status === "Pending" || p.status === "Under Review";
const statusBadge = (st: string) =>
  st === "Approved" ? { cls: "bg-emerald-100 text-emerald-700", label: "✓ APPROVED" }
  : st === "Not Approved" ? { cls: "bg-red-100 text-red-700", label: "✗ NOT APPROVED" }
  : st === "Under Review" ? { cls: "bg-sky-100 text-sky-800", label: "🔎 UNDER REVIEW" }
  : { cls: "bg-amber-100 text-amber-800", label: "⏳ PENDING" };

function fmt(n: number) {
  return `KSh ${Number(n || 0).toLocaleString("en-KE")}`;
}
function monthLabel(ym: string) {
  if (!ym) return "";
  const [y, m] = ym.split("-");
  const names = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  return `${names[Number(m) - 1] || m} ${y}`;
}
function currentYM() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function todayISO() {
  return new Date().toISOString().slice(0, 10);
}
function genReceipt() {
  return `ANR-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}
function numberToWords(num: number): string {
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  function two(n: number): string {
    if (n < 20) return ones[n];
    return tens[Math.floor(n / 10)] + (n % 10 ? " " + ones[n % 10] : "");
  }
  function three(n: number): string {
    const h = Math.floor(n / 100);
    const r = n % 100;
    return (h ? ones[h] + " Hundred" + (r ? " " : "") : "") + (r ? two(r) : "");
  }
  if (num === 0) return "Zero";
  let out = "";
  const cr = Math.floor(num / 10000000);
  const lk = Math.floor((num % 10000000) / 100000);
  const th = Math.floor((num % 100000) / 1000);
  const rest = num % 1000;
  if (cr) out += three(cr) + " Crore ";
  if (lk) out += two(lk) + " Lakh ";
  if (th) out += two(th) + " Thousand ";
  if (rest) out += three(rest);
  return out.trim() + " Kenya Shillings Only";
}
function last9(phone: string) {
  const d = (phone || "").replace(/\D/g, "");
  return d.slice(-9);
}

export default function Home() {
  const [plots, setPlots] = useState<Plot[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [settings, setSettings] = useState<Settings>({
    agencyName: "Ambua Nest Realty Property Management",
    managerName: "Beavon Atambo",
    phone: "0722712935",
    location: "Eldoret House Finder",
    messageTemplate: DEFAULT_TEMPLATE,
    reminderTemplate: DEFAULT_REMINDER,
    paybillBank: "HFCB",
    paybillNumber: "100400",
    paybillAccount: "Benom",
    paybillName: "Benom Enterprises",
    landlordBank: "Equity Bank",
    landlordPaybill: "247247",
    landlordAccount: "407352",
    landlordName: "Benedict Nyatangi",
    managementFeePercent: 10,
    caretakerPin: "1234",
    adminPin: "1234",
    landlordPin: "1234",
    logoData: "",
    stampData: "",
  });

  const [vacantUnits, setVacantUnits] = useState<VacantUnit[]>([]);
  // Brand assets: uploaded Base64 overrides, else bundled defaults
  const logoSrc = settings.logoData || "/brand/logo.png";
  const stampSrc = settings.stampData || "/brand/stamp.png";
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>("all");
  const [codeStatusFilter, setCodeStatusFilter] = useState<string>("all");
  const [moneyPlot, setMoneyPlot] = useState<string>("all");
  const EMPTY_VFORM = { plotName: "", houseNo: "", unitType: DEFAULT_UNIT_TYPE, monthlyRent: "", status: "Ready to Let", notes: "", caretakerRoom: false, caretakerRoomNotes: "", waterType: DEFAULT_WATER_TYPE, waterMeterNo: "", powerType: DEFAULT_POWER_TYPE, powerMeterNo: "" };
  const [vacantForm, setVacantForm] = useState({ ...EMPTY_VFORM });
  const [editingVacantId, setEditingVacantId] = useState<string | null>(null);
  const [noticeTenant, setNoticeTenant] = useState<Tenant | null>(null);
  const [noticeForm, setNoticeForm] = useState({ noticeDate: todayISO(), expectedMoveOut: "", notes: "" });

  const [plotFilter, setPlotFilter] = useState<string>("all");
  const [monthFilter, setMonthFilter] = useState<string>(currentYM());
  const [tenantSearch, setTenantSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [paymentSearch, setPaymentSearch] = useState("");
  const [codeSearch, setCodeSearch] = useState("");
  const [activeTab, setActiveTab] = useState<Tab>("overview");

  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState<any[]>([]);
  const [toast, setToast] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  // Tenant form
  const [editingId, setEditingId] = useState<string | null>(null);
  // Prevents double-submit (duplicate tenants) on slow mobile networks
  const [tenantSubmitting, setTenantSubmitting] = useState(false);
  const EMPTY_TFORM = { plotName: "", houseNo: "", fullName: "", phone: "", nationalId: "", monthlyRent: "", securityDeposit: "", moveInDate: todayISO(), status: "Active", rentDueDay: "5", electricityBill: "", waterBill: "", penaltyAmount: "", unitType: DEFAULT_UNIT_TYPE, caretakerRoom: false, caretakerRoomNotes: "", caretakerName: "", caretakerPhone: "", waterType: DEFAULT_WATER_TYPE, waterMeterNo: "", powerType: DEFAULT_POWER_TYPE, powerMeterNo: "" };
  const [tForm, setTForm] = useState({ ...EMPTY_TFORM });
  // Dashboard unit filters
  const [unitTypeFilter, setUnitTypeFilter] = useState<string>("all");
  const [caretakerFilter, setCaretakerFilter] = useState<string>("all");
  const [waterFilter, setWaterFilter] = useState<string>("all");
  const [powerFilter, setPowerFilter] = useState<string>("all");
  const [houseFilter, setHouseFilter] = useState<string>("");

  // Payment form
  const [editingPaymentId, setEditingPaymentId] = useState<string | null>(null);
  const [editingPaymentStatus, setEditingPaymentStatus] = useState<string>("Approved");
  const [pForm, setPForm] = useState({ tenantId: "", forMonth: currentYM(), amount: "", channel: "M-Pesa Paybill", txnCode: "", receiptCode: genReceipt(), paymentDate: todayISO(), notes: "" });
  const [smsInput, setSmsInput] = useState("");
  const [parsed, setParsed] = useState<{ code: string; amount: string; phone: string; tenantId: string; tenantLabel: string } | null>(null);

  // Receipt modal
  const [receipt, setReceipt] = useState<Payment | null>(null);
  const [statementTenant, setStatementTenant] = useState<Tenant | null>(null);

  // Full-payment message modal
  const [msgTenant, setMsgTenant] = useState<Tenant | null>(null);
  const [msgPayment, setMsgPayment] = useState<Payment | null>(null);
  const [msgText, setMsgText] = useState("");
  const [bulkMsg, setBulkMsg] = useState("");

  // Rent reminder modal
  const [remTenant, setRemTenant] = useState<Tenant | null>(null);
  const [remText, setRemText] = useState("");
  const [bulkRem, setBulkRem] = useState("");

  // Plot form
  const [editingPlotId, setEditingPlotId] = useState<string | null>(null);
  const EMPTY_PLOT = { name: "", location: "Eldoret", landlordBank: "Equity Bank", landlordPaybill: "247247", landlordAccount: "407352", landlordName: "Benedict Nyatangi", landlordIdNo: "", landlordPhone: "", managementFeePercent: "10", caretakerPin: "1234", caretakerRoom: false, caretakerName: "", caretakerPhone: "", caretakerRoomNotes: "" };
  const [newPlot, setNewPlot] = useState({ ...EMPTY_PLOT });
  const [showGuide, setShowGuide] = useState(true);

  // Caretaker + Landlord state
  const [landlordPlot, setLandlordPlot] = useState<string>("all");
  const EMPTY_CFORM = { tenantId: "", houseCode: "", tenantName: "", phone: "", txnCode: "", amount: "", forMonth: currentYM(), paymentDate: todayISO(), paidTime: new Date().toTimeString().slice(0, 5), payerPhone: "", mpesaMessage: "", channel: "M-Pesa Paybill" };
  const [caretakerForm, setCaretakerForm] = useState({ ...EMPTY_CFORM });
  // Caretaker onboarding / scoped unit edit / vacate request
  const EMPTY_ONBOARD = { houseNo: "", fullName: "", phone: "", unitType: DEFAULT_UNIT_TYPE, waterType: DEFAULT_WATER_TYPE, waterMeterNo: "", powerType: DEFAULT_POWER_TYPE, powerMeterNo: "", monthlyRent: "", securityDeposit: "", moveInDate: todayISO(), vacantUnitId: "" };
  const [onboardForm, setOnboardForm] = useState({ ...EMPTY_ONBOARD });
  const [onboarding, setOnboarding] = useState(false);
  const [showOnboard, setShowOnboard] = useState(false);
  const [unitEditTenant, setUnitEditTenant] = useState<Tenant | null>(null);
  const [unitEditForm, setUnitEditForm] = useState({ unitType: DEFAULT_UNIT_TYPE, waterType: DEFAULT_WATER_TYPE, waterMeterNo: "", powerType: DEFAULT_POWER_TYPE, powerMeterNo: "" });
  const [vacateReqTenant, setVacateReqTenant] = useState<Tenant | null>(null);
  const [vacateReqForm, setVacateReqForm] = useState({ vacateDate: "", notes: "" });
  const [vacateNoticeTenant, setVacateNoticeTenant] = useState<Tenant | null>(null);
  const [vacateNoticeForm, setVacateNoticeForm] = useState({ via: "Message (WhatsApp/SMS)", noticeDate: todayISO(), dueDate: "", notes: "", ackMessage: "" });
  const [vacateBusy, setVacateBusy] = useState(false);
  // Bulk SMS paste & auto-match
  const [smsPaste, setSmsPaste] = useState("");
  const [smsBusy, setSmsBusy] = useState(false);
  const [smsSummary, setSmsSummary] = useState<null | { processed: number; verified: number; alreadyVerified: number; mismatches: number; unmatched: number; noAmount: number; results: any[] }>(null);
  // Caretaker sub-tabs: entries & onboarding | house photos | agreements
  const [caretakerTab, setCaretakerTab] = useState<"work" | "photos" | "agreements">("work");
  const [unlockedCaretakers, setUnlockedCaretakers] = useState<Record<string, boolean>>({});
  const [pinInput, setPinInput] = useState("");
  const [pinPlot, setPinPlot] = useState<string | null>(null);
  const [caretakerSyncing, setCaretakerSyncing] = useState(false);
  const [notifs, setNotifs] = useState<Notification[]>([]);
  const [gw, setGw] = useState<{ configured: boolean; connected: boolean; me?: any; error?: string | null; sent?: any } | null>(null);
  const [gwSending, setGwSending] = useState(false);
  const [notifUnread, setNotifUnread] = useState(0);
  const [showNotifs, setShowNotifs] = useState(false);
  const [agencyMeta, setAgencyMeta] = useState<AgencyMeta | null>(null);
  const [showRenewal, setShowRenewal] = useState(false);
  const [renewSms, setRenewSms] = useState("");
  const [renewBusy, setRenewBusy] = useState(false);
  const [renewResult, setRenewResult] = useState<null | { outcome: string; message?: string; months?: number; code?: string; amount?: number }>(null);

  // Role access (direct links) + startup PIN lock
  const [roleMode, setRoleMode] = useState<{ type: "admin" | "caretaker" | "landlord"; plot?: string }>({ type: "admin" });
  const [startupUnlocked, setStartupUnlocked] = useState(false);
  const [startupPin, setStartupPin] = useState("");
  const [startupPinError, setStartupPinError] = useState("");

  // Settings form
  const [sForm, setSForm] = useState<Settings>(settings);

  const fileRef = useRef<HTMLInputElement>(null);

  /* ---------- Persistence helpers ---------- */
  function saveLS() {
    try {
      localStorage.setItem(LS_TENANTS, JSON.stringify(tenants));
      localStorage.setItem(LS_PAYMENTS, JSON.stringify(payments));
      localStorage.setItem(LS_PLOTS, JSON.stringify(plots));
      localStorage.setItem(LS_AGENCY, JSON.stringify(settings));
      localStorage.setItem(LS_PENDING, JSON.stringify(pending));
      localStorage.setItem("ambua_nest_realty_vacant_v2", JSON.stringify(vacantUnits));
    } catch {}
  }

  useEffect(() => { saveLS(); }, [tenants, payments, plots, settings, pending, vacantUnits]);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  }

  // Favicon from uploaded logo + admin actions
  useEffect(() => {
    let link = document.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    link.href = logoSrc;
    let apple = document.querySelector('link[rel="apple-touch-icon"]') as HTMLLinkElement | null;
    if (!apple) {
      apple = document.createElement("link");
      apple.rel = "apple-touch-icon";
      document.head.appendChild(apple);
    }
    apple.href = logoSrc;
  }, [logoSrc]);

  function readImageFile(file: File, onLoaded: (dataUrl: string) => void) {
    if (!file.type.startsWith("image/")) { showToast("Please choose an image file"); return; }
    const reader = new FileReader();
    reader.onload = () => onLoaded(reader.result as string);
    reader.readAsDataURL(file);
  }

  async function saveImageData(kind: "logoData" | "stampData", dataUrl: string) {
    const next = { ...settings, [kind]: dataUrl };
    setSettings(next);
    setSForm(next);
    const r = await apiPut("/api/settings", next);
    if (r.ok) showToast(kind === "logoData" ? "✓ Logo saved — applied everywhere" : "✓ Stamp saved");
    else if (r.status === 413 || /too large|payload/i.test(r.error || "")) showToast("❌ Image too large for cloud — try a smaller file (under ~1MB). Kept locally.");
    else showToast(r.networkError ? "📱 Saved locally — cloud sync when online" : `⚠️ Cloud save failed: ${r.error}`);
  }

  async function approvePayment(id: string, approve: boolean) {
    if (String(id).startsWith("temp-")) { showToast("⏳ This entry hasn't synced to the cloud yet — tap Sync Now first, then approve"); return; }
    const r = await apiPost<Payment>("/api/payments/approve", { id, action: approve ? "approve" : "pending" });
    if (r.ok && r.data) {
      setPayments(prev => prev.map(p => p.id === id ? r.data! : p));
      showToast(approve ? "✓ Payment approved — stamp applied" : "Payment marked Pending");
    } else if (r.networkError) {
      // offline fallback
      setPayments(prev => prev.map(p => p.id === id ? { ...p, status: approve ? "Approved" : "Pending", approvedAt: approve ? new Date().toISOString() : null } : p));
      showToast(approve ? "Approved offline — will sync" : "Marked Pending offline");
    } else {
      showToast(`❌ Could not update status: ${r.error}`);
    }
  }

  /** Second-stage decisions: "reject" → Not Approved, "review" → Under Review (optional note) */
  async function setPaymentStatus(id: string, action: "approve" | "reject" | "review" | "pending", noteArg?: string) {
    if (String(id).startsWith("temp-")) { showToast("⏳ Entry not synced to cloud yet — sync first"); return; }
    let note = noteArg;
    if (note === undefined && (action === "reject" || action === "review")) {
      const n = prompt(action === "reject" ? "Reason for NOT approving (sent to caretaker):" : "Note for Under Review (optional):", "");
      if (n === null) return;
      note = n;
    }
    const r = await apiPost<Payment>("/api/payments/approve", { id, action, note: note || "" });
    if (r.ok && r.data) {
      setPayments(prev => prev.map(p => p.id === id ? r.data! : p));
      showToast(action === "approve" ? "✓ Approved — stamp applied" : action === "reject" ? "✗ Marked Not Approved — caretaker notified" : action === "review" ? "🔎 Marked Under Review" : "Reverted to Pending");
      loadNotifications();
    } else showToast(`❌ ${r.error || "Could not update status"}`);
  }

  async function loadNotifications() {
    const role = roleMode.type === "caretaker" ? "caretaker" : roleMode.type === "landlord" ? "landlord" : "admin";
    const plot = roleMode.type === "caretaker" && roleMode.plot ? `&plot=${encodeURIComponent(roleMode.plot)}` : "";
    const r = await apiGet<{ items: Notification[]; unread: number }>(`/api/notifications?role=${role}${plot}&limit=40`);
    if (r.ok && r.data) { setNotifs(r.data.items || []); setNotifUnread(r.data.unread || 0); }
  }
  async function markNotifRead(id: string) {
    const r = await apiPut<Notification>("/api/notifications", { id, status: "read" });
    if (r.ok) { setNotifs(prev => prev.map(n => n.id === id ? { ...n, status: "read" } : n)); setNotifUnread(u => Math.max(0, u - 1)); }
  }
  async function markAllNotifsRead() {
    const role = roleMode.type === "caretaker" ? "caretaker" : roleMode.type === "landlord" ? "landlord" : "admin";
    const r = await apiPut("/api/notifications", { markAllRead: true, role, plot: roleMode.type === "caretaker" ? roleMode.plot : undefined });
    if (r.ok) { setNotifs(prev => prev.map(n => ({ ...n, status: "read" }))); setNotifUnread(0); showToast("All notifications marked read"); }
    else showToast(`❌ ${r.error}`);
  }

  /* ---------- Self-hosted WhatsApp Gateway bridge (/api/whatsapp) ---------- */
  async function loadGatewayStatus() {
    const r = await apiGet<any>("/api/whatsapp");
    if (r.ok && r.data) setGw({ configured: !!r.data.configured, connected: !!r.data.connected, me: r.data.me, error: r.data.error || null, sent: r.data.sent });
    else setGw({ configured: true, connected: false, error: r.error });
  }
  async function sendViaGateway(phone: string, message: string, category: "house_hunting" | "rent_management", clientName?: string, plotOrArea?: string) {
    if (!phone) { showToast("No phone number on file"); return false; }
    setGwSending(true);
    const r = await apiPost<any>("/api/whatsapp", { phone, message, category, clientName, plotOrArea });
    setGwSending(false);
    if (r.ok && r.data?.ok) { showToast(`📡 Sent via WhatsApp API to ${r.data.to}`); return true; }
    showToast(`❌ WhatsApp API: ${r.data?.error || r.error || "failed"}`);
    return false;
  }

  async function handleVacantSave(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!vacantForm.plotName.trim() || !vacantForm.houseNo.trim()) { showToast("Plot and House/Unit Code required"); return; }
    const payload = { ...vacantForm, monthlyRent: Number(vacantForm.monthlyRent) || 0 };
    if (!online) { showToast("Go online to save vacant units"); return; }
    if (editingVacantId) {
      const r = await apiPut<VacantUnit>("/api/vacant-units", { id: editingVacantId, ...payload });
      if (r.ok && r.data) { setVacantUnits(prev => prev.map(x => x.id === editingVacantId ? r.data! : x)); showToast("Vacant unit updated"); }
      else { showToast(`❌ ${r.error}`); return; }
    } else {
      const r = await apiPost<VacantUnit>("/api/vacant-units", payload);
      if (r.ok && r.data) { setVacantUnits(prev => [...prev, r.data!]); showToast("Vacant unit added"); }
      else { showToast(`❌ ${r.error}`); return; }
    }
    setEditingVacantId(null);
    setVacantForm({ ...EMPTY_VFORM });
  }

  async function deleteVacant(id: string) {
    if (!confirm("Remove this vacant unit record?")) return;
    const r = await apiDelete(`/api/vacant-units?id=${id}`);
    if (!r.ok && !r.networkError) { showToast(`❌ ${r.error}`); return; }
    setVacantUnits(prev => prev.filter(v => v.id !== id));
    showToast("Vacant unit removed");
  }

  async function assignVacantTenant(vu: VacantUnit) {
    const name = prompt(`Assign tenant to House ${vu.houseNo} (${vu.plotName}).\nTenant full name:`);
    if (!name) return;
    const phone = prompt("Tenant phone number (optional):") || "";
    if (!online) { showToast("Go online to assign tenant"); return; }
    const r = await apiPost<Tenant>("/api/tenants", { plotName: vu.plotName, houseNo: vu.houseNo, fullName: name.trim(), phone: phone.trim(), monthlyRent: vu.monthlyRent, securityDeposit: vu.monthlyRent, moveInDate: todayISO(), status: "Active", rentDueDay: 5, electricityBill: 0, waterBill: 0, penaltyAmount: 0, unitType: unitTypeOf(vu), caretakerRoom: hasCaretakerRoom(vu), caretakerRoomNotes: vu.caretakerRoomNotes || "", waterType: waterTypeOf(vu), waterMeterNo: vu.waterMeterNo || "", powerType: powerTypeOf(vu), powerMeterNo: vu.powerMeterNo || "" });
    if (r.ok && r.data) {
      setTenants(prev => [...prev, r.data!]);
      await apiDelete(`/api/vacant-units?id=${vu.id}`);
      setVacantUnits(prev => prev.filter(v => v.id !== vu.id));
      showToast(`Tenant ${name} assigned to House ${vu.houseNo}`);
      fetchAll();
    } else showToast("Failed to assign tenant");
  }

  function copyHouseInfo(vu: VacantUnit) {
    const msg = `🏠 House ${vu.houseNo} — ${vu.plotName}\nType: ${unitTypeOf(vu)}\nRent: ${fmt(vu.monthlyRent)}/mo\nWater: ${waterTypeOf(vu)} • Power: ${powerTypeOf(vu)}${hasCaretakerRoom(vu) ? "\nCaretaker room: Yes" : ""}\nStatus: ${vu.status}${vu.notes ? `\nNotes: ${vu.notes}` : ""}\n— ${settings.agencyName} • ${settings.managerName} • ${settings.phone}`;
    navigator.clipboard.writeText(msg);
    showToast("House info copied — paste in WhatsApp");
  }

  async function confirmMoveOut(tenant: Tenant) {
    if (!confirm(`Confirm move-out for ${tenant.fullName}? Unit will be marked Vacant.`)) return;
    const payload = { ...tenant, status: "Vacant", noticeDate: "", expectedMoveOut: "", noticeNotes: "" };
    if (!online) { showToast("Go online to update"); return; }
    const r = await apiPut<Tenant>("/api/tenants", payload);
    if (!r.ok || !r.data) { showToast(`❌ Could not mark vacant: ${r.error}`); return; }
    {
      setTenants(prev => prev.map(t => t.id === tenant.id ? r.data! : t));
      // Auto-list the unit under Vacant Units (if not already listed)
      const already = vacantUnits.some(v => v.plotName === tenant.plotName && v.houseNo.toLowerCase() === tenant.houseNo.toLowerCase());
      if (!already) {
        const vr = await apiPost<VacantUnit>("/api/vacant-units", { plotName: tenant.plotName, houseNo: tenant.houseNo, monthlyRent: tenant.monthlyRent, status: "Cleaning/Repairs", notes: `Previous tenant: ${tenant.fullName} (moved out ${todayISO()})`, unitType: unitTypeOf(tenant), caretakerRoom: hasCaretakerRoom(tenant), caretakerRoomNotes: tenant.caretakerRoomNotes || "", waterType: waterTypeOf(tenant), waterMeterNo: tenant.waterMeterNo || "", powerType: powerTypeOf(tenant), powerMeterNo: tenant.powerMeterNo || "" });
        if (vr.ok && vr.data) setVacantUnits(prev => [...prev, vr.data!]);
      }
      showToast("Moved out — unit marked Vacant & listed in Vacant Units");
      fetchAll();
    }
  }

  async function fetchAll() {
    setLoading(true);
    try {
      const [pr, tr, payr, sr, vr] = await Promise.all([
        apiGet<Plot[]>("/api/plots"),
        apiGet<Tenant[]>("/api/tenants"),
        apiGet<Payment[]>("/api/payments"),
        apiGet<any>("/api/settings"),
        apiGet<VacantUnit[]>("/api/vacant-units"),
      ]);
      const allNetworkDown = [pr, tr, payr, sr].every(r => r.networkError);
      if (allNetworkDown) throw new Error(pr.error || "offline");
      if (pr.ok && Array.isArray(pr.data)) setPlots(pr.data);
      if (tr.ok && Array.isArray(tr.data)) {
        // Strictly one row per tenant id (defensive against any future join),
        // and never keep an offline "temp-" copy that the cloud already holds.
        const seen = new Set<string>();
        const cloud = (tr.data as Tenant[]).filter(t => (seen.has(t.id) ? false : (seen.add(t.id), true)));
        const key = (t: Tenant) => `${t.plotName.trim().toLowerCase()}|${t.houseNo.trim().toLowerCase()}|${t.fullName.trim().toLowerCase()}`;
        const cloudKeys = new Set(cloud.map(key));
        setTenants(prev => {
          const temps = prev.filter(t => String(t.id).startsWith("temp-"));
          const keepTemps = temps.filter(t => !cloudKeys.has(key(t)) && !seen.has(t.id));
          return [...cloud, ...keepTemps];
        });
      }
      if (payr.ok && Array.isArray(payr.data)) {
        // Keep locally-saved (unsynced) rows visible on top of the cloud list
        setPayments(prev => {
          const unsynced = prev.filter(p => String(p.id).startsWith("temp-"));
          return [...unsynced, ...payr.data!];
        });
      }
      if (sr.ok && sr.data) {
        const s = sr.data;
        const mapped = { agencyName: s.agencyName, managerName: s.managerName, phone: s.phone, location: s.location, messageTemplate: s.messageTemplate || DEFAULT_TEMPLATE, reminderTemplate: s.reminderTemplate || DEFAULT_REMINDER, paybillBank: s.paybillBank || "HFCB", paybillNumber: s.paybillNumber || "100400", paybillAccount: s.paybillAccount || "Benom", paybillName: s.paybillName || "Benom Enterprises", landlordBank: s.landlordBank || "Equity Bank", landlordPaybill: s.landlordPaybill || "247247", landlordAccount: s.landlordAccount || "407352", landlordName: s.landlordName || "Benedict Nyatangi", managementFeePercent: s.managementFeePercent ?? 10, caretakerPin: s.caretakerPin || "1234", adminPin: s.adminPin || "1234", landlordPin: s.landlordPin || "1234", logoData: s.logoData || "", stampData: s.stampData || "", smsWebhookKey: s.smsWebhookKey || "" };
        setSettings(mapped);
        setSForm(mapped);
        if (s.agency) {
          setAgencyMeta(s.agency);
        }
      }
      if (vr.ok && Array.isArray(vr.data)) setVacantUnits(vr.data);
      const firstErr = [pr, tr, payr, sr].find(r => !r.ok && !r.networkError);
      if (firstErr) showToast(`⚠️ Cloud load issue: ${firstErr.error}`);
      setOnline(true);
    } catch {
      setOnline(false);
      // load from LS
      try {
        const lt = localStorage.getItem(LS_TENANTS);
        const lp = localStorage.getItem(LS_PAYMENTS);
        const lpl = localStorage.getItem(LS_PLOTS);
        const la = localStorage.getItem(LS_AGENCY);
        const lpend = localStorage.getItem(LS_PENDING);
        if (lt) setTenants(JSON.parse(lt));
        if (lp) setPayments(JSON.parse(lp));
        if (lpl) setPlots(JSON.parse(lpl));
        if (la) { const a = JSON.parse(la); setSettings(a); setSForm(a); }
        if (lpend) setPending(JSON.parse(lpend));
      } catch {}
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // instant load from LS
    try {
      const lt = localStorage.getItem(LS_TENANTS);
      const lp = localStorage.getItem(LS_PAYMENTS);
      const lpl = localStorage.getItem(LS_PLOTS);
      const la = localStorage.getItem(LS_AGENCY);
      const lpend = localStorage.getItem(LS_PENDING);
      const lunlock = localStorage.getItem("ambua_nest_caretaker_unlocked");
      const lvacant = localStorage.getItem("ambua_nest_realty_vacant_v2");
      if (lt) setTenants(JSON.parse(lt));
      if (lp) setPayments(JSON.parse(lp));
      if (lpl) setPlots(JSON.parse(lpl));
      if (la) { const a = JSON.parse(la); setSettings(a); setSForm(a); }
      if (lpend) setPending(JSON.parse(lpend));
      if (lunlock) setUnlockedCaretakers(JSON.parse(lunlock));
      if (lvacant) setVacantUnits(JSON.parse(lvacant));
    } catch {}
    // Role links: ?role=caretaker&plot=slug | ?role=landlord | ?role=admin (default)
    try {
      const params = new URLSearchParams(window.location.search);
      const role = (params.get("role") || "admin").toLowerCase();
      const plotSlug = (params.get("plot") || "").toLowerCase();
      const ctLegacy = params.get("caretaker");
      const ldLegacy = params.get("landlord");
      const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const findPlotBySlug = (slug: string, plotsList: Plot[]) => {
        if (!slug) return null;
        const norm = slug.toLowerCase();
        // exact slug match
        let found = plotsList.find(p => slugify(p.name) === norm);
        if (found) return found.name;
        // sulfron/suffron spelling tolerance
        if (norm.includes("sulfron") || norm.includes("suffron") || norm.includes("sufron")) {
          found = plotsList.find(p => p.name.toLowerCase().includes("suffron") || p.name.toLowerCase().includes("sulfron"));
          if (found) return found.name;
        }
        if (norm.includes("kisumu")) {
          found = plotsList.find(p => p.name.toLowerCase().includes("kisumu"));
          if (found) return found.name;
        }
        if (norm.includes("kokwas")) {
          found = plotsList.find(p => p.name.toLowerCase().includes("kokwas"));
          if (found) return found.name;
        }
        // partial contains
        found = plotsList.find(p => slugify(p.name).includes(norm) || norm.includes(slugify(p.name)));
        return found ? found.name : null;
      };
      // Need plots from LS for immediate match (fetchAll will refresh)
      let plotsForMatch: Plot[] = [];
      try { const lpl = localStorage.getItem(LS_PLOTS); if (lpl) plotsForMatch = JSON.parse(lpl); } catch {}
      if (role === "caretaker") {
        const slug = plotSlug || (ctLegacy || "");
        const matched = findPlotBySlug(slug, plotsForMatch) || (ctLegacy && plotsForMatch.some(p => p.name === ctLegacy) ? ctLegacy : null) || slug;
        // If plots not yet loaded, store slug and resolve after fetch
        setRoleMode({ type: "caretaker", plot: matched || slug });
        setActiveTab(`caretaker:${matched || slug}`);
        setPlotFilter(matched || "all");
      } else if (role === "landlord") {
        setRoleMode({ type: "landlord" });
        setActiveTab("landlord");
        if (ldLegacy) setLandlordPlot(ldLegacy);
      } else if (ctLegacy) {
        setRoleMode({ type: "caretaker", plot: ctLegacy });
        setActiveTab(`caretaker:${ctLegacy}`);
      } else if (ldLegacy) {
        setRoleMode({ type: "landlord" });
        setActiveTab("landlord");
        setLandlordPlot(ldLegacy);
      } else {
        setRoleMode({ type: "admin" });
      }
    } catch {}
    fetchAll();

    const onOnline = () => { setOnline(true); syncPending(); };
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => { window.removeEventListener("online", onOnline); window.removeEventListener("offline", onOffline); };
  }, []);

  async function syncPending() {
    if (!pending.length || syncing) return;
    setSyncing(true);
    const remaining: any[] = [];
    const rejected: string[] = [];
    let syncedCount = 0;
    for (const item of pending) {
      let r: { ok: boolean; networkError: boolean; error: string | null; data: any; status: number } | null = null;
      try {
        if (item.type === "createTenant") r = await apiPost("/api/tenants", item.payload);
        else if (item.type === "updateTenant") r = await apiPut("/api/tenants", item.payload);
        else if (item.type === "createPayment") r = await apiPost("/api/payments", item.payload);
        else if (item.type === "updatePayment") r = await apiPut("/api/payments", item.payload);
        else if (item.type === "deleteTenant") r = await apiDelete(`/api/tenants?id=${item.payload}`);
        else if (item.type === "deletePayment") r = await apiDelete(`/api/payments?id=${item.payload}`);
        else if (item.type === "createCaretakerEntry") {
          // Two-step: create tenant if needed, then payment; swap the temp row for the real one
          let tenantId = item.payload.payment.tenantId;
          if (item.payload.tenant) {
            const tr = await apiPost("/api/tenants", item.payload.tenant);
            if (!tr.ok) { r = tr; }
            else { tenantId = tr.data?.id; setTenants(prev => prev.some(t => t.id === tenantId) ? prev : [...prev, tr.data]); item.payload.tenant = null; item.payload.payment.tenantId = tenantId; }
          }
          if (!r) {
            r = await apiPost("/api/payments", { ...item.payload.payment, tenantId });
            if (r.ok && r.data?.id) setPayments(prev => prev.map(p => p.id === item.payload.tempId ? { ...r!.data, syncState: undefined } : p));
            else if (!r.networkError) setPayments(prev => prev.filter(p => p.id !== item.payload.tempId));
          }
        } else { r = { ok: true, networkError: false, error: null, data: null, status: 200 }; }
      } catch (err: any) {
        r = { ok: false, networkError: true, error: err?.message || "error", data: null, status: 0 };
      }
      if (!r) continue;
      if (r.ok) { syncedCount++; continue; }
      if (r.networkError) {
        remaining.push(item);
        if (item.type === "createCaretakerEntry") setPayments(prev => prev.map(p => p.id === item.payload.tempId ? { ...p, syncState: "failed", syncError: r!.error || "network" } : p));
      } else {
        // Server rejected permanently (400/409) — drop it from queue and tell the user why
        rejected.push(`${item.type}: ${r.error || `HTTP ${r.status}`}`);
      }
    }
    setPending(remaining);
    setSyncing(false);
    if (syncedCount) showToast(`☁️ ${syncedCount} change(s) synced to cloud${remaining.length ? ` • ${remaining.length} still pending` : ""}`);
    if (rejected.length) showToast(`⚠️ ${rejected.length} rejected by server: ${rejected[0]}`);
    if (syncedCount || rejected.length) fetchAll();
  }

  // Tell the API which role is acting (server scopes permissions: caretaker/landlord cannot delete/approve)
  useEffect(() => { setApiRole(roleMode.type); }, [roleMode.type]);

  // Notifications: load after unlock + poll every 45s while online
  useEffect(() => {
    if (!startupUnlocked || !online) return;
    loadNotifications();
    if (roleMode.type === "admin") loadGatewayStatus();
    const id = setInterval(loadNotifications, 45000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startupUnlocked, online, roleMode.type, roleMode.plot]);

  // Auto-retry pending cloud syncs every 30s while online
  useEffect(() => {
    if (!online || !pending.length) return;
    const id = setInterval(() => { syncPending(); }, 30000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online, pending.length]);

  /* ---------- Derived data ---------- */
  const uniquePlots = useMemo(() => {
    const set = new Map<string, string>();
    plots.forEach(p => set.set(p.name, p.id));
    tenants.forEach(t => { if (!set.has(t.plotName)) set.set(t.plotName, ""); });
    return Array.from(set.keys()).sort();
  }, [plots, tenants]);

  /** Dashboard unit filters: Unit Type • Caretaker Room • Water • Power • House code */
  const unitFiltersActive = unitTypeFilter !== "all" || caretakerFilter !== "all" || waterFilter !== "all" || powerFilter !== "all" || houseFilter.trim() !== "";
  function matchesUnitFilters(t: Tenant) {
    if (unitTypeFilter !== "all" && unitTypeOf(t) !== unitTypeFilter) return false;
    if (caretakerFilter === "yes" && !hasCaretakerRoom(t)) return false;
    if (caretakerFilter === "no" && hasCaretakerRoom(t)) return false;
    if (waterFilter !== "all" && waterTypeOf(t) !== waterFilter) return false;
    if (powerFilter !== "all" && powerTypeOf(t) !== powerFilter) return false;
    if (houseFilter.trim() && !t.houseNo.toLowerCase().includes(houseFilter.trim().toLowerCase())) return false;
    return true;
  }
  function clearUnitFilters() { setUnitTypeFilter("all"); setCaretakerFilter("all"); setWaterFilter("all"); setPowerFilter("all"); setHouseFilter(""); }

  const filteredTenants = useMemo(() => {
    return tenants.filter(t => {
      if (plotFilter !== "all" && t.plotName !== plotFilter) return false;
      if (!matchesUnitFilters(t)) return false;
      if (statusFilter === "active" && t.status !== "Active") return false;
      if (statusFilter === "Notice Given" && t.status !== "Notice Given") return false;
      if (statusFilter === "Vacant" && t.status !== "Vacant" && t.status !== "Vacated") return false;
      return true;
    });
  }, [tenants, plotFilter, statusFilter, unitTypeFilter, caretakerFilter, waterFilter, powerFilter, houseFilter]);

  const activeTenants = useMemo(() => tenants.filter(t => t.status === "Active" && (plotFilter === "all" || t.plotName === plotFilter) && matchesUnitFilters(t)), [tenants, plotFilter, unitTypeFilter, caretakerFilter, waterFilter, powerFilter, houseFilter]);
  const filteredTenantIds = useMemo(() => new Set(activeTenants.map(t => t.id)), [activeTenants]);

  function paidForTenant(tenantId: string, month: string) {
    return payments.filter(p => p.tenantId === tenantId && p.forMonth === month).reduce((s, p) => s + p.amount, 0);
  }
  function paidForTenantAll(tenantId: string) {
    return payments.filter(p => p.tenantId === tenantId).reduce((s, p) => s + p.amount, 0);
  }

  /* ----- Billing helpers: due dates, electricity, water, penalty ----- */
  function tenantBaseDue(t: Tenant) {
    return (t.monthlyRent || 0) + (t.electricityBill || 0) + (t.waterBill || 0);
  }
  function getDueDate(t: Tenant, monthYM: string): Date {
    const [y, m] = monthYM.split("-").map(Number);
    const day = Math.min(28, Math.max(1, t.rentDueDay || 5));
    return new Date(y, m - 1, day);
  }
  function dueDateLabel(t: Tenant, monthYM: string) {
    const d = getDueDate(t, monthYM);
    return d.toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" });
  }
  function isPastDue(t: Tenant, monthYM: string): boolean {
    const due = getDueDate(t, monthYM);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const curYM = currentYM();
    if (monthYM < curYM) return true;
    if (monthYM > curYM) return false;
    return today > due;
  }
  function penaltyFor(t: Tenant, monthYM: string, paid: number): number {
    if (!isPastDue(t, monthYM)) return 0;
    const base = tenantBaseDue(t);
    if (paid >= base) return 0;
    return t.penaltyAmount || 0;
  }
  function tenantTotalDue(t: Tenant, monthYM: string, paid?: number): number {
    const p = paid ?? paidForTenant(t.id, monthYM);
    return tenantBaseDue(t) + penaltyFor(t, monthYM, p);
  }
  function tenantBalance(t: Tenant, monthYM: string, paid?: number): number {
    const p = paid ?? paidForTenant(t.id, monthYM);
    return Math.max(0, tenantTotalDue(t, monthYM, p) - p);
  }
  function tenantRentStatus(t: Tenant): "Paid" | "Partial" | "Unpaid" | "Overpaid" {
    const paid = paidForTenant(t.id, monthFilter);
    const total = tenantTotalDue(t, monthFilter, paid);
    if (paid === 0) return "Unpaid";
    if (paid < total) return "Partial";
    if (paid === total) return "Paid";
    return "Overpaid";
  }

  const kpis = useMemo(() => {
    const active = activeTenants;
    const expected = active.reduce((s, t) => s + tenantTotalDue(t, monthFilter), 0);
    const rentOnly = active.reduce((s, t) => s + t.monthlyRent, 0);
    const billsTotal = active.reduce((s, t) => s + (t.electricityBill || 0) + (t.waterBill || 0), 0);
    const penaltiesTotal = active.reduce((s, t) => s + penaltyFor(t, monthFilter, paidForTenant(t.id, monthFilter)), 0);
    const collectedMonth = payments.filter(p => p.forMonth === monthFilter && (plotFilter === "all" || p.plotName === plotFilter) && (!unitFiltersActive || (p.tenantId && filteredTenantIds.has(p.tenantId)))).reduce((s, p) => s + p.amount, 0);
    const balance = active.reduce((s, t) => s + tenantBalance(t, monthFilter), 0);
    const overdue = active.filter(t => {
      const paid = paidForTenant(t.id, monthFilter);
      return isPastDue(t, monthFilter) && paid < tenantTotalDue(t, monthFilter, paid);
    }).length;
    const totalAll = payments.filter(p => plotFilter === "all" || p.plotName === plotFilter).reduce((s, p) => s + p.amount, 0);
    const txnCount = payments.filter(p => p.forMonth === monthFilter && (plotFilter === "all" || p.plotName === plotFilter)).length;
    const occupancy = tenants.length ? Math.round((tenants.filter(t => t.status === "Active").length / tenants.length) * 100) : 0;
    const collectionRate = expected ? Math.round((collectedMonth / expected) * 100) : 0;
    return { activeCount: active.length, totalPlots: uniquePlots.length, expected, rentOnly, billsTotal, penaltiesTotal, collectedMonth, balance, overdue, totalAll, txnCount, occupancy, collectionRate };
  }, [activeTenants, payments, monthFilter, plotFilter, uniquePlots, tenants]);

  const plotStats = useMemo(() => {
    const map: Record<string, { plot: string; units: number; active: number; expected: number; collected: number; balance: number; rate: number }> = {};
    uniquePlots.forEach(name => { map[name] = { plot: name, units: 0, active: 0, expected: 0, collected: 0, balance: 0, rate: 0 }; });
    tenants.forEach(t => {
      if (!map[t.plotName]) map[t.plotName] = { plot: t.plotName, units: 0, active: 0, expected: 0, collected: 0, balance: 0, rate: 0 };
      map[t.plotName].units++;
      if (t.status === "Active") { map[t.plotName].active++; map[t.plotName].expected += tenantTotalDue(t, monthFilter); }
    });
    payments.filter(p => p.forMonth === monthFilter).forEach(p => {
      if (!map[p.plotName]) map[p.plotName] = { plot: p.plotName, units: 0, active: 0, expected: 0, collected: 0, balance: 0, rate: 0 };
      map[p.plotName].collected += p.amount;
    });
    Object.values(map).forEach(v => {
      v.balance = Math.max(0, v.expected - v.collected);
      v.rate = v.expected ? Math.round((v.collected / v.expected) * 100) : 0;
    });
    return Object.values(map).sort((a, b) => b.expected - a.expected);
  }, [uniquePlots, tenants, payments, monthFilter]);

  const last6 = useMemo(() => {
    const arr: { label: string; ym: string; total: number; expected: number }[] = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const total = payments.filter(p => p.forMonth === ym && (plotFilter === "all" || p.plotName === plotFilter)).reduce((s, p) => s + p.amount, 0);
      const expected = tenants.filter(t => t.status === "Active" && (plotFilter === "all" || t.plotName === plotFilter)).reduce((s, t) => s + tenantTotalDue(t, ym), 0);
      arr.push({ label: monthLabel(ym), ym, total, expected });
    }
    return arr;
  }, [payments, tenants, plotFilter]);

  const statusBreakdown = useMemo(() => {
    const counts = { Paid: 0, Partial: 0, Unpaid: 0, Overpaid: 0 };
    activeTenants.forEach(t => { counts[tenantRentStatus(t)]++; });
    return counts;
  }, [activeTenants, payments, monthFilter]);

  const displayedTenants = useMemo(() => {
    let list = [...filteredTenants];
    if (tenantSearch.trim()) {
      const q = tenantSearch.toLowerCase();
      list = list.filter(t => t.plotName.toLowerCase().includes(q) || t.houseNo.toLowerCase().includes(q) || t.fullName.toLowerCase().includes(q) || t.phone.includes(q));
    }
    if (["Paid", "Partial", "Unpaid", "Overpaid"].includes(statusFilter)) {
      list = list.filter(t => tenantRentStatus(t) === statusFilter);
    }
    return list.sort((a, b) => a.plotName.localeCompare(b.plotName) || a.houseNo.localeCompare(b.houseNo));
  }, [filteredTenants, tenantSearch, statusFilter, payments, monthFilter]);

  const displayedPayments = useMemo(() => {
    let list = [...payments];
    if (plotFilter !== "all") list = list.filter(p => p.plotName === plotFilter);
    if (paymentStatusFilter === "Pending") list = list.filter(p => isAwaiting(p));
    else if (paymentStatusFilter === "Approved") list = list.filter(p => isApproved(p));
    else if (paymentStatusFilter === "Not Approved") list = list.filter(p => p.status === "Not Approved");
    if (paymentSearch.trim()) {
      const q = paymentSearch.toLowerCase();
      list = list.filter(p => p.tenantName.toLowerCase().includes(q) || p.plotName.toLowerCase().includes(q) || p.houseNo.toLowerCase().includes(q) || p.receiptCode.toLowerCase().includes(q) || p.txnCode.toLowerCase().includes(q) || p.phone.includes(q));
    }
    return list.sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  }, [payments, plotFilter, paymentSearch, paymentStatusFilter]);

  const codesList = useMemo(() => {
    let list = payments.filter(p => p.txnCode && p.txnCode.trim() !== "");
    if (plotFilter !== "all") list = list.filter(p => p.plotName === plotFilter);
    if (codeStatusFilter === "Pending") list = list.filter(p => isAwaiting(p));
    else if (codeStatusFilter === "Approved") list = list.filter(p => isApproved(p));
    else if (codeStatusFilter === "Not Approved") list = list.filter(p => p.status === "Not Approved");
    if (codeSearch.trim()) {
      const q = codeSearch.toLowerCase();
      list = list.filter(p => p.txnCode.toLowerCase().includes(q) || p.tenantName.toLowerCase().includes(q) || p.plotName.toLowerCase().includes(q) || p.houseNo.toLowerCase().includes(q) || p.phone.includes(q) || p.receiptCode.toLowerCase().includes(q));
    }
    return list.sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  }, [payments, plotFilter, codeSearch, codeStatusFilter]);

  const codesStats = useMemo(() => {
    const all = payments.filter(p => p.txnCode && p.txnCode.trim() !== "");
    const filtered = plotFilter === "all" ? all : all.filter(p => p.plotName === plotFilter);
    return {
      totalCodes: filtered.length,
      totalAmount: filtered.reduce((s, p) => s + p.amount, 0),
      byPlot: uniquePlots.map(name => ({ plot: name, count: filtered.filter(p => p.plotName === name).length, amount: filtered.filter(p => p.plotName === name).reduce((s, p) => s + p.amount, 0) })),
    };
  }, [payments, plotFilter, uniquePlots]);

  const overdueList = useMemo(() => {
    return activeTenants.filter(t => {
      const paid = paidForTenant(t.id, monthFilter);
      return isPastDue(t, monthFilter) && paid < tenantTotalDue(t, monthFilter, paid);
    })
      .map(t => {
        const paid = paidForTenant(t.id, monthFilter);
        const total = tenantTotalDue(t, monthFilter, paid);
        const penalty = penaltyFor(t, monthFilter, paid);
        const due = getDueDate(t, monthFilter);
        const daysOverdue = Math.max(0, Math.floor((new Date().getTime() - due.getTime()) / 86400000));
        return { tenant: t, paid, balance: Math.max(0, total - paid), total, penalty, dueLabel: dueDateLabel(t, monthFilter), daysOverdue };
      })
      .sort((a, b) => b.balance - a.balance);
  }, [activeTenants, payments, monthFilter]);

  /* ---------- Actions ---------- */
  async function handleTenantSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (tenantSubmitting) return;                     // second tap while the first is in flight
    if (!tForm.plotName.trim() || !tForm.houseNo.trim() || !tForm.fullName.trim()) { showToast("Plot, House No and Full Name are required"); return; }
    setTenantSubmitting(true);
    const payload = {
      plotName: tForm.plotName.trim(),
      houseNo: tForm.houseNo.trim(),
      fullName: tForm.fullName.trim(),
      phone: tForm.phone.trim(),
      nationalId: tForm.nationalId.trim(),
      monthlyRent: Number(tForm.monthlyRent) || 0,
      securityDeposit: Number(tForm.securityDeposit) || 0,
      moveInDate: tForm.moveInDate,
      status: tForm.status,
      rentDueDay: Number(tForm.rentDueDay) || 5,
      electricityBill: Number(tForm.electricityBill) || 0,
      waterBill: Number(tForm.waterBill) || 0,
      penaltyAmount: Number(tForm.penaltyAmount) || 0,
      unitType: tForm.unitType || DEFAULT_UNIT_TYPE,
      caretakerRoom: !!tForm.caretakerRoom,
      caretakerRoomNotes: tForm.caretakerRoomNotes.trim(),
      caretakerName: tForm.caretakerName.trim(),
      caretakerPhone: tForm.caretakerPhone.trim(),
      waterType: tForm.waterType || DEFAULT_WATER_TYPE,
      waterMeterNo: tForm.waterMeterNo.trim(),
      powerType: tForm.powerType || DEFAULT_POWER_TYPE,
      powerMeterNo: tForm.powerMeterNo.trim(),
    };
    if (!online) {
      // offline queue
      if (editingId) {
        setTenants(prev => prev.map(t => t.id === editingId ? { ...t, ...payload, id: editingId } : t));
        setPending(prev => [...prev, { type: "updateTenant", payload: { id: editingId, ...payload } }]);
      } else {
        const temp: Tenant = { id: `temp-${Date.now()}`, plotId: null, ...payload };
        setTenants(prev => [...prev, temp]);
        setPending(prev => [...prev, { type: "createTenant", payload }]);
      }
      showToast("Saved offline — will sync when online");
      resetTenantForm();
      setTenantSubmitting(false);
      return;
    }
    try {
    if (editingId) {
      const r = await apiPut<Tenant>("/api/tenants", { id: editingId, ...payload });
      if (r.ok && r.data) {
        setTenants(prev => prev.map(t => t.id === editingId ? r.data! : t));
        showToast("✓ Tenant updated");
      } else if (r.networkError) {
        setTenants(prev => prev.map(t => t.id === editingId ? { ...t, ...payload, id: editingId } : t));
        setPending(prev => [...prev, { type: "updateTenant", payload: { id: editingId, ...payload } }]);
        showToast("📱 Saved locally • ⏳ cloud sync pending — " + r.error);
      } else { showToast(`❌ Failed to update tenant: ${r.error}`); return; }
    } else {
      const r = await apiPost<Tenant>("/api/tenants", payload);
      if (r.ok && r.data) {
        setTenants(prev => [...prev, r.data!]);
        showToast("✓ Tenant added successfully");
      } else if (r.networkError) {
        const temp: Tenant = { id: `temp-${Date.now()}`, plotId: null, ...payload };
        setTenants(prev => [...prev, temp]);
        setPending(prev => [...prev, { type: "createTenant", payload }]);
        showToast("📱 Saved locally • ⏳ cloud sync pending — " + r.error);
      } else { showToast(`❌ Failed to add tenant: ${r.error}`); return; }
    }
    fetchAll();
    resetTenantForm();
  } finally {
      setTenantSubmitting(false);
    }
  }

  function resetTenantForm() {
    setEditingId(null);
    setTForm({ ...EMPTY_TFORM, moveInDate: todayISO() });
  }

  function editTenant(t: Tenant) {
    setEditingId(t.id);
    setTForm({ plotName: t.plotName, houseNo: t.houseNo, fullName: t.fullName, phone: t.phone, nationalId: t.nationalId || "", monthlyRent: String(t.monthlyRent), securityDeposit: String(t.securityDeposit), moveInDate: t.moveInDate || todayISO(), status: t.status, rentDueDay: String(t.rentDueDay || 5), electricityBill: String(t.electricityBill || ""), waterBill: String(t.waterBill || ""), penaltyAmount: String(t.penaltyAmount || ""), unitType: unitTypeOf(t), caretakerRoom: hasCaretakerRoom(t), caretakerRoomNotes: t.caretakerRoomNotes || "", caretakerName: t.caretakerName || "", caretakerPhone: t.caretakerPhone || "", waterType: waterTypeOf(t), waterMeterNo: t.waterMeterNo || "", powerType: powerTypeOf(t), powerMeterNo: t.powerMeterNo || "" });
    setActiveTab("tenants");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function deleteTenant(id: string, name: string) {
    if (!confirm(`Delete tenant ${name}? Payment history will be kept in the ledger.`)) return;
    if (!online) {
      setTenants(prev => prev.filter(t => t.id !== id));
      setPending(prev => [...prev, { type: "deleteTenant", payload: id }]);
      showToast("Deleted offline — will sync");
      return;
    }
    const r = await apiDelete(`/api/tenants?id=${id}`);
    if (!r.ok) {
      if (r.networkError) { setTenants(prev => prev.filter(t => t.id !== id)); setPending(prev => [...prev, { type: "deleteTenant", payload: id }]); showToast("📱 Deleted locally • ⏳ cloud sync pending"); }
      else showToast(`❌ Could not delete: ${r.error}`);
      return;
    }
    setTenants(prev => prev.filter(t => t.id !== id));
    showToast("✓ Tenant deleted (payment history kept)");
    fetchAll();
  }

  function resetPaymentForm() {
    setEditingPaymentId(null);
    setEditingPaymentStatus("Approved");
    setPForm({ tenantId: "", forMonth: currentYM(), amount: "", channel: "M-Pesa Paybill", txnCode: "", receiptCode: genReceipt(), paymentDate: todayISO(), notes: "" });
    setParsed(null);
  }

  function editPayment(p: Payment) {
    setEditingPaymentStatus(p.status || "Approved");
    setEditingPaymentId(p.id);
    setPForm({ tenantId: p.tenantId || "", forMonth: p.forMonth, amount: String(p.amount), channel: p.channel, txnCode: p.txnCode, receiptCode: p.receiptCode, paymentDate: p.paymentDate, notes: p.notes });
    setActiveTab("payments");
    window.scrollTo({ top: 0, behavior: "smooth" });
    showToast(`Editing payment ${p.receiptCode} — update and save`);
  }

  async function handlePaymentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pForm.tenantId) { showToast("Select a tenant/unit"); return; }
    const amount = Number(pForm.amount);
    if (!amount || amount <= 0) { showToast("Enter a valid amount"); return; }
    const txn = pForm.txnCode.trim();
    if (txn) {
      const dup = payments.find(p => p.txnCode.toLowerCase() === txn.toLowerCase() && p.id !== editingPaymentId);
      if (dup) { showToast(`Duplicate code ${txn} already used in receipt ${dup.receiptCode}`); return; }
    }
    const tenant = tenants.find(t => t.id === pForm.tenantId);
    if (!tenant) return;
    const payload = {
      tenantId: pForm.tenantId,
      plotName: tenant.plotName,
      houseNo: tenant.houseNo,
      tenantName: tenant.fullName,
      phone: tenant.phone,
      amount,
      forMonth: pForm.forMonth,
      channel: pForm.channel,
      txnCode: txn,
      receiptCode: pForm.receiptCode.trim() || genReceipt(),
      paymentDate: pForm.paymentDate,
      notes: pForm.notes,
      status: editingPaymentId ? editingPaymentStatus : "Approved",
    };
    if (!online) {
      if (editingPaymentId) {
        setPayments(prev => prev.map(x => x.id === editingPaymentId ? { ...x, ...payload, id: editingPaymentId } : x));
        setPending(prev => [...prev, { type: "updatePayment", payload: { id: editingPaymentId, ...payload } }]);
        showToast("Payment updated offline — will sync");
      } else {
        const temp: Payment = { id: `temp-${Date.now()}`, ...payload };
        setPayments(prev => [temp, ...prev]);
        setPending(prev => [...prev, { type: "createPayment", payload }]);
        showToast("Payment saved offline — will sync");
      }
      resetPaymentForm();
      return;
    }
    try {
      if (editingPaymentId) {
        const r = await apiPut<Payment>("/api/payments", { id: editingPaymentId, ...payload });
        if (!r.ok || !r.data) {
          if (r.networkError) { setPayments(prev => prev.map(x => x.id === editingPaymentId ? { ...x, ...payload, id: editingPaymentId } : x)); setPending(prev => [...prev, { type: "updatePayment", payload: { id: editingPaymentId, ...payload } }]); showToast("📱 Saved locally • ⏳ cloud sync pending"); resetPaymentForm(); }
          else showToast(`❌ ${r.error || "Failed to update payment"}`);
          return;
        }
        setPayments(prev => prev.map(x => x.id === editingPaymentId ? r.data! : x));
        showToast(`✓ Payment updated — Receipt ${r.data.receiptCode}`);
        resetPaymentForm();
        fetchAll();
        return;
      }
      const r = await apiPost<Payment>("/api/payments", payload);
      if (!r.ok || !r.data) {
        if (r.networkError) { const temp: Payment = { id: `temp-${Date.now()}`, ...payload, syncState: "failed", syncError: r.error || "" }; setPayments(prev => [temp, ...prev]); setPending(prev => [...prev, { type: "createPayment", payload }]); showToast("📱 Saved locally • ⏳ cloud sync pending — " + r.error); resetPaymentForm(); }
        else showToast(`❌ ${r.error || "Failed to record payment"}`);
        return;
      }
      const data = r.data;
      setPayments(prev => [data, ...prev]);
      // Check if this payment completes full payment → auto-open message generator
      const tenantForMsg = tenants.find(t => t.id === payload.tenantId);
      const paidAfter = payments.filter(p => p.tenantId === payload.tenantId && p.forMonth === payload.forMonth).reduce((s, p) => s + p.amount, 0) + payload.amount;
      const totalAfter = tenantForMsg ? tenantTotalDue(tenantForMsg, payload.forMonth, paidAfter) : 0;
      const isFull = tenantForMsg && paidAfter >= totalAfter && totalAfter > 0;
      if (isFull && tenantForMsg) {
        showToast(`🎉 Full payment! Receipt ${data.receiptCode} — generating client message...`);
        // Build temp tenant with updated paid context for message
        setTimeout(() => openFullPaymentMessage(tenantForMsg, data), 400);
      } else {
        showToast(`Payment recorded — Receipt ${data.receiptCode}`);
      }
      resetPaymentForm();
      fetchAll();
    } catch (err: any) {
      showToast("Error: " + err.message);
    }
  }

  async function deletePayment(id: string) {
    if (!confirm("Delete this payment record?")) return;
    if (!online) {
      setPayments(prev => prev.filter(p => p.id !== id));
      setPending(prev => [...prev, { type: "deletePayment", payload: id }]);
      showToast("Deleted offline");
      return;
    }
    if (String(id).startsWith("temp-")) { setPayments(prev => prev.filter(p => p.id !== id)); setPending(prev => prev.filter(it => it?.payload?.tempId !== id)); showToast("Unsynced entry removed"); return; }
    const r = await apiDelete(`/api/payments?id=${id}`);
    if (!r.ok) {
      if (r.networkError) { setPayments(prev => prev.filter(p => p.id !== id)); setPending(prev => [...prev, { type: "deletePayment", payload: id }]); showToast("📱 Deleted locally • ⏳ cloud sync pending"); }
      else showToast(`❌ Could not delete: ${r.error}`);
      return;
    }
    setPayments(prev => prev.filter(p => p.id !== id));
    showToast("✓ Payment deleted");
    fetchAll();
  }

  /** Parse a raw M-Pesa confirmation → { code, amount, phone, payDate, payTime, matchedTenant } */
  function parseMpesaText(text: string, scopePlot?: string | null) {
    let code = "";
    const codeMatch = text.match(/([A-Z0-9]{10})\s+Confirmed/i) || text.match(/Code[:\s]*([A-Z0-9]{8,12})/i) || text.match(/\b([A-Z0-9]{10})\b/);
    if (codeMatch) code = codeMatch[1].toUpperCase();
    let amount = "";
    const amtMatch = text.match(/KSh\s*([\d,]+\.?\d*)/i) || text.match(/KES\s*([\d,]+\.?\d*)/i) || text.match(/amount.*?([\d,]{2,})/i);
    if (amtMatch) amount = amtMatch[1].replace(/,/g, "").split(".")[0];
    const phones = text.match(/(\+?254|0)\s?[17]\d{8}/g) || text.match(/\d{10,13}/g) || [];
    let phone = "";
    let matchedTenant: Tenant | undefined;
    const pool = scopePlot ? tenants.filter(t => t.plotName === scopePlot) : tenants;
    for (const ph of phones) {
      const l9 = last9(ph);
      const found = pool.find(t => last9(t.phone) === l9 && l9.length === 9);
      if (found) { matchedTenant = found; phone = ph.replace(/\s/g, ""); break; }
    }
    if (!phone && phones.length) phone = phones[phones.length - 1].replace(/\s/g, "");
    let payDate = todayISO();
    const dateMatch = text.match(/(\d{1,2}\/\d{1,2}\/\d{2,4})/);
    if (dateMatch) {
      const parts = dateMatch[1].split("/");
      if (parts.length === 3) { const y = parts[2].length === 2 ? `20${parts[2]}` : parts[2]; payDate = `${y}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`; }
    }
    let payTime = "";
    const timeMatch = text.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (timeMatch) { let h = Number(timeMatch[1]); const m = timeMatch[2]; const ap = (timeMatch[3] || "").toUpperCase(); if (ap === "PM" && h < 12) h += 12; if (ap === "AM" && h === 12) h = 0; payTime = `${String(h).padStart(2, "0")}:${m}`; }
    return { code, amount, phone, payDate, payTime, matchedTenant };
  }

  function parseSms() {
    const text = smsInput;
    if (!text.trim()) { showToast("Paste an M-Pesa SMS first"); return; }
    // Code: 10-char alphanumeric at start or after "Code"
    let code = "";
    const codeMatch = text.match(/([A-Z0-9]{10})\s+Confirmed/i) || text.match(/Code[:\s]*([A-Z0-9]{8,12})/i) || text.match(/\b([A-Z0-9]{10})\b/);
    if (codeMatch) code = codeMatch[1].toUpperCase();
    // Amount
    let amount = "";
    const amtMatch = text.match(/KSh\s*([\d,]+\.?\d*)/i) || text.match(/KES\s*([\d,]+\.?\d*)/i) || text.match(/amount.*?([\d,]{2,})/i);
    if (amtMatch) amount = amtMatch[1].replace(/,/g, "").split(".")[0];
    // Phone: find all numbers, take last 9-digit match
    const phones = text.match(/(\+?254|0)\s?7\d{8}/g) || text.match(/\d{10,13}/g) || [];
    let phone = "";
    let matchedTenant: Tenant | undefined;
    for (const ph of phones) {
      const l9 = last9(ph);
      const found = tenants.find(t => last9(t.phone) === l9 && l9.length === 9);
      if (found) { matchedTenant = found; phone = found.phone; break; }
    }
    if (!phone && phones.length) phone = phones[phones.length - 1];
    // Date
    let payDate = todayISO();
    const dateMatch = text.match(/(\d{1,2}\/\d{1,2}\/\d{2,4})/);
    if (dateMatch) {
      const parts = dateMatch[1].split("/");
      if (parts.length === 3) {
        const y = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
        payDate = `${y}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
      }
    }
    const result = { code, amount, phone, tenantId: matchedTenant?.id || "", tenantLabel: matchedTenant ? `${matchedTenant.plotName} • ${matchedTenant.houseNo} • ${matchedTenant.fullName}` : "" };
    setParsed(result);
    setPForm(prev => ({ ...prev, txnCode: code, amount: amount || prev.amount, tenantId: matchedTenant?.id || prev.tenantId, paymentDate: payDate }));
    if (matchedTenant) showToast(`Matched tenant: ${matchedTenant.fullName}`);
    else showToast("Parsed SMS — select tenant manually if not matched");
  }

  function editPlot(p: Plot) {
    setEditingPlotId(p.id);
    setNewPlot({ name: p.name, location: p.location || "Eldoret", landlordBank: p.landlordBank || "Equity Bank", landlordPaybill: p.landlordPaybill || "247247", landlordAccount: p.landlordAccount || "407352", landlordName: p.landlordName || "Benedict Nyatangi", landlordIdNo: p.landlordIdNo || "", landlordPhone: p.landlordPhone || "", managementFeePercent: String(p.managementFeePercent ?? 10), caretakerPin: p.caretakerPin || "1234", caretakerRoom: !!p.caretakerRoom, caretakerName: p.caretakerName || "", caretakerPhone: p.caretakerPhone || "", caretakerRoomNotes: p.caretakerRoomNotes || "" });
    setActiveTab("plots");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetPlotForm() {
    setEditingPlotId(null);
    setNewPlot({ ...EMPTY_PLOT });
  }

  async function addPlot(e: React.FormEvent) {
    e.preventDefault();
    if (!newPlot.name.trim()) return;
    if (!online) { showToast("Offline — plot will be added on sync"); return; }
    if (editingPlotId) {
      const r = await apiPut<Plot>("/api/plots", { id: editingPlotId, ...newPlot });
      if (!r.ok || !r.data) { showToast(`❌ ${r.error || "Failed to update plot"}`); return; }
      setPlots(prev => prev.map(x => x.id === editingPlotId ? r.data! : x));
      showToast("✓ Plot updated — tenants & payments renamed automatically");
      resetPlotForm();
      fetchAll();
      return;
    }
    const r = await apiPost<Plot>("/api/plots", newPlot);
    if (r.ok && r.data) { setPlots(prev => [...prev, r.data!]); setNewPlot({ ...EMPTY_PLOT }); showToast("✓ Plot added — Caretaker tab auto-created"); fetchAll(); }
    else showToast(`❌ ${r.error || "Failed to add plot"}`);
  }

  async function deletePlot(id: string, name: string) {
    if (!confirm(`Delete plot "${name}"? Tenants in this plot will remain but lose plot link.`)) return;
    const r = await apiDelete(`/api/plots?id=${id}`);
    if (!r.ok) { showToast(`❌ Could not delete plot: ${r.error}`); return; }
    setPlots(prev => prev.filter(p => p.id !== id));
    showToast("✓ Plot deleted");
    fetchAll();
  }

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSettings(sForm);
    if (!online) { showToast("📱 Settings saved on this device — cloud sync when online"); return; }
    const r = await apiPut("/api/settings", sForm);
    if (r.ok) showToast("✓ Agency settings updated & synced");
    else showToast(r.networkError ? "📱 Saved locally — cloud unreachable, will retry" : `❌ Settings not saved to cloud: ${r.error}`);
  }

  function exportJSON() {
    const data = { exportedAt: new Date().toISOString(), version: "ambua-nest-v3", plots, tenants, payments, settings };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ambua-nest-rent-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importJSON(file: File) {
    const text = await file.text();
    try {
      const data = JSON.parse(text);
      if (!online) { showToast("Go online to restore backup"); return; }
      const r = await apiPost<any>("/api/backup", data);
      if (r.ok) { const n = r.data?.restored; showToast(`✓ Backup restored${n ? ` — ${n.plots} plots, ${n.tenants} tenants, ${n.payments} payments` : ""}`); fetchAll(); }
      else showToast(`❌ Restore failed: ${r.error}`);
    } catch { showToast("❌ Invalid backup file (not valid JSON)"); }
  }

  function downloadLandlordReport() {
    const toAbs = (u: string) => u.startsWith("data:") ? u : `${window.location.origin}${u}`;
    const logoAbs = toAbs(logoSrc);
    const stampAbs = toAbs(stampSrc);
    const rows = moneyRows.map(r => `<tr><td>${r.tenant.fullName}</td><td>${r.tenant.houseNo}</td><td style="text-align:right">${fmt(r.paid)}</td><td>${r.latest?.txnCode || "—"}</td><td>${r.latest && isApproved(r.latest) ? "Approved" : "Pending"}</td></tr>`).join("\n");
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Landlord Report — ${activeMoneyPlot === "all" ? "All Plots" : activeMoneyPlot} — ${monthLabel(monthFilter)}</title><style>body{font-family:Arial,sans-serif;max-width:800px;margin:40px auto;padding:20px;color:#111}h1{color:#0F3D2E;text-align:center}.sub{text-align:center;color:#555;font-size:12px}h2{color:#0F3D2E;font-size:16px;border-bottom:2px solid #0F3D2E;padding-bottom:6px;margin-top:24px}table{width:100%;border-collapse:collapse;font-size:13px;margin-top:10px}th{background:#f1f5f9;text-align:left;padding:8px;text-transform:uppercase;font-size:11px;color:#64748b}td{padding:8px;border-bottom:1px solid #e2e8f0}tr:nth-child(even){background:#f8fafc}.totals{margin-top:20px}.totals div{display:flex;justify-content:space-between;padding:10px;border-radius:10px;margin-top:6px;font-size:14px}.approved{background:#ecfdf5;border:1px solid #a7f3d0}.fee{background:#fffbeb;border:1px solid #fde68a}.net{background:#f0fdf4;border:2px solid #10b981;font-size:18px;font-weight:extrabold}.payout{background:#0F3D2E;color:#fff;padding:14px;border-radius:10px;text-align:center;margin-top:14px;font-size:13px}.stamp{margin-top:24px;text-align:center;border:3px solid #10b981;border-radius:50%;width:180px;height:180px;display:flex;align-items:center;justify-content:center;transform:rotate(-8deg);margin-left:auto;margin-right:auto;font-weight:bold;color:#059669;font-size:11px;letter-spacing:2px}@media print{body{margin:0}}</style></head><body><div style="text-align:center"><img src="${logoAbs}" style="width:90px;height:90px;object-fit:contain;border-radius:12px" /></div><h1>${settings.agencyName}</h1><p class="sub">${settings.location} • ${settings.managerName} • ${settings.phone}</p><p class="sub">LANDLORD PAYMENT REPORT — ${activeMoneyPlot === "all" ? "All Plots" : activeMoneyPlot} — ${monthLabel(monthFilter)}</p><h2>Tenant-by-Tenant Payments</h2><table><thead><tr><th>Tenant</th><th>Unit</th><th style="text-align:right">Amount</th><th>Reference</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table><div class="totals"><div class="approved"><span>Total Collected (Approved)</span><b>${fmt(moneyTotals.approved)}</b></div><div><span>Pending (excluded)</span><b>${fmt(moneyTotals.pending)}</b></div><div class="fee"><span>Agent Fee (${moneyTotals.feePct}%)</span><b>− ${fmt(moneyTotals.fee)}</b></div><div class="approved"><span>Penalties</span><b>${fmt(moneyTotals.penalties)}</b></div><div class="net"><span>Net Remittance to Landlord</span><b>${fmt(moneyTotals.payout)}</b></div></div><div class="payout">Agency Commission Payout Account: ${moneyTotals.payoutInfo.bank} • Paybill ${moneyTotals.payoutInfo.paybill} • Account ${moneyTotals.payoutInfo.account} • ${moneyTotals.payoutInfo.name}</div>${moneyTotals.approved > 0 ? `<div style="margin-top:24px;display:flex;justify-content:flex-end;align-items:center;gap:16px"><div style="text-align:right;font-size:11px;color:#555"><b style="color:#059669">APPROVED BY ADMIN</b><br>${settings.managerName} • ${todayISO()}</div><img src="${stampAbs}" style="width:140px;height:140px;object-fit:contain;transform:rotate(-8deg)" /></div>` : `<p style="text-align:center;margin-top:24px;color:#b45309;font-weight:bold;border:2px solid #fbbf24;background:#fffbeb;padding:10px;border-radius:999px">⏳ AWAITING ADMIN APPROVAL — NO STAMP</p>`}<p class="sub" style="margin-top:24px">Generated ${todayISO()} • ${settings.agencyName}</p></body></html>`;
    const win = window.open("", "_blank");
    if (win) { win.document.write(html); win.document.close(); setTimeout(() => { win.print(); }, 300); }
    const csv = ["Tenant,Unit,Amount Paid (KSh),Reference Code,Status", ...moneyRows.map(r => [r.tenant.fullName, r.tenant.houseNo, r.paid, r.latest?.txnCode || "—", r.latest && isApproved(r.latest) ? "Approved" : "Pending"].join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `landlord-report-${activeMoneyPlot === "all" ? "all" : activeMoneyPlot.replace(/\s+/g, "-").toLowerCase()}-${monthFilter}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function exportCSV(type: string) {
    if (!online) {
      // client-side CSV
      let csv = "";
      if (type === "payments") {
        csv = ["Receipt Code,Payment Date,For Month,Plot,House No,Tenant Name,Phone,Amount (KSh),Channel,Transaction Code,Notes", ...payments.map(p => [p.receiptCode, p.paymentDate, p.forMonth, `"${p.plotName}"`, p.houseNo, `"${p.tenantName}"`, p.phone, p.amount, p.channel, p.txnCode, `"${p.notes}"`].join(","))].join("\n");
      } else if (type === "codes") {
        csv = ["Transaction Code,Sender / Tenant Name,Phone Number,House No,Unit / Plot Name,Amount (KSh),Payment Date,For Month,Channel,Receipt Code", ...payments.filter(p => p.txnCode).map(p => [p.txnCode, `"${p.tenantName}"`, p.phone, p.houseNo, `"${p.plotName}"`, p.amount, p.paymentDate, p.forMonth, p.channel, p.receiptCode].join(","))].join("\n");
      } else {
        csv = ["Plot,House No,Unit Type,Tenant Name,Phone,Monthly Rent,Rent Due Day,Electricity Bill,Water Bill,Penalty,Total Monthly Due,Security Deposit,Move-In Date,Status,Caretaker Room,Caretaker Name,Caretaker Phone,Water Type,Water Meter No,Power Type,Power Meter No", ...tenants.map(t => [`"${t.plotName}"`, t.houseNo, `"${unitTypeOf(t)}"`, `"${t.fullName}"`, t.phone, t.monthlyRent, t.rentDueDay || 5, t.electricityBill || 0, t.waterBill || 0, t.penaltyAmount || 0, (t.monthlyRent || 0) + (t.electricityBill || 0) + (t.waterBill || 0), t.securityDeposit, t.moveInDate, t.status, hasCaretakerRoom(t) ? "Yes" : "No", `"${t.caretakerName || ""}"`, t.caretakerPhone || "", waterTypeOf(t), t.waterMeterNo || "", powerTypeOf(t), t.powerMeterNo || ""].join(","))].join("\n");
      }
      const stampLines = `\n"AMBUA NEST REALTY — Where every nest becomes a home — ${type.toUpperCase()} EXPORT"\n"OFFICIAL AGENCY STAMP — Ref ANR-${type.slice(0, 3).toUpperCase()}-${todayISO().replace(/-/g, "")} — Generated ${todayISO()} • Eldoret, Kenya"`;
      csv = csv + stampLines;
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `ambua-nest-${type}-${todayISO()}.csv`; a.click(); URL.revokeObjectURL(url);
      return;
    }
    window.open(`/api/export?type=${type}`, "_blank");
  }

  async function resetAll() {
    if (!confirm("This will delete ALL tenants, payments and plots. Continue?")) return;
    if (!online) { showToast("Go online to reset"); return; }
    const r = await apiDelete("/api/backup");
    if (!r.ok) { showToast(`❌ Reset failed: ${r.error}`); return; }
    setTenants([]); setPayments([]); setPlots([]); setVacantUnits([]);
    showToast("All data cleared");
    fetchAll();
  }

  async function seedDemo() {
    if (!online) { showToast("Go online to load demo data"); return; }
    const r = await apiPost("/api/seed", {});
    if (r.ok) { showToast("Demo data loaded"); fetchAll(); }
    else showToast(`❌ Could not load demo data: ${r.error}`);
  }

  function copyWhatsApp(p: Payment) {
    const tenant = tenants.find(t => t.id === p.tenantId);
    const paidMonth = tenant ? paidForTenant(tenant.id, p.forMonth) : p.amount;
    const total = tenant ? tenantTotalDue(tenant, p.forMonth, paidMonth) : p.amount;
    const balance = Math.max(0, total - paidMonth);
    const msg = `*${settings.agencyName}*\nReceipt: ${p.receiptCode}\nDate: ${p.paymentDate}\nTenant: ${p.tenantName} (${p.houseNo}, ${p.plotName})\nFor Month: ${monthLabel(p.forMonth)}\nAmount Paid: ${fmt(p.amount)}\nChannel: ${p.channel}${p.txnCode ? `\nTxn Code: ${p.txnCode}` : ""}\nBalance for ${monthLabel(p.forMonth)}: ${fmt(balance)}\nThank you! — ${settings.managerName} (${settings.phone})`;
    navigator.clipboard.writeText(msg);
    showToast("WhatsApp receipt copied");
  }

  /* ---------- Full-payment messaging ---------- */
  function generateFullPaymentMessage(tenant: Tenant, payment?: Payment | null): string {
    const month = payment?.forMonth || monthFilter;
    const paid = paidForTenant(tenant.id, month);
    const total = tenantTotalDue(tenant, month, paid);
    const balance = Math.max(0, total - paid);
    const overpaid = Math.max(0, paid - total);
    const penalty = penaltyFor(tenant, month, paid);
    const latestPayment = payment || payments.filter(p => p.tenantId === tenant.id && p.forMonth === month).sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))[0];
    const template = settings.messageTemplate || DEFAULT_TEMPLATE;
    const vars: Record<string, string> = {
      tenantName: tenant.fullName,
      agencyName: settings.agencyName,
      plotName: tenant.plotName,
      houseNo: tenant.houseNo,
      monthLabel: monthLabel(month),
      rent: fmt(tenant.monthlyRent),
      electricity: fmt(tenant.electricityBill || 0),
      water: fmt(tenant.waterBill || 0),
      penalty: fmt(penalty),
      totalDue: fmt(total),
      amountPaid: fmt(paid),
      balance: fmt(balance),
      receiptCode: latestPayment?.receiptCode || "—",
      paymentDate: latestPayment?.paymentDate || todayISO(),
      managerName: settings.managerName,
      phone: settings.phone,
      location: settings.location,
      txnCode: latestPayment?.txnCode || "",
      channel: latestPayment?.channel || "",
      dueDate: dueDateLabel(tenant, month),
      paybillBank: settings.paybillBank || "HFCB",
      paybillNumber: settings.paybillNumber || "100400",
      paybillAccount: settings.paybillAccount || "Benom",
      paybillName: settings.paybillName || "Benom Enterprises",
      overpaid: overpaid > 0 ? ` (Overpaid by ${fmt(overpaid)} — will be credited)` : "",
      unitType: unitTypeOf(tenant),
      waterType: waterTypeOf(tenant),
      powerType: powerTypeOf(tenant),
      caretakerRoom: hasCaretakerRoom(tenant) ? "Yes" : "No",
      unitSummary: unitSummary(tenant),
    };
    let msg = template;
    Object.entries(vars).forEach(([k, v]) => { msg = msg.split(`{${k}}`).join(v); });
    msg = msg.split("{overpaid}").join(vars.overpaid);
    return msg;
  }

  function openFullPaymentMessage(tenant: Tenant, payment?: Payment | null) {
    const msg = generateFullPaymentMessage(tenant, payment);
    setMsgTenant(tenant);
    setMsgPayment(payment || null);
    setMsgText(msg);
  }

  function isFullyPaid(tenant: Tenant, month: string = monthFilter) {
    const paid = paidForTenant(tenant.id, month);
    return paid >= tenantTotalDue(tenant, month, paid) && tenantTotalDue(tenant, month, paid) > 0;
  }

  const fullyPaidList = useMemo(() => {
    return activeTenants.filter(t => isFullyPaid(t)).map(t => ({
      tenant: t,
      paid: paidForTenant(t.id, monthFilter),
      latest: payments.filter(p => p.tenantId === t.id && p.forMonth === monthFilter).sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))[0],
    }));
  }, [activeTenants, payments, monthFilter]);

  function generateBulkMessages() {
    const all = fullyPaidList.map(({ tenant, latest }) => {
      const msg = generateFullPaymentMessage(tenant, latest);
      return `--- ${tenant.fullName} (${tenant.phone}) ---\n${msg}`;
    }).join("\n\n");
    setBulkMsg(all);
    navigator.clipboard.writeText(all);
    showToast(`Copied ${fullyPaidList.length} full-payment messages`);
  }

  function waLink(phone: string, text: string) {
    const clean = phone.replace(/\D/g, "").replace(/^0/, "254");
    return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
  }
  function smsLink(phone: string, text: string) {
    return `sms:${phone}?&body=${encodeURIComponent(text)}`;
  }
  function telLink(phone: string) {
    return `tel:${phone.replace(/\s/g, "")}`;
  }

  /* ---------- Rent reminder messaging ---------- */
  function generateReminderMessage(tenant: Tenant): string {
    const month = monthFilter;
    const paid = paidForTenant(tenant.id, month);
    const total = tenantTotalDue(tenant, month, paid);
    const balance = Math.max(0, total - paid);
    const penalty = penaltyFor(tenant, month, paid);
    const due = getDueDate(tenant, month);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const daysOverdue = Math.max(0, Math.floor((today.getTime() - due.getTime()) / 86400000));
    const overdue = isPastDue(tenant, month) && balance > 0;
    const template = settings.reminderTemplate || DEFAULT_REMINDER;
    const vars: Record<string, string> = {
      tenantName: tenant.fullName,
      agencyName: settings.agencyName,
      plotName: tenant.plotName,
      houseNo: tenant.houseNo,
      monthLabel: monthLabel(month),
      rent: fmt(tenant.monthlyRent),
      electricity: fmt(tenant.electricityBill || 0),
      water: fmt(tenant.waterBill || 0),
      penalty: fmt(penalty),
      penaltyLine: penalty > 0 ? ` + Penalty ${fmt(penalty)}` : "",
      totalDue: fmt(total),
      amountPaid: fmt(paid),
      balance: fmt(balance),
      dueDate: dueDateLabel(tenant, month),
      daysOverdue: String(daysOverdue),
      overdueLine: overdue ? ` — OVERDUE by ${daysOverdue} day(s) ⚠️` : "",
      unitType: unitTypeOf(tenant),
      waterType: waterTypeOf(tenant),
      powerType: powerTypeOf(tenant),
      caretakerRoom: hasCaretakerRoom(tenant) ? "Yes" : "No",
      unitSummary: unitSummary(tenant),
      managerName: settings.managerName,
      phone: settings.phone,
      location: settings.location,
      paybillBank: settings.paybillBank || "HFCB",
      paybillNumber: settings.paybillNumber || "100400",
      paybillAccount: settings.paybillAccount || "Benom",
      paybillName: settings.paybillName || "Benom Enterprises",
    };
    let msg = template;
    Object.entries(vars).forEach(([k, v]) => { msg = msg.split(`{${k}}`).join(v); });
    return msg;
  }

  function openReminder(tenant: Tenant) {
    setRemTenant(tenant);
    setRemText(generateReminderMessage(tenant));
  }

  const reminderList = useMemo(() => {
    return activeTenants
      .map(t => {
        const paid = paidForTenant(t.id, monthFilter);
        const total = tenantTotalDue(t, monthFilter, paid);
        const balance = Math.max(0, total - paid);
        const penalty = penaltyFor(t, monthFilter, paid);
        const overdue = isPastDue(t, monthFilter) && balance > 0;
        const due = getDueDate(t, monthFilter);
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const daysOverdue = Math.max(0, Math.floor((today.getTime() - due.getTime()) / 86400000));
        const daysUntilDue = Math.floor((due.getTime() - today.getTime()) / 86400000);
        return { tenant: t, paid, total, balance, penalty, overdue, dueLabel: dueDateLabel(t, monthFilter), daysOverdue, daysUntilDue };
      })
      .filter(x => x.balance > 0)
      .sort((a, b) => {
        if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
        return b.balance - a.balance;
      });
  }, [activeTenants, payments, monthFilter]);

  function generateBulkReminders() {
    const all = reminderList.map(({ tenant }) => `--- ${tenant.fullName} (${tenant.phone}) ---\n${generateReminderMessage(tenant)}`).join("\n\n");
    setBulkRem(all);
    navigator.clipboard.writeText(all);
    showToast(`Copied ${reminderList.length} rent reminder messages`);
  }

  /* ---------- Role + PIN helpers ---------- */
  function slugifyPlot(name: string) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }
  function plotSlug(plotName: string) {
    const n = plotName.toLowerCase();
    if (n.includes("kisumu")) return "kisumu-ndogo";
    if (n.includes("kokwas")) return "kokwas";
    if (n.includes("suffron") || n.includes("sulfron")) return "sulfron";
    return slugifyPlot(plotName);
  }
  function resolvePlotFromSlug(slug: string): string | null {
    if (!slug) return null;
    const norm = slug.toLowerCase();
    let found = plots.find(p => slugifyPlot(p.name) === norm);
    if (found) return found.name;
    if (norm.includes("sulfron") || norm.includes("suffron") || norm.includes("sufron")) {
      found = plots.find(p => p.name.toLowerCase().includes("suffron") || p.name.toLowerCase().includes("sulfron"));
      if (found) return found.name;
    }
    if (norm.includes("kisumu")) {
      found = plots.find(p => p.name.toLowerCase().includes("kisumu"));
      if (found) return found.name;
    }
    if (norm.includes("kokwas")) {
      found = plots.find(p => p.name.toLowerCase().includes("kokwas"));
      if (found) return found.name;
    }
    found = plots.find(p => slugifyPlot(p.name).includes(norm) || norm.includes(slugifyPlot(p.name)));
    return found ? found.name : null;
  }
  function expectedStartupPin(): string {
    if (roleMode.type === "caretaker" && roleMode.plot) {
      const pl = plots.find(p => p.name === roleMode.plot);
      return pl?.caretakerPin || settings.caretakerPin || "1234";
    }
    if (roleMode.type === "landlord") return settings.landlordPin || "1234";
    return settings.adminPin || "1234";
  }
  function submitStartupPin() {
    const expected = expectedStartupPin();
    if (startupPin === expected) {
      setStartupUnlocked(true);
      setStartupPinError("");
      // If caretaker role, also mark unlocked
      if (roleMode.type === "caretaker" && roleMode.plot) {
        const next = { ...unlockedCaretakers, [roleMode.plot]: true };
        setUnlockedCaretakers(next);
        try { localStorage.setItem("ambua_nest_caretaker_unlocked", JSON.stringify(next)); } catch {}
      }
      showToast("Unlocked — welcome!");
    } else {
      setStartupPinError("Incorrect PIN — try again");
    }
  }
  function roleShareLink(role: "caretaker" | "landlord" | "admin", plotName?: string) {
    const base = `${window.location.origin}${window.location.pathname}`;
    if (role === "caretaker" && plotName) return `${base}?role=caretaker&plot=${plotSlug(plotName)}`;
    if (role === "landlord") return `${base}?role=landlord`;
    return `${base}?role=admin`;
  }
  function copyRoleLink(role: "caretaker" | "landlord" | "admin", plotName?: string) {
    const link = roleShareLink(role, plotName);
    navigator.clipboard.writeText(link);
    showToast(`Copied ${role === "caretaker" ? `Caretaker: ${plotName}` : role === "landlord" ? "Landlord" : "Admin"} link`);
  }

  // Resolve caretaker slug after plots load (for direct links)
  useEffect(() => {
    if (roleMode.type === "caretaker" && roleMode.plot && plots.length > 0) {
      const resolved = resolvePlotFromSlug(roleMode.plot);
      if (resolved && resolved !== roleMode.plot) {
        setRoleMode({ type: "caretaker", plot: resolved });
        setActiveTab(`caretaker:${resolved}`);
        setPlotFilter(resolved);
      } else if (resolved && activeTab !== `caretaker:${resolved}`) {
        setActiveTab(`caretaker:${resolved}`);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plots]);

  /* ---------- Caretaker + Landlord helpers ---------- */
  const caretakerPlot = activeTab.startsWith("caretaker:") ? activeTab.slice("caretaker:".length) : null;
  const caretakerTenants = useMemo(() => caretakerPlot ? tenants.filter(t => t.plotName === caretakerPlot) : [], [tenants, caretakerPlot]);
  const caretakerPayments = useMemo(() => caretakerPlot ? payments.filter(p => p.plotName === caretakerPlot).sort((a, b) => b.paymentDate.localeCompare(a.paymentDate)) : [], [payments, caretakerPlot]);
  const caretakerStats = useMemo(() => {
    if (!caretakerPlot) return { units: 0, collected: 0, expected: 0, balance: 0 };
    const ts = tenants.filter(t => t.plotName === caretakerPlot && t.status === "Active");
    const expected = ts.reduce((s, t) => s + tenantTotalDue(t, monthFilter), 0);
    const collected = payments.filter(p => p.plotName === caretakerPlot && p.forMonth === monthFilter).reduce((s, p) => s + p.amount, 0);
    return { units: ts.length, collected, expected, balance: Math.max(0, expected - collected) };
  }, [caretakerPlot, tenants, payments, monthFilter]);

  function handleCaretakerTab(plotName: string) {
    if (roleMode.type === "admin" || unlockedCaretakers[plotName]) { setActiveTab(`caretaker:${plotName}`); return; }
    setPinPlot(plotName);
    setPinInput("");
  }
  function submitPin() {
    if (!pinPlot) return;
    const plotPin = plots.find(p => p.name === pinPlot)?.caretakerPin || settings.caretakerPin || "1234";
    if (pinInput === plotPin) {
      const next = { ...unlockedCaretakers, [pinPlot]: true };
      setUnlockedCaretakers(next);
      try { localStorage.setItem("ambua_nest_caretaker_unlocked", JSON.stringify(next)); } catch {}
      setActiveTab(`caretaker:${pinPlot}`);
      setPinPlot(null);
      setPinInput("");
      showToast(`Caretaker view unlocked: ${pinPlot}`);
    } else {
      showToast("Incorrect PIN — try again (default 1234)");
    }
  }
  function lockCaretaker(plotName: string) {
    const next = { ...unlockedCaretakers, [plotName]: false };
    setUnlockedCaretakers(next);
    try { localStorage.setItem("ambua_nest_caretaker_unlocked", JSON.stringify(next)); } catch {}
    setActiveTab("overview");
  }
  function caretakerShareLink(plotName: string) {
    const url = roleShareLink("caretaker", plotName);
    navigator.clipboard.writeText(url);
    showToast("Caretaker share link copied — send to caretaker (PIN required)");
  }
  function plotUpdateWhatsApp(plotName: string) {
    const recent = payments.filter(p => p.plotName === plotName).sort((a, b) => b.paymentDate.localeCompare(a.paymentDate)).slice(0, 20);
    const total = recent.reduce((s, p) => s + p.amount, 0);
    const lines = recent.map(p => `• ${p.txnCode || "—"} | ${p.tenantName} | H${p.houseNo} | ${fmt(p.amount)} | ${p.paymentDate} (${monthLabel(p.forMonth)})`);
    const msg = `*${settings.agencyName} — Plot Update*\nPlot: ${plotName}\nRecent ${recent.length} entries • Total: ${fmt(total)}\n\n${lines.join("\n")}\n\n— ${settings.managerName} (${settings.phone})`;
    const url = `https://wa.me/254722712935?text=${encodeURIComponent(msg)}`;
    window.open(url, "_blank");
  }

  /** Caretaker → submit a payment for Admin approval (tenant/unit, amount, M-Pesa code, payer phone, date & time, full message). */
  async function handleCaretakerSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!caretakerPlot) return;
    const tenant = caretakerForm.tenantId ? caretakerTenants.find(t => t.id === caretakerForm.tenantId) : undefined;
    if (!tenant) { showToast("Select the tenant / unit this payment is for (onboard the tenant first if they are not listed)"); return; }
    const amount = Number(caretakerForm.amount);
    if (!amount || amount <= 0) { showToast("Enter valid Amount Paid"); return; }
    const txn = caretakerForm.txnCode.trim().toUpperCase();
    if (!txn) { showToast("M-Pesa transaction code is required"); return; }
    const dup = payments.find(p => p.txnCode && p.txnCode.toLowerCase() === txn.toLowerCase());
    if (dup) { showToast(`❌ Duplicate code ${txn} — already used in receipt ${dup.receiptCode} (${dup.tenantName})`); return; }
    if (!caretakerForm.payerPhone.trim()) { showToast("Enter the M-Pesa phone number used to pay"); return; }

    const payload = {
      tenantId: tenant.id,
      plotName: caretakerPlot,
      houseNo: tenant.houseNo,
      tenantName: tenant.fullName,
      phone: tenant.phone,
      amount,
      forMonth: caretakerForm.forMonth,
      channel: caretakerForm.channel,
      txnCode: txn,
      receiptCode: genReceipt(),
      paymentDate: caretakerForm.paymentDate,
      paidTime: caretakerForm.paidTime,
      payerPhone: caretakerForm.payerPhone.trim(),
      mpesaMessage: caretakerForm.mpesaMessage.trim(),
      notes: "Caretaker submission — pending Admin approval",
      status: "Pending",
    };

    // 1) ALWAYS record locally first so the caretaker never loses an entry.
    const tempId = `temp-${Date.now()}`;
    const localEntry: Payment = { id: tempId, ...payload, syncState: "pending" };
    setPayments(prev => [localEntry, ...prev]);
    setCaretakerForm({ ...EMPTY_CFORM, paidTime: new Date().toTimeString().slice(0, 5) });

    const queueForRetry = (reason: string) => {
      setPayments(prev => prev.map(p => p.id === tempId ? { ...p, syncState: "failed", syncError: reason } : p));
      setPending(prev => [...prev, { type: "createCaretakerEntry", payload: { tempId, payment: payload, tenant: null } }]);
      showToast(`📱 Saved on this device • ⏳ Cloud sync pending — ${reason}`);
    };
    if (!online) { queueForRetry("you are offline, will retry automatically"); return; }

    // 2) Background cloud sync with safe JSON handling.
    setCaretakerSyncing(true);
    try {
      const pr = await apiPost<Payment>("/api/payments", payload);
      if (pr.ok && pr.data?.id) {
        setPayments(prev => prev.map(p => p.id === tempId ? { ...pr.data!, syncState: undefined } : p));
        showToast(`☁️ Submitted — Receipt ${pr.data.receiptCode} is Pending Admin approval`);
        loadNotifications();
        fetchAll();
      } else if (pr.networkError) {
        queueForRetry(pr.error || "server unreachable");
      } else {
        setPayments(prev => prev.filter(p => p.id !== tempId));
        showToast(`❌ Not saved: ${pr.error || `HTTP ${pr.status}`}`);
      }
    } catch (err: any) {
      queueForRetry(err?.message || "unexpected error");
    } finally {
      setCaretakerSyncing(false);
    }
  }

  /** Caretaker pastes the full M-Pesa message → fills code, amount, payer phone, date/time and matches the tenant in this plot. */
  function caretakerParseMessage() {
    const text = caretakerForm.mpesaMessage;
    if (!text.trim()) { showToast("Paste the full M-Pesa confirmation message first"); return; }
    const r = parseMpesaText(text, caretakerPlot);
    setCaretakerForm(prev => ({
      ...prev,
      txnCode: r.code || prev.txnCode,
      amount: r.amount || prev.amount,
      payerPhone: r.phone || prev.payerPhone,
      paymentDate: r.payDate || prev.paymentDate,
      paidTime: r.payTime || prev.paidTime,
      tenantId: r.matchedTenant?.id || prev.tenantId,
    }));
    showToast(r.matchedTenant ? `Parsed ✓ — matched ${r.matchedTenant.fullName} (H${r.matchedTenant.houseNo})` : `Parsed ✓ — code ${r.code || "?"}, ${r.amount ? fmt(Number(r.amount)) : "amount ?"}. Select the tenant.`);
  }

  /** Caretaker onboarding into a vacant/available unit (allowed). */
  async function handleOnboard(e: React.FormEvent) {
    e.preventDefault();
    if (onboarding) return;
    setOnboarding(true);
    try {
    if (!caretakerPlot) return;
    if (!onboardForm.houseNo.trim() || !onboardForm.fullName.trim()) { showToast("House/Unit code and tenant full name are required"); return; }
    if (!online) { showToast("Go online to onboard a tenant (needs cloud confirmation)"); return; }
    const occupied = tenants.find(t => t.plotName === caretakerPlot && t.houseNo.toLowerCase() === onboardForm.houseNo.trim().toLowerCase() && (t.status === "Active" || t.status === "Notice Given"));
    if (occupied) { showToast(`❌ House ${onboardForm.houseNo} is still occupied by ${occupied.fullName} — request a vacate first`); return; }
    const payload = { plotName: caretakerPlot, houseNo: onboardForm.houseNo.trim(), fullName: onboardForm.fullName.trim(), phone: onboardForm.phone.trim(), monthlyRent: Number(onboardForm.monthlyRent) || 0, securityDeposit: Number(onboardForm.securityDeposit) || Number(onboardForm.monthlyRent) || 0, moveInDate: onboardForm.moveInDate || todayISO(), status: "Active", rentDueDay: 5, electricityBill: 0, waterBill: 0, penaltyAmount: 0, unitType: onboardForm.unitType, waterType: onboardForm.waterType, waterMeterNo: onboardForm.waterMeterNo.trim(), powerType: onboardForm.powerType, powerMeterNo: onboardForm.powerMeterNo.trim() };
    const r = await apiPost<Tenant>("/api/tenants", payload);
    if (!r.ok || !r.data) { showToast(`❌ Onboarding failed: ${r.error}`); return; }
    setTenants(prev => [...prev, r.data!]);
    if (onboardForm.vacantUnitId) { await apiDelete(`/api/vacant-units?id=${onboardForm.vacantUnitId}`); setVacantUnits(prev => prev.filter(v => v.id !== onboardForm.vacantUnitId)); }
    showToast(`✅ ${r.data.fullName} onboarded into House ${r.data.houseNo} — Admin notified`);
    setOnboardForm({ ...EMPTY_ONBOARD, moveInDate: todayISO() });
    setShowOnboard(false);
    fetchAll();
    } finally { setOnboarding(false); }
  }
  function pickAvailableUnit(key: string) {
    if (!key) { setOnboardForm(f => ({ ...f, vacantUnitId: "", houseNo: "" })); return; }
    const [kind, id] = key.split(":");
    if (kind === "v") {
      const v = vacantUnits.find(x => x.id === id);
      if (v) setOnboardForm(f => ({ ...f, vacantUnitId: v.id, houseNo: v.houseNo, unitType: unitTypeOf(v), waterType: waterTypeOf(v), waterMeterNo: v.waterMeterNo || "", powerType: powerTypeOf(v), powerMeterNo: v.powerMeterNo || "", monthlyRent: v.monthlyRent ? String(v.monthlyRent) : f.monthlyRent }));
    } else {
      const t = tenants.find(x => x.id === id);
      if (t) setOnboardForm(f => ({ ...f, vacantUnitId: "", houseNo: t.houseNo, unitType: unitTypeOf(t), waterType: waterTypeOf(t), waterMeterNo: t.waterMeterNo || "", powerType: powerTypeOf(t), powerMeterNo: t.powerMeterNo || "", monthlyRent: t.monthlyRent ? String(t.monthlyRent) : f.monthlyRent }));
    }
  }

  /** Caretaker scoped edit: ONLY unit type + water/power (server enforces too). */
  function openUnitEdit(t: Tenant) {
    setUnitEditTenant(t);
    setUnitEditForm({ unitType: unitTypeOf(t), waterType: waterTypeOf(t), waterMeterNo: t.waterMeterNo || "", powerType: powerTypeOf(t), powerMeterNo: t.powerMeterNo || "" });
  }
  async function saveUnitEdit() {
    if (!unitEditTenant) return;
    const r = await apiPut<Tenant>("/api/tenants", { id: unitEditTenant.id, ...unitEditForm });
    if (r.ok && r.data) { setTenants(prev => prev.map(t => t.id === unitEditTenant.id ? r.data! : t)); showToast("✓ Unit details updated"); setUnitEditTenant(null); }
    else showToast(`❌ ${r.error}`);
  }

  /** Vacate workflow */
  /* ---------- Vacate / Give Notice (official acknowledgment workflow) ---------- */
  /** Default vacate date = the 5th of next month (or this month if the 5th is still ahead). */
  function defaultVacateDate() {
    const now = new Date();
    const thisMonth5 = new Date(now.getFullYear(), now.getMonth(), 5);
    const target = now.getDate() < 5 ? thisMonth5 : new Date(now.getFullYear(), now.getMonth() + 1, 5);
    return target.toISOString().slice(0, 10);
  }
  function ordinalDate(iso: string) {
    if (!iso) return "";
    const d = new Date(iso + "T00:00:00");
    if (isNaN(d.getTime())) return iso;
    const day = d.getDate(); const s2 = ["th", "st", "nd", "rd"], v = day % 100;
    const suffix = s2[(v - 20) % 10] || s2[v] || s2[0];
    return `${day}${suffix} ${d.toLocaleDateString("en-KE", { month: "short", year: "numeric" })}`;
  }
  /** Official acknowledgment message — exact wording with the tenant's plot, unit, date, deposit. */
  function buildVacateAckMessage(t: Tenant, dueDate: string) {
    return `Hello ${t.fullName}, ${settings.agencyName} confirms receipt of your vacating notice for ${t.plotName} - House ${t.houseNo}. Please ensure you vacate and hand over the keys latest by ${ordinalDate(dueDate)} before 2:00 PM. Upon inspection and clearance of any damages or pending utility/rent balances, your refundable security deposit of KSh ${Number(t.securityDeposit || 0).toLocaleString("en-KE")} will be processed within 30 days after vacating. Thank you — ${settings.agencyName} (Eldoret).`;
  }
  function openVacateNotice(t: Tenant) {
    const due = defaultVacateDate();
    setVacateNoticeTenant(t);
    setVacateNoticeForm({ via: "Message (WhatsApp/SMS)", noticeDate: todayISO(), dueDate: due, notes: "", ackMessage: buildVacateAckMessage(t, due) });
  }
  async function submitVacateNotice() {
    const t = vacateNoticeTenant;
    if (!t) return;
    if (!vacateNoticeForm.dueDate) { showToast("Choose the expected vacate date"); return; }
    if (!online) { showToast("Go online to log a vacate notice"); return; }
    setVacateBusy(true);
    const r = await apiPost<Tenant>("/api/tenants/vacate", { id: t.id, action: "log", vacateNoticeVia: vacateNoticeForm.via, vacateNoticeDate: vacateNoticeForm.noticeDate, vacateDueDate: vacateNoticeForm.dueDate, notes: vacateNoticeForm.notes, ackMessage: vacateNoticeForm.ackMessage });
    setVacateBusy(false);
    if (!r.ok || !r.data) { showToast(`❌ ${r.error}`); return; }
    setTenants(prev => prev.map(x => x.id === t.id ? r.data! : x));
    setVacateNoticeTenant(r.data);
    showToast(`🚪 Vacate notice logged — due ${ordinalDate(vacateNoticeForm.dueDate)} by 2:00 PM • ref ${r.data.vacateNoticeRef}`);
    loadNotifications();
    fetchAll();
  }
  async function markAckSent(t: Tenant) {
    const r = await apiPost<Tenant>("/api/tenants/vacate", { id: t.id, action: "ack-sent" });
    if (r.ok && r.data) { setTenants(prev => prev.map(x => x.id === t.id ? r.data! : x)); if (vacateNoticeTenant?.id === t.id) setVacateNoticeTenant(r.data); showToast("✓ Marked: notice confirmation sent"); }
  }
  /* ---------- Subscription renewal by pasted M-Pesa Till SMS ---------- */
  async function submitRenewalSms() {
    const text = renewSms.trim();
    if (!text) { showToast("Paste your M-Pesa confirmation SMS first"); return; }
    setRenewBusy(true);
    const r = await apiPost<any>("/api/agencies/renew", { text });
    setRenewBusy(false);
    const d: any = r.data || {};
    if (r.ok && d.outcome === "renewed") {
      setRenewResult({ outcome: "renewed", months: d.months, code: d.code, amount: d.amount });
      showToast(`✅ Renewed ${d.months} month(s) — subscription active`);
      setRenewSms(""); fetchAll();
    } else if (r.ok && d.outcome === "pending") {
      setRenewResult({ outcome: "pending", code: d.code, amount: d.amount, message: d.message });
      showToast("📨 Claim saved — the platform owner will confirm it");
      setRenewSms("");
    } else {
      setRenewResult({ outcome: "error", message: d.error || r.error || "Could not verify this SMS" });
      showToast(`❌ ${d.error || r.error || "Could not verify this SMS"}`);
    }
  }

  /* ---------- Bulk SMS paste & auto-match (Landlord + Admin) ---------- */
  async function autoMatchSms() {
    const text = smsPaste.trim();
    if (!text) { showToast("Paste one or more M-Pesa / bank SMS messages first"); return; }
    setSmsBusy(true);
    const r = await apiPost<any>("/api/payments/sms-verify", { text });
    setSmsBusy(false);
    if (!r.ok || !r.data) { showToast(`❌ ${r.error}`); return; }
    setSmsSummary(r.data);
    const { verified, mismatches, unmatched, alreadyVerified, noAmount, processed } = r.data;
    showToast(`📩 ${processed} SMS code${processed === 1 ? "" : "s"} read — ${verified} auto-confirmed, ${mismatches} mismatch, ${unmatched} unmatched${alreadyVerified ? `, ${alreadyVerified} already verified` : ""}${noAmount ? `, ${noAmount} no-amount` : ""}`);
    if (verified > 0) { fetchAll(); loadNotifications(); }
  }

  /** Landlord (Benedict Nyatangi) acknowledges a vacate notice — his only write action besides agreement approval. */
  async function landlordAckNotice(t: Tenant) {
    const logged = !!t.vacateNoticeRef && !!t.vacateDueDate;
    const msg = logged
      ? `Acknowledge receipt of the vacating notice for ${t.fullName} (House ${t.houseNo}, ${t.plotName})?

Deadline stays ${ordinalDate(t.vacateDueDate || "")} by 2:00 PM.`
      : `Log that ${t.fullName} (House ${t.houseNo}, ${t.plotName}) gave notice directly to you?

The deadline will default to the 5th of next month, latest by 2:00 PM, and Admin + Caretaker will be alerted to send the official WhatsApp confirmation.`;
    if (!confirm(msg)) return;
    const r = await apiPost<Tenant & { noticeGenerated?: boolean }>("/api/tenants/vacate", { id: t.id, action: "landlord-ack" });
    if (r.ok && r.data) {
      setTenants(prev => prev.map(x => x.id === t.id ? r.data! : x));
      showToast(r.data.noticeGenerated ? "✓ Notice received by Landlord — notice logged & Admin/Caretaker alerted" : "✓ Notice Received by Landlord recorded");
      loadNotifications(); fetchAll();
    } else showToast(`❌ ${r.error}`);
  }
  async function revertVacateNotice(t: Tenant) {
    if (!confirm(`Revert the vacate notice for ${t.fullName}? The tenant returns to Active.`)) return;
    const r = await apiPost<Tenant>("/api/tenants/vacate", { id: t.id, action: "revert-notice" });
    if (r.ok && r.data) { setTenants(prev => prev.map(x => x.id === t.id ? r.data! : x)); setVacateNoticeTenant(null); showToast("Vacate notice reverted — tenant Active"); fetchAll(); }
    else showToast(`❌ ${r.error}`);
  }
  function openVacateRequest(t: Tenant) { setVacateReqTenant(t); setVacateReqForm({ vacateDate: "", notes: "" }); }
  async function submitVacateRequest() {
    if (!vacateReqTenant) return;
    if (!vacateReqForm.vacateDate) { showToast("Enter the vacate date"); return; }
    const r = await apiPost<Tenant>("/api/tenants/vacate", { id: vacateReqTenant.id, action: "request", vacateDate: vacateReqForm.vacateDate, notes: vacateReqForm.notes });
    if (r.ok && r.data) { setTenants(prev => prev.map(t => t.id === vacateReqTenant.id ? r.data! : t)); showToast("🚪 Vacate request sent — Pending Admin approval. The unit stays occupied until approved."); setVacateReqTenant(null); loadNotifications(); }
    else showToast(`❌ ${r.error}`);
  }
  async function reviewVacate(t: Tenant, action: "approve" | "reject" | "cancel") {
    let note = "";
    if (action === "reject") { const n = prompt("Reason for NOT approving this vacate (sent to caretaker):", ""); if (n === null) return; note = n; }
    if (action === "approve" && !confirm(`Approve vacate for ${t.fullName} (House ${t.houseNo}, ${t.plotName})? The unit becomes VACANT and available for onboarding.`)) return;
    const r = await apiPost<Tenant>("/api/tenants/vacate", { id: t.id, action, note });
    if (r.ok && r.data) { setTenants(prev => prev.map(x => x.id === t.id ? r.data! : x)); showToast(action === "approve" ? "✅ Vacate approved — unit is now Vacant & listed under Vacant Units" : action === "reject" ? "❌ Vacate request rejected — caretaker notified" : "Request withdrawn"); loadNotifications(); fetchAll(); }
    else showToast(`❌ ${r.error}`);
  }


  /* Landlord view data */
  const landlordTenants = useMemo(() => landlordPlot === "all" ? tenants : tenants.filter(t => t.plotName === landlordPlot), [tenants, landlordPlot]);
  const landlordActive = useMemo(() => landlordTenants.filter(t => t.status === "Active"), [landlordTenants]);
  const landlordStats = useMemo(() => {
    const totalUnits = landlordTenants.length;
    const occupied = landlordActive.length;
    const vacant = Math.max(0, totalUnits - occupied);
    const expected = landlordActive.reduce((s, t) => s + tenantTotalDue(t, monthFilter), 0);
    const collected = payments.filter(p => (landlordPlot === "all" || p.plotName === landlordPlot) && p.forMonth === monthFilter).reduce((s, p) => s + p.amount, 0);
    const balance = Math.max(0, expected - collected);
    const rate = expected ? Math.round((collected / expected) * 100) : 0;
    const feePct = landlordPlot === "all" ? (settings.managementFeePercent ?? 10) : (plots.find(p => p.name === landlordPlot)?.managementFeePercent ?? settings.managementFeePercent ?? 10);
    const fee = Math.round(collected * (feePct / 100));
    const penalties = landlordActive.reduce((s, t) => s + penaltyFor(t, monthFilter, paidForTenant(t.id, monthFilter)), 0);
    const payout = Math.max(0, collected - fee);
    const payoutInfo = landlordPlot === "all"
      ? { bank: settings.landlordBank || "Equity Bank", paybill: settings.landlordPaybill || "247247", account: settings.landlordAccount || "407352", name: settings.landlordName || "Benedict Nyatangi", feePct }
      : (() => { const pl = plots.find(p => p.name === landlordPlot); return { bank: pl?.landlordBank || settings.landlordBank || "Equity Bank", paybill: pl?.landlordPaybill || settings.landlordPaybill || "247247", account: pl?.landlordAccount || settings.landlordAccount || "407352", name: pl?.landlordName || settings.landlordName || "Benedict Nyatangi", feePct }; })();
    return { totalUnits, occupied, vacant, expected, collected, balance, rate, fee, feePct, penalties, payout, payoutInfo };
  }, [landlordTenants, landlordActive, payments, monthFilter, landlordPlot, plots, settings]);
  const landlordUnitRows = useMemo(() => {
    return landlordTenants.map(t => {
      const paid = paidForTenant(t.id, monthFilter);
      const total = tenantTotalDue(t, monthFilter, paid);
      const st = paid === 0 ? "Unpaid" : paid < total ? "Partial" : paid === total ? "Paid" : "Overpaid";
      const latest = payments.filter(p => p.tenantId === t.id && p.forMonth === monthFilter).sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))[0];
      return { tenant: t, paid, total, balance: Math.max(0, total - paid), status: st as string, latestCode: latest?.txnCode || "—", latestReceipt: latest?.receiptCode || "—" };
    }).sort((a, b) => a.tenant.plotName.localeCompare(b.tenant.plotName) || a.tenant.houseNo.localeCompare(b.tenant.houseNo));
  }, [landlordTenants, payments, monthFilter]);

  // Money Collected tab data
  const activeMoneyPlot = roleMode.type === "landlord" ? landlordPlot : moneyPlot;
  const moneyTenants = useMemo(() => activeMoneyPlot === "all" ? tenants : tenants.filter(t => t.plotName === activeMoneyPlot), [tenants, activeMoneyPlot]);
  const moneyPayments = useMemo(() => payments.filter(p => (activeMoneyPlot === "all" || p.plotName === activeMoneyPlot) && p.forMonth === monthFilter), [payments, activeMoneyPlot, monthFilter]);
  const moneyRows = useMemo(() => {
    return moneyTenants.map(t => {
      const rows = payments.filter(p => p.tenantId === t.id && p.forMonth === monthFilter);
      const paid = rows.reduce((s, p) => s + p.amount, 0);
      const approved = rows.filter(p => isApproved(p)).reduce((s, p) => s + p.amount, 0);
      const pending = rows.filter(p => isAwaiting(p)).reduce((s, p) => s + p.amount, 0);
      const latest = rows.sort((a, b) => b.paymentDate.localeCompare(a.paymentDate))[0];
      const status = approved > 0 ? (approved >= tenantTotalDue(t, monthFilter, paid) ? "Approved" : "Partial") : (pending > 0 ? "Pending" : "Unpaid");
      return { tenant: t, paid, approved, pending, latest, status };
    }).filter(r => r.paid > 0).sort((a, b) => a.tenant.plotName.localeCompare(b.tenant.plotName) || a.tenant.houseNo.localeCompare(b.tenant.houseNo));
  }, [moneyTenants, payments, monthFilter]);
  const moneyTotals = useMemo(() => {
    const approved = moneyPayments.filter(p => isApproved(p)).reduce((s, p) => s + p.amount, 0);
    const pending = moneyPayments.filter(p => isAwaiting(p)).reduce((s, p) => s + p.amount, 0);
    const feePct = activeMoneyPlot === "all" ? (settings.managementFeePercent ?? 10) : (plots.find(p => p.name === activeMoneyPlot)?.managementFeePercent ?? settings.managementFeePercent ?? 10);
    const fee = Math.round(approved * (feePct / 100));
    const penalties = moneyTenants.reduce((s, t) => s + penaltyFor(t, monthFilter, paidForTenant(t.id, monthFilter)), 0);
    const payout = Math.max(0, approved - fee);
    const payoutInfo = activeMoneyPlot === "all"
      ? { bank: settings.landlordBank || "Equity Bank", paybill: settings.landlordPaybill || "247247", account: settings.landlordAccount || "407352", name: settings.landlordName || "Benedict Nyatangi" }
      : (() => { const pl = plots.find(p => p.name === activeMoneyPlot); return { bank: pl?.landlordBank || settings.landlordBank || "Equity Bank", paybill: pl?.landlordPaybill || settings.landlordPaybill || "247247", account: pl?.landlordAccount || settings.landlordAccount || "407352", name: pl?.landlordName || settings.landlordName || "Benedict Nyatangi" }; })();
    return { approved, pending, feePct, fee, penalties, payout, payoutInfo };
  }, [moneyPayments, moneyTenants, activeMoneyPlot, plots, settings, monthFilter]);

  const maxChart = Math.max(...last6.map(x => Math.max(x.total, x.expected)), 1);
  const isRestrictedRole = roleMode.type !== "admin";

  // PIN lock screen ONLY for Caretaker / Landlord role links. Admin / Manager view is password-free.
  if (!startupUnlocked && roleMode.type !== "admin") {
    const lockTitle = roleMode.type === "caretaker" ? `Caretaker: ${roleMode.plot || ""}` : roleMode.type === "landlord" ? "Landlord Portal" : "Admin Access";
    const lockSub = roleMode.type === "caretaker" ? "Enter your 4-digit PIN to open this plot's isolated view." : roleMode.type === "landlord" ? "Enter your 4-digit PIN to view the landlord statement." : "Enter your 4-digit Admin PIN to open the full system.";
    return (
      <div className="min-h-screen bg-[#0F3D2E] flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl max-w-sm w-full p-8 shadow-2xl text-center">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-[#0F3D2E] flex items-center justify-center text-3xl">🔒</div>
          <h1 className="font-extrabold text-xl text-[#0F3D2E] mt-4">{settings.agencyName}</h1>
          <p className="text-xs text-slate-500 mt-1">{settings.location} • {settings.managerName}</p>
          <div className="mt-4 inline-block bg-amber-100 text-amber-800 text-xs font-bold px-3 py-1.5 rounded-full">{lockTitle}</div>
          <p className="text-sm text-slate-600 mt-3">{lockSub}</p>
          <input type="password" inputMode="numeric" maxLength={4} value={startupPin} onChange={e => setStartupPin(e.target.value.replace(/\D/g, "").slice(0, 4))} onKeyDown={e => e.key === "Enter" && submitStartupPin()} placeholder="••••" className="mt-4 w-full border-2 border-slate-300 rounded-xl px-4 py-3.5 text-center text-2xl font-extrabold tracking-[0.5em] outline-none focus:border-amber-500" autoFocus />
          {startupPinError && <p className="text-xs text-red-600 font-bold mt-2">{startupPinError}</p>}
          <button onClick={submitStartupPin} className="w-full mt-4 bg-[#0F3D2E] text-white font-extrabold py-3.5 rounded-xl">Unlock</button>
          <p className="text-[11px] text-slate-400 mt-3">Default PIN is 1234 — change it in Backup & Settings (Admin).</p>
          {loading && <p className="text-xs text-slate-400 mt-2">Loading secure data...</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen relative">
      {/* Watermark across all views */}
      <div className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center overflow-hidden no-print" aria-hidden="true">
        <img src={logoSrc} alt="" style={{ opacity: 0.07 }} className="max-w-[70vw] max-h-[70vh] w-[50vw] h-[50vw] object-contain select-none" />
      </div>
      {/* Notifications drawer */}
      {showNotifs && (
        <div className="fixed inset-0 z-[9990]" onClick={() => setShowNotifs(false)}>
          <div className="absolute right-3 top-20 w-[min(94vw,420px)] max-h-[75vh] overflow-y-auto bg-white rounded-2xl shadow-2xl border border-slate-200" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white rounded-t-2xl">
              <div><div className="font-extrabold text-slate-900">🔔 Notifications</div><div className="text-[11px] text-slate-500">{roleMode.type === "caretaker" ? `Caretaker inbox — ${roleMode.plot}` : roleMode.type === "landlord" ? "Landlord inbox" : "Admin inbox — caretaker entries & approvals"} • {notifUnread} unread</div></div>
              <div className="flex gap-1.5">
                <button onClick={markAllNotifsRead} className="text-[11px] font-bold bg-slate-100 px-2.5 py-1.5 rounded-lg">Mark all read</button>
                <button onClick={() => setShowNotifs(false)} className="w-7 h-7 rounded-full bg-slate-100 font-bold">×</button>
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {notifs.map(n => (
                <div key={n.id} className={`p-3 flex gap-3 ${n.status === "unread" ? "bg-amber-50/60" : ""}`}>
                  <div className={`w-2 h-2 rounded-full mt-2 shrink-0 ${n.status === "unread" ? "bg-amber-500" : "bg-slate-200"}`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold text-slate-900 leading-snug">{n.title}</div>
                    <div className="text-xs text-slate-600 mt-0.5">{n.message}</div>
                    <div className="text-[10px] text-slate-400 mt-1">{new Date(n.createdAt).toLocaleString("en-KE", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{n.plotName ? ` • ${n.plotName}` : ""}</div>
                    <div className="flex gap-1.5 mt-1.5 flex-wrap">
                      {n.status === "unread" && <button onClick={() => markNotifRead(n.id)} className="text-[10px] font-bold bg-slate-100 px-2 py-1 rounded-lg">Mark read</button>}
                      {roleMode.type === "admin" && n.type === "payment_pending" && n.paymentId && <button onClick={() => { setActiveTab("approvals"); setShowNotifs(false); markNotifRead(n.id); }} className="text-[10px] font-extrabold bg-emerald-600 text-white px-2 py-1 rounded-lg">Review & approve →</button>}
                      {n.phone && <a href={waLink(n.phone, `Hello ${n.tenantName}, regarding your payment${n.amount ? ` of ${fmt(n.amount)}` : ""} for House ${n.houseNo}, ${n.plotName}: ${n.title.replace(/^[^\w]+/, "")}. — ${settings.agencyName}`)} target="_blank" rel="noreferrer" className="text-[10px] font-bold bg-green-500 text-white px-2 py-1 rounded-lg">💬 WhatsApp tenant</a>}
                    </div>
                  </div>
                </div>
              ))}
              {notifs.length === 0 && <div className="p-8 text-center text-sm text-slate-400">No notifications yet</div>}
            </div>
          </div>
        </div>
      )}

      {/* Renewal details modal */}
      {showRenewal && agencyMeta && (
        <div className="fixed inset-0 bg-black/70 z-[9999] flex items-start justify-center overflow-y-auto p-3 sm:p-6" onClick={() => setShowRenewal(false)}>
          <div className="bg-white rounded-2xl max-w-md w-full my-4 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b border-emerald-100 bg-emerald-50 rounded-t-2xl flex items-start justify-between gap-2">
              <div>
                <h3 className="font-extrabold text-lg text-emerald-900">💳 Renewal details</h3>
                <p className="text-xs text-slate-600 mt-0.5">{agencyMeta.name} • {agencyMeta.planLabel}</p>
              </div>
              <button onClick={() => setShowRenewal(false)} className="w-8 h-8 rounded-full bg-white font-bold">×</button>
            </div>
            <div className="p-4 space-y-2 text-sm">
              <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>Status</span><b className={agencyMeta.writable ? "text-emerald-700" : "text-red-600"}>{agencyMeta.status.toUpperCase()}</b></div>
              <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>{agencyMeta.status === "trial" ? "Trial ends" : "Current period ends"}</span><b>{new Date((agencyMeta.status === "trial" ? agencyMeta.trialEndsAt : agencyMeta.periodEnd) || Date.now()).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" })}</b></div>
              <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>Days remaining</span><b>{Math.max(0, agencyMeta.daysLeft)}</b></div>
              <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>Monthly subscription</span><b>KSh {agencyMeta.monthlyFeeKes.toLocaleString("en-KE")} / month</b></div>
              <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>Units</span><b>{agencyMeta.units}{agencyMeta.unitLimit ? ` / ${agencyMeta.unitLimit}` : " / ∞"}</b></div>
              <div className="bg-[#0F3D2E] text-white p-3 rounded-xl text-xs">
                <div className="font-extrabold">Pay via M-Pesa</div>
                <div>Safaricom M-Pesa <b>Buy Goods</b> — Till Number <b>9597373</b> (Till Name: <b>Beavon Atambo</b>)</div>
                <div className="text-emerald-200 mt-1">Pay via M-Pesa Buy Goods — Till Number: 9597373 (Till Name: Beavon Atambo), then send your M-Pesa confirmation code to activate/renew. Paste it below to auto-renew instantly.</div>
              </div>
              <div className="border-2 border-emerald-400 rounded-xl p-3 bg-emerald-50/40">
                <div className="font-extrabold text-emerald-900 text-sm">📲 Paste M-Pesa Confirmation SMS to Auto-Renew</div>
                <div className="text-[11px] text-slate-600 mt-0.5">Till Number: <b>9597373</b> — Till Name: <b>Beavon Atambo</b>. Paste the SMS you received after paying; your workspace renews instantly.</div>
                <textarea value={renewSms} onChange={e => { setRenewSms(e.target.value); setRenewResult(null); }} placeholder="e.g. QK7X9P2M4N Confirmed. Ksh3,500.00 received from MERCY CHEBET 0711222333 on 7/1/27 at 9:12 AM. New M-PESA balance is Ksh..." className="mt-2 w-full border border-slate-300 rounded-xl px-3 py-2 text-sm min-h-[80px] font-mono outline-none focus:border-emerald-500 bg-white" />
                <button disabled={renewBusy} onClick={submitRenewalSms} className="mt-2 w-full bg-emerald-600 text-white font-extrabold py-3 rounded-xl text-sm disabled:opacity-60">{renewBusy ? "Verifying…" : "✅ Verify & Auto-Renew"}</button>
                {renewResult && (
                  <div className={`mt-2 rounded-xl p-2.5 text-[11px] font-semibold ${renewResult.outcome === "renewed" ? "bg-emerald-100 text-emerald-900 border border-emerald-300" : renewResult.outcome === "pending" ? "bg-amber-100 text-amber-900 border border-amber-300" : "bg-red-100 text-red-800 border border-red-300"}`}>
                    {renewResult.outcome === "renewed" && <>✅ Renewed {renewResult.months} month(s) — code {renewResult.code} ({fmt(Number(renewResult.amount || 0))}). Your subscription is active.</>}
                    {renewResult.outcome === "pending" && <>📨 Claim saved for code {renewResult.code}. {renewResult.message || "The platform owner will confirm it, or it auto-approves when the Till SMS arrives."}</>}
                    {renewResult.outcome === "error" && <>❌ {renewResult.message}</>}
                    {renewResult.outcome !== "renewed" && <div className="text-[10px] font-normal text-slate-500 mt-1">Codes already redeemed by another agency are rejected automatically.</div>}
                  </div>
                )}
              </div>
              {agencyMeta.isPrimary
                ? <a href="/platform" className="block text-center bg-amber-500 text-[#0F3D2E] font-extrabold py-3 rounded-xl">👑 Open Platform billing</a>
                : <a href="/login" className="block text-center bg-amber-500 text-[#0F3D2E] font-extrabold py-3 rounded-xl">Contact / switch workspace</a>}
              <p className="text-[11px] text-slate-500 text-center">Your data stays intact even if the trial lapses — write actions resume automatically once renewed or extended by the platform owner.</p>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[10000] bg-slate-900 text-white px-5 py-3 rounded-xl shadow-2xl text-sm font-medium flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
          {toast}
        </div>
      )}

      {/* Header */}
      <header className="bg-[#0F3D2E] text-white sticky top-0 z-30 shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4">
          <div className="flex flex-col lg:flex-row lg:items-center gap-4 justify-between">
            <div className="flex items-start gap-4">
              <img src={logoSrc} alt="Agency Logo" className="w-14 h-14 rounded-2xl object-cover bg-black shrink-0 ring-2 ring-amber-400" />
              <div>
                <h1 className="text-lg sm:text-xl font-extrabold leading-tight tracking-tight">{settings.agencyName}</h1>
                <p className="text-emerald-200 text-xs sm:text-sm mt-0.5">{settings.location} • Manager: {settings.managerName} • {settings.phone}</p>
                <p className="text-amber-300 text-[11px] sm:text-xs font-bold mt-1">🏦 {settings.paybillBank || "HFCB"} Paybill {settings.paybillNumber || "100400"} • Account: {settings.paybillAccount || "Benom"} • Name: {settings.paybillName || "Benom Enterprises"}</p>
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full ${online ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30" : "bg-amber-500/20 text-amber-200 border border-amber-400/30"}`}>
                    <span className={`w-2 h-2 rounded-full ${online ? "bg-emerald-400" : "bg-amber-400"} animate-pulse`} />
                    {online ? "Online — Auto-sync ON" : "Offline Mode — Changes saved locally"}
                  </span>
                  {pending.length > 0 && (
                    <button onClick={syncPending} className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white text-[#0F3D2E] hover:bg-amber-100">
                      {syncing ? "Syncing..." : `${pending.length} pending — Sync Now`}
                    </button>
                  )}
                  <button onClick={() => { setShowNotifs(v => !v); if (!showNotifs) loadNotifications(); }} className={`relative inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full border ${notifUnread ? "bg-amber-500 text-[#0F3D2E] border-amber-400" : "bg-white/10 text-emerald-100 border-white/20"}`} title="Notifications">
                    🔔 {notifUnread ? `${notifUnread} new` : "Notifications"}
                  </button>
                  <span className="text-[11px] text-emerald-300/80 hidden sm:inline">Offline-ready • Data auto-saves to this device + cloud</span>
                </div>
              </div>
            </div>
            {!isRestrictedRole && (
              <div className="flex flex-wrap gap-2">
                <button onClick={() => setActiveTab("tenants")} className="bg-amber-500 hover:bg-amber-400 text-[#0F3D2E] font-bold text-sm px-4 py-2.5 rounded-xl">+ Add Tenant</button>
                <button onClick={() => setActiveTab("payments")} className="bg-white hover:bg-emerald-50 text-[#0F3D2E] font-bold text-sm px-4 py-2.5 rounded-xl">Record Payment</button>
                <button onClick={() => { setActiveTab("overview"); setTimeout(() => document.getElementById("reminders-card")?.scrollIntoView({ behavior: "smooth" }), 100); }} className="bg-orange-500 hover:bg-orange-400 text-white font-bold text-sm px-4 py-2.5 rounded-xl">⏰ Reminders ({reminderList.length})</button>
                <button onClick={() => setActiveTab("approvals")} className={`font-bold text-sm px-4 py-2.5 rounded-xl ${payments.some(p => isAwaiting(p)) ? "bg-emerald-400 text-[#0F3D2E] animate-pulse" : "bg-white/10 text-white border border-white/20"}`}>✅ Approvals ({payments.filter(p => isAwaiting(p)).length})</button>
                <select onChange={e => { const v = e.target.value; if (!v) return; if (v === "landlord") setActiveTab("landlord"); else if (v.startsWith("caretaker:")) { const plot = v.slice(10); setUnlockedCaretakers(prev => ({ ...prev, [plot]: true })); setActiveTab(v); } e.currentTarget.value = ""; }} defaultValue="" className="bg-white/10 text-white font-semibold text-sm px-3 py-2.5 rounded-xl border border-white/20 outline-none" title="Admin: open any view instantly (no PIN)">
                  <option value="" className="text-slate-900">👁 Open view as…</option>
                  <option value="landlord" className="text-slate-900">👑 Landlord View</option>
                  {uniquePlots.map(pn => <option key={pn} value={`caretaker:${pn}`} className="text-slate-900">🧑‍🔧 Caretaker: {pn}</option>)}
                </select>
                {agencyMeta && (
                <span className="bg-white/10 text-white font-semibold text-sm px-3 py-2.5 rounded-xl border border-white/20 max-w-[240px] truncate" title="Your workspace — switching is disabled for privacy">
                  🏢 {agencyMeta.name} · {agencyMeta.planLabel}
                </span>
              )}
              {agencyMeta?.isPrimary && (
                <a href="/platform" className="bg-amber-400 hover:bg-amber-300 text-[#0F3D2E] font-extrabold text-sm px-4 py-2.5 rounded-xl" title="SaaS billing & subscription metadata only">👑 Platform</a>
              )}
              <button onClick={() => setActiveTab("backup")} className="bg-white/10 hover:bg-white/20 text-white font-semibold text-sm px-4 py-2.5 rounded-xl border border-white/20">✏️ Edit Agency Info</button>
                <button onClick={fetchAll} className="bg-white/10 hover:bg-white/20 text-white font-semibold text-sm px-4 py-2.5 rounded-xl border border-white/20">↻ Refresh</button>
              </div>
            )}
            {isRestrictedRole && (
              <div className="bg-white/10 border border-white/20 rounded-xl px-4 py-2.5 text-xs font-bold text-amber-200">
                {roleMode.type === "caretaker" ? `🧑‍🔧 Caretaker View — ${roleMode.plot}` : "👑 Landlord View"} • Restricted access • No navigation
              </div>
            )}
          </div>

          {/* Filters bar (hidden for restricted roles) */}
          {!isRestrictedRole && (
          <div className="mt-4 bg-white/10 backdrop-blur rounded-2xl p-3 flex flex-col md:flex-row gap-3 border border-white/10">
            <div className="flex-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">Plot Filter</label>
              <select value={plotFilter} onChange={e => setPlotFilter(e.target.value)} className="mt-1 w-full bg-white text-slate-900 rounded-xl px-3 py-2.5 text-sm font-semibold outline-none">
                <option value="all">All Plots ({uniquePlots.length})</option>
                {uniquePlots.map(name => <option key={name} value={name}>{name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">Billing Month</label>
              <input type="month" value={monthFilter} onChange={e => setMonthFilter(e.target.value)} className="mt-1 w-full bg-white text-slate-900 rounded-xl px-3 py-2.5 text-sm font-semibold outline-none" />
            </div>
            <div className="flex items-end gap-2">
              <div className="text-xs text-emerald-100 leading-tight">
                <div className="font-bold text-white">{monthLabel(monthFilter)}</div>
                <div>{kpis.activeCount} active units • {kpis.totalPlots} plots</div>
              </div>
            </div>
          </div>
          )}
          {!isRestrictedRole && (
          <div className="mt-2 bg-white/10 backdrop-blur rounded-2xl p-3 border border-white/10">
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[140px] flex-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">Unit Type</label>
                <select value={unitTypeFilter} onChange={e => setUnitTypeFilter(e.target.value)} className="mt-1 w-full bg-white text-slate-900 rounded-xl px-3 py-2 text-sm font-semibold outline-none">
                  <option value="all">All types</option>
                  {UNIT_TYPES.map(ut => <option key={ut} value={ut}>{unitTypeIcon(ut)} {ut} ({tenants.filter(t => unitTypeOf(t) === ut && (plotFilter === "all" || t.plotName === plotFilter)).length})</option>)}
                </select>
              </div>
              <div className="min-w-[130px]">
                <label className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">Caretaker Room</label>
                <select value={caretakerFilter} onChange={e => setCaretakerFilter(e.target.value)} className="mt-1 w-full bg-white text-slate-900 rounded-xl px-3 py-2 text-sm font-semibold outline-none">
                  <option value="all">Any</option><option value="yes">🧑‍🔧 Available</option><option value="no">None</option>
                </select>
              </div>
              <div className="min-w-[120px]">
                <label className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">💧 Water</label>
                <select value={waterFilter} onChange={e => setWaterFilter(e.target.value)} className="mt-1 w-full bg-white text-slate-900 rounded-xl px-3 py-2 text-sm font-semibold outline-none">
                  <option value="all">Any</option>{METER_TYPES.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div className="min-w-[120px]">
                <label className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">⚡ Power</label>
                <select value={powerFilter} onChange={e => setPowerFilter(e.target.value)} className="mt-1 w-full bg-white text-slate-900 rounded-xl px-3 py-2 text-sm font-semibold outline-none">
                  <option value="all">Any</option>{METER_TYPES.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div className="min-w-[110px]">
                <label className="text-[11px] font-bold uppercase tracking-wider text-emerald-200">House</label>
                <input value={houseFilter} onChange={e => setHouseFilter(e.target.value)} placeholder="e.g. 4 / A1" className="mt-1 w-full bg-white text-slate-900 rounded-xl px-3 py-2 text-sm font-semibold outline-none" />
              </div>
              {unitFiltersActive && <button onClick={clearUnitFilters} className="bg-amber-500 text-[#0F3D2E] font-bold text-xs px-3 py-2.5 rounded-xl">✕ Clear ({activeTenants.length} match)</button>}
            </div>
          </div>
          )}
        </div>
      </header>

      {/* Tabs */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 mt-6 relative">
        {isRestrictedRole && roleMode.type === "landlord" && (
          <div className="flex gap-2 overflow-x-auto pb-2">
            {([
              { id: "landlord", label: "👑 Landlord View", desc: "Read-only portal" },
              { id: "money", label: "💵 Money Collected", desc: `${fmt(moneyTotals.approved)} approved` },
              { id: "agreements", label: "📝 Agreements", desc: "View • sign • download" },
              { id: "approved", label: "✅ Approved", desc: "One-tap landlord approvals" },
            ] as { id: Tab; label: string; desc: string }[]).map(t => (
              <button key={t.id} onClick={() => setActiveTab(t.id)} className={`shrink-0 text-left px-4 py-3 rounded-2xl border-2 transition ${activeTab === t.id ? "bg-[#0F3D2E] text-white border-[#0F3D2E] shadow-lg" : "bg-white text-slate-700 border-slate-200 hover:border-emerald-300"}`}>
                <div className="font-bold text-sm">{t.label}</div>
                <div className={`text-[11px] ${activeTab === t.id ? "text-emerald-200" : "text-slate-500"}`}>{t.desc}</div>
              </button>
            ))}
          </div>
        )}
        {!isRestrictedRole && (
        <div className="flex gap-2 overflow-x-auto pb-2">
          {([
            { id: "overview", label: "📊 Overview", desc: "KPIs & Reports" },
            { id: "tenants", label: "🏠 Tenants & Units", desc: `${tenants.length} records` },
            { id: "payments", label: "💰 Payments Ledger", desc: `${payments.length} transactions` },
            { id: "codes", label: "🧾 Codes Register", desc: `${payments.filter(p => p.txnCode).length} codes` },
            { id: "approvals", label: "✅ Approvals", desc: `${payments.filter(p => isAwaiting(p)).length + tenants.filter(t => t.vacateRequestStatus === "Pending Approval").length} pending` },
            { id: "money", label: "💵 Money Collected", desc: `${fmt(moneyTotals.approved)} approved` },
            { id: "vacant", label: "🏚️ Vacant Units", desc: `${vacantUnits.length} vacant` },
            { id: "agreements", label: "📝 Agreements", desc: "Tenancy agreements & signing" },
            { id: "approved", label: "✅ Approved", desc: "Landlord sign-off queue" },
            { id: "plots", label: "🏢 Plots", desc: `${plots.length} plots` },
            { id: "landlord", label: "👑 Landlord View", desc: "Read-only portal" },
            { id: "backup", label: "⚙️ Backup & Settings", desc: "Export / Import" },
          ] as { id: Tab; label: string; desc: string }[]).map(t => (
            <button key={t.id} onClick={() => setActiveTab(t.id)} className={`shrink-0 text-left px-4 py-3 rounded-2xl border-2 transition ${activeTab === t.id ? "bg-[#0F3D2E] text-white border-[#0F3D2E] shadow-lg" : "bg-white text-slate-700 border-slate-200 hover:border-emerald-300"}`}>
              <div className="font-bold text-sm">{t.label}</div>
              <div className={`text-[11px] ${activeTab === t.id ? "text-emerald-200" : "text-slate-500"}`}>{t.desc}</div>
            </button>
          ))}
          {uniquePlots.map(plotName => (
            <button key={`caretaker-${plotName}`} onClick={() => handleCaretakerTab(plotName)} className={`shrink-0 text-left px-4 py-3 rounded-2xl border-2 transition ${activeTab === `caretaker:${plotName}` ? "bg-amber-500 text-[#0F3D2E] border-amber-500 shadow-lg" : "bg-amber-50 text-amber-900 border-amber-200 hover:border-amber-400"}`}>
              <div className="font-bold text-sm">🧑‍🔧 Caretaker: {plotName}</div>
              <div className={`text-[11px] ${activeTab === `caretaker:${plotName}` ? "text-amber-900" : "text-amber-600"}`}>{tenants.filter(t => t.plotName === plotName).length} units • PIN protected</div>
            </button>
          ))}
        </div>
        )}

        {!isRestrictedRole && showGuide && (
          <div className="mt-3 bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row gap-3 items-start">
            <div className="flex-1">
              <div className="font-extrabold text-amber-900 text-sm">🔑 You have full edit mandate — start using it now</div>
              <div className="text-xs text-amber-800 mt-1 leading-relaxed">
                <b>1.</b> Edit agency info in <b>Backup & Settings</b> (name, manager, phone, location) — updates header & receipts instantly. &nbsp;
                <b>2.</b> Add your <b>Plots</b> in Plots tab (or type a new plot name when adding a tenant). &nbsp;
                <b>3.</b> Register <b>Tenants</b> with rent & deposit. &nbsp;
                <b>4.</b> Record <b>Payments</b> (paste M-Pesa SMS to auto-fill). &nbsp;
                <b>5.</b> When a client pays in full, <b>💬 Full-Payment Message</b> auto-generates — copy, WhatsApp or SMS it instantly. &nbsp;
                <b>6.</b> Edit or delete <b>any</b> record anytime — KPIs auto-update. Works offline too.
              </div>
            </div>
            <div className="flex gap-2 shrink-0">
              <button onClick={() => setActiveTab("backup")} className="bg-[#0F3D2E] text-white text-xs font-bold px-3 py-2 rounded-lg">Edit Agency Info</button>
              <button onClick={() => setShowGuide(false)} className="bg-white border border-amber-300 text-amber-800 text-xs font-bold px-3 py-2 rounded-lg">Dismiss</button>
            </div>
          </div>
        )}

        {/* KPI Cards (Admin only) */}
        {!isRestrictedRole && (
        <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 mt-4">
          {[
            { label: "Active Units", value: String(kpis.activeCount), sub: `${kpis.totalPlots} plots tracked`, icon: "🏠", color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
            { label: "Expected (Rent+Bills)", value: fmt(kpis.expected), sub: `${monthLabel(monthFilter)} • Rent ${fmt(kpis.rentOnly)} + Bills ${fmt(kpis.billsTotal)}${kpis.penaltiesTotal ? ` + Penalty ${fmt(kpis.penaltiesTotal)}` : ""}`, icon: "🧾", color: "bg-amber-50 text-amber-700 border-amber-200" },
            { label: "Collected", value: fmt(kpis.collectedMonth), sub: `${kpis.txnCount} transactions`, icon: "✅", color: "bg-green-50 text-green-700 border-green-200" },
            { label: "Balance Due", value: fmt(kpis.balance), sub: `${kpis.collectionRate}% collected`, icon: "⏳", color: "bg-red-50 text-red-700 border-red-200" },
            { label: "Overdue Tenants", value: String(kpis.overdue), sub: "past due date & unpaid", icon: "⚠️", color: "bg-orange-50 text-orange-700 border-orange-200" },
            { label: "Total All Time", value: fmt(kpis.totalAll), sub: "all plots • all months", icon: "💰", color: "bg-slate-900 text-white border-slate-900" },
          ].map(card => (
            <div key={card.label} className={`rounded-2xl border p-4 ${card.color}`}>
              <div className="flex justify-between items-start">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider opacity-70">{card.label}</div>
                  <div className="text-lg sm:text-xl font-extrabold mt-1 leading-none">{card.value}</div>
                  <div className="text-[11px] opacity-70 mt-1">{card.sub}</div>
                </div>
                <span className="text-xl">{card.icon}</span>
              </div>
              {card.label === "Balance Due" && (
                <div className="mt-3 h-1.5 bg-black/10 rounded-full overflow-hidden">
                  <div className="h-full bg-red-500 rounded-full" style={{ width: `${kpis.collectionRate}%` }} />
                </div>
              )}
            </div>
          ))}
        </div>
        )}

        {/* Subscription status — per agency plan, usage and renewal */}
        {agencyMeta && (
          agencyMeta.writable ? (
            agencyMeta.status === "trial" && !agencyMeta.isPrimary ? (
              /* ---- Trial countdown banner ---- */
              <div className="mt-3 bg-amber-50 border-2 border-amber-400 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="text-2xl">⏳</div>
                  <div>
                    <div className="font-extrabold text-amber-900 text-sm">
                      1-Month Free Trial: <span className="text-amber-700">{Math.max(0, agencyMeta.daysLeft)} day{agencyMeta.daysLeft === 1 ? "" : "s"} remaining</span> — Renew anytime via M-Pesa
                    </div>
                    <div className="text-[11px] text-amber-800">
                      {agencyMeta.planLabel} plan • full access until{" "}
                      <b>{new Date(agencyMeta.trialEndsAt || Date.now()).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" })}</b>
                      {" "}• then KSh {agencyMeta.monthlyFeeKes.toLocaleString("en-KE")}/month • Pay via M-Pesa Buy Goods — Till Number: 9597373 (Till Name: Beavon Atambo)
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <div className="h-2 w-24 bg-amber-200 rounded-full overflow-hidden" title={`${agencyMeta.daysLeft} of 30 days left`}>
                    <div className="h-full bg-amber-500" style={{ width: `${Math.min(100, Math.max(0, (agencyMeta.daysLeft / 30) * 100))}%` }} />
                  </div>
                  <button onClick={() => setShowRenewal(true)} className="font-extrabold bg-[#0F3D2E] text-white px-3 py-2 rounded-xl text-[11px]">View renewal details</button>
                </div>
              </div>
            ) : (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
              <span className={`font-extrabold px-2.5 py-1 rounded-full border ${agencyMeta.status === "active" ? "bg-emerald-50 text-emerald-800 border-emerald-200" : agencyMeta.status === "trial" ? "bg-sky-50 text-sky-800 border-sky-200" : "bg-amber-50 text-amber-800 border-amber-300"}`}>
                {agencyMeta.isPrimary ? "👑 Platform Owner workspace" : `${agencyMeta.planLabel} plan • ${agencyMeta.status.toUpperCase()}`} • {agencyMeta.daysLeft > 0 ? `${agencyMeta.daysLeft} days left` : "—"}
              </span>
              <span className={`font-bold px-2.5 py-1 rounded-full border ${agencyMeta.unitLimit && agencyMeta.units >= agencyMeta.unitLimit ? "bg-red-50 text-red-700 border-red-300" : "bg-slate-50 text-slate-700 border-slate-200"}`}>
                {agencyMeta.units}{agencyMeta.unitLimit ? ` / ${agencyMeta.unitLimit}` : " / ∞"} units used
              </span>
              {agencyMeta.unitLimit > 0 && agencyMeta.units >= agencyMeta.unitLimit && <span className="font-extrabold text-red-700">Unit limit reached — upgrade to add more tenants.</span>}
              {agencyMeta.isPrimary && <a href="/platform" className="font-extrabold bg-[#0F3D2E] text-white px-2.5 py-1 rounded-full">👑 Platform billing</a>}
              {!agencyMeta.isPrimary && <><button onClick={() => setShowRenewal(true)} className="font-bold bg-white border border-slate-200 px-2.5 py-1 rounded-full">Renewal details</button><a href="/login" className="font-bold bg-white border border-slate-200 px-2.5 py-1 rounded-full">Workspace / billing</a></>}
            </div>
            )
          ) : (
            <div className="mt-3 bg-red-50 border-2 border-red-400 rounded-2xl p-4">
              <div className="font-extrabold text-red-800">🔒 Subscription {agencyMeta.status === "suspended" ? "suspended" : "expired"} — changes are locked</div>
              <p className="text-xs text-red-700 mt-1">Renew to unlock adding tenants, payments, agreements and all write actions. Your data is safe and remains viewable. {agencyMeta.isPrimary ? "Use the Platform Owner billing screen." : "Contact Ambua Nest Realty to renew."}</p>
              <div className="flex flex-wrap gap-2 mt-2 text-[11px]">
                <span className="font-bold bg-white border border-red-200 rounded-lg px-2 py-1">Monthly fee: KSh {agencyMeta.monthlyFeeKes.toLocaleString("en-KE")}</span>
                <span className="font-bold bg-white border border-red-200 rounded-lg px-2 py-1">M-Pesa Buy Goods — Till: 9597373 (Beavon Atambo)</span>
                {agencyMeta.isPrimary ? <a href="/platform" className="font-extrabold bg-[#0F3D2E] text-white px-3 py-1 rounded-lg">Open billing →</a> : <button onClick={() => setShowRenewal(true)} className="font-extrabold bg-[#0F3D2E] text-white px-3 py-1 rounded-lg">View renewal details →</button>}
              </div>
              <div className="mt-3 border-2 border-red-300 rounded-xl p-3 bg-white">
                <div className="text-xs font-extrabold text-slate-900">📲 Paste M-Pesa Confirmation SMS to Auto-Renew</div>
                <div className="text-[11px] text-slate-600">Pay via M-Pesa Buy Goods — Till Number: <b>9597373</b> (Till Name: <b>Beavon Atambo</b>), then send your M-Pesa confirmation code to activate/renew.</div>
                <textarea value={renewSms} onChange={e => { setRenewSms(e.target.value); setRenewResult(null); }} placeholder="Paste the full M-Pesa SMS here…" className="mt-2 w-full border border-slate-300 rounded-xl px-3 py-2 text-sm min-h-[70px] font-mono outline-none bg-white" />
                <button disabled={renewBusy} onClick={submitRenewalSms} className="mt-2 bg-emerald-600 text-white font-extrabold px-4 py-2.5 rounded-xl text-sm disabled:opacity-60">{renewBusy ? "Verifying…" : "✅ Verify & Auto-Renew"}</button>
                {renewResult && <div className={`mt-2 rounded-xl p-2 text-[11px] font-semibold ${renewResult.outcome === "renewed" ? "bg-emerald-100 text-emerald-900" : renewResult.outcome === "pending" ? "bg-amber-100 text-amber-900" : "bg-red-100 text-red-800"}`}>
                  {renewResult.outcome === "renewed" && <>✅ Renewed {renewResult.months} month(s) — code {renewResult.code}. Subscription active.</>}
                  {renewResult.outcome === "pending" && <>📨 Claim saved for {renewResult.code} — awaiting platform-owner confirmation.</>}
                  {renewResult.outcome === "error" && <>❌ {renewResult.message}</>}
                </div>}
              </div>
            </div>
          )
        )}

        {loading && <div className="text-center py-8 text-slate-500 text-sm">Loading data...</div>}

        {/* OVERVIEW TAB */}
        {activeTab === "overview" && (
          <div className="grid lg:grid-cols-3 gap-4 mt-4 pb-10">
            <div className="lg:col-span-2 space-y-4">
              {/* Chart */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <div className="flex justify-between items-center mb-4">
                  <h3 className="font-extrabold text-slate-900">Collection Trend — Last 6 Months</h3>
                  <span className="text-xs bg-emerald-50 text-emerald-700 font-bold px-2 py-1 rounded-full">{plotFilter === "all" ? "All Plots" : plotFilter}</span>
                </div>
                <div className="flex items-end gap-2 sm:gap-3 h-44">
                  {last6.map(x => (
                    <div key={x.ym} className="flex-1 flex flex-col items-center gap-2">
                      <div className="text-[10px] font-bold text-slate-700">{fmt(x.total)}</div>
                      <div className="w-full bg-slate-100 rounded-t-xl relative flex items-end" style={{ height: "120px" }}>
                        <div className="absolute bottom-0 w-full bg-emerald-600 rounded-t-xl transition-all" style={{ height: `${Math.max(4, (x.total / maxChart) * 100)}%` }} />
                        {x.expected > 0 && <div className="absolute w-full border-t-2 border-dashed border-amber-500" style={{ bottom: `${(x.expected / maxChart) * 100}%` }} />}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500">{x.label}</div>
                    </div>
                  ))}
                </div>
                <div className="flex gap-4 mt-3 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1"><span className="w-3 h-3 bg-emerald-600 rounded" /> Collected</span>
                  <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-amber-500 inline-block" /> Expected rent line</span>
                </div>
              </div>

              {/* Plot performance */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="p-5 pb-3 flex flex-wrap justify-between items-center gap-2">
                  <div>
                    <h3 className="font-extrabold text-slate-900">Plot Performance — {monthLabel(monthFilter)}</h3>
                    <div className="mt-1"><StampChip kind="statement" refCode={`ANR-PLT-${monthFilter.replace("-", "")}`} dateText={todayISO()} /></div>
                  </div>
                  <button onClick={() => exportCSV("summary")} className="text-xs font-bold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-full hover:bg-emerald-100">Export CSV</button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                      <tr><th className="text-left px-4 py-3">Plot</th><th className="text-center px-3 py-3">Units</th><th className="text-right px-3 py-3">Expected</th><th className="text-right px-3 py-3">Collected</th><th className="text-right px-3 py-3">Balance</th><th className="text-center px-3 py-3">Rate</th></tr>
                    </thead>
                    <tbody>
                      {plotStats.map(s => (
                        <tr key={s.plot} className="border-t border-slate-100 hover:bg-slate-50 cursor-pointer" onClick={() => setPlotFilter(s.plot)}>
                          <td className="px-4 py-3 font-semibold text-slate-800">{s.plot}<div className="text-xs text-slate-400 font-normal">{s.active} active • {s.units} total</div></td>
                          <td className="text-center px-3 py-3">{s.units}</td>
                          <td className="text-right px-3 py-3">{fmt(s.expected)}</td>
                          <td className="text-right px-3 py-3 text-emerald-700 font-semibold">{fmt(s.collected)}</td>
                          <td className="text-right px-3 py-3 text-red-600 font-semibold">{fmt(s.balance)}</td>
                          <td className="text-center px-3 py-3">
                            <span className={`text-xs font-bold px-2 py-1 rounded-full ${s.rate >= 80 ? "bg-emerald-100 text-emerald-700" : s.rate >= 40 ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-700"}`}>{s.rate}%</span>
                          </td>
                        </tr>
                      ))}
                      {plotStats.length === 0 && <tr><td colSpan={6} className="text-center py-8 text-slate-400">No plots yet — add tenants or load demo data</td></tr>}
                    </tbody>
                  </table>
                </div>
                <div className="px-4 pb-4 flex justify-end"><OfficialStamp kind="statement" refCode={`ANR-PLT-${monthFilter.replace("-", "")}`} place={plotFilter === "all" ? "All plots" : plotFilter} stampSrc={stampSrc} size="sm" /></div>
              </div>

              {/* Status breakdown */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="font-extrabold text-slate-900 mb-4">Rent Status Breakdown — {monthLabel(monthFilter)}</h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {(Object.entries(statusBreakdown) as [string, number][]).map(([k, v]) => (
                    <div key={k} className="text-center p-4 rounded-2xl border bg-slate-50">
                      <div className="text-2xl font-extrabold">{v}</div>
                      <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mt-1">{k}</div>
                      <div className="text-[11px] text-slate-400">{activeTenants.length ? Math.round((v / activeTenants.length) * 100) : 0}% of active</div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex h-3 rounded-full overflow-hidden bg-slate-100">
                  <div className="bg-emerald-500" style={{ width: `${activeTenants.length ? (statusBreakdown.Paid / activeTenants.length) * 100 : 0}%` }} />
                  <div className="bg-amber-400" style={{ width: `${activeTenants.length ? (statusBreakdown.Partial / activeTenants.length) * 100 : 0}%` }} />
                  <div className="bg-red-400" style={{ width: `${activeTenants.length ? (statusBreakdown.Unpaid / activeTenants.length) * 100 : 0}%` }} />
                  <div className="bg-violet-400" style={{ width: `${activeTenants.length ? (statusBreakdown.Overpaid / activeTenants.length) * 100 : 0}%` }} />
                </div>
                <div className="flex justify-between text-[11px] text-slate-500 mt-2"><span>Paid</span><span>Partial</span><span>Unpaid</span><span>Overpaid</span></div>
              </div>
            </div>

            <div className="space-y-4">
              {/* Overdue */}
              <div className="bg-white rounded-2xl border border-red-200 p-5 shadow-sm">
                <h3 className="font-extrabold text-red-700 flex items-center gap-2">⚠️ Overdue / Balance List <span className="ml-auto bg-red-100 text-red-700 text-xs px-2 py-1 rounded-full">{overdueList.length}</span></h3>
                <div className="mt-3 space-y-2 max-h-80 overflow-y-auto">
                  {overdueList.map(({ tenant, paid, balance, total, penalty, dueLabel, daysOverdue }) => (
                    <div key={tenant.id} className="flex items-center gap-3 p-3 rounded-xl bg-red-50 border border-red-100">
                      <div className="w-9 h-9 rounded-full bg-red-600 text-white flex items-center justify-center font-bold text-sm shrink-0">{tenant.fullName.split(" ").map(w => w[0]).join("").slice(0, 2)}</div>
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-sm text-slate-900 truncate">{tenant.fullName}</div>
                        <div className="text-xs text-slate-500">{tenant.plotName} • {tenant.houseNo} • {tenant.phone}</div>
                        <div className="text-xs mt-0.5">Paid {fmt(paid)} / {fmt(total)} • Due {dueLabel} ({daysOverdue}d overdue){penalty > 0 && <> • ⚠️ Penalty {fmt(penalty)}</>}</div>
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <div className="font-extrabold text-red-700 text-sm">{fmt(balance)}</div>
                        <div className="flex gap-1 justify-end">
                          {tenant.phone && <a href={telLink(tenant.phone)} className="text-[11px] font-bold bg-slate-900 text-white px-2 py-1 rounded-full">📞 Call</a>}
                          <button onClick={() => openReminder(tenant)} className="text-[11px] font-bold bg-orange-500 text-white px-2 py-1 rounded-full">⏰ Remind</button>
                          <button onClick={() => { setPForm(p => ({ ...p, tenantId: tenant.id, amount: String(balance), forMonth: monthFilter })); setActiveTab("payments"); }} className="text-[11px] font-bold bg-red-600 text-white px-2 py-1 rounded-full">Collect</button>
                        </div>
                      </div>
                    </div>
                  ))}
                  {overdueList.length === 0 && <p className="text-sm text-emerald-700 bg-emerald-50 p-3 rounded-xl text-center">🎉 All tenants paid for {monthLabel(monthFilter)}</p>}
                </div>
              </div>

              {/* Rent Reminders — Automatic */}
              <div id="reminders-card" className="bg-white rounded-2xl border border-orange-200 p-5 shadow-sm">
                <h3 className="font-extrabold text-orange-800 flex items-center gap-2">⏰ Rent Reminders <span className="ml-auto bg-orange-100 text-orange-700 text-xs px-2 py-1 rounded-full">{reminderList.length} need reminder</span></h3>
                <p className="text-xs text-slate-500 mt-1">Auto-generated reminders for {monthLabel(monthFilter)} — call, WhatsApp or SMS each tenant. Overdue first.</p>
                <div className="mt-3 space-y-2 max-h-80 overflow-y-auto">
                  {reminderList.map(({ tenant, paid, total, balance, penalty, overdue, dueLabel, daysOverdue, daysUntilDue }) => (
                    <div key={tenant.id} className={`flex items-center gap-3 p-3 rounded-xl border ${overdue ? "bg-orange-50 border-orange-200" : "bg-amber-50 border-amber-100"}`}>
                      <div className={`w-9 h-9 rounded-full text-white flex items-center justify-center font-bold text-sm shrink-0 ${overdue ? "bg-orange-600" : "bg-amber-500"}`}>{tenant.fullName.split(" ").map(w => w[0]).join("").slice(0, 2)}</div>
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-sm text-slate-900 truncate">{tenant.fullName} {overdue && <span className="text-[10px] bg-red-600 text-white px-1.5 py-0.5 rounded-full ml-1">OVERDUE {daysOverdue}d</span>}</div>
                        <div className="text-xs text-slate-500">{tenant.plotName} • {tenant.houseNo} • {tenant.phone}</div>
                        <div className="text-xs mt-0.5">Balance <b className="text-orange-700">{fmt(balance)}</b> / {fmt(total)} • Due {dueLabel}{!overdue && daysUntilDue >= 0 ? ` (in ${daysUntilDue}d)` : ""}{penalty > 0 && <> • ⚠️{fmt(penalty)}</>}</div>
                      </div>
                      <div className="flex flex-col gap-1 shrink-0">
                        {tenant.phone && <a href={telLink(tenant.phone)} className="text-[11px] font-bold bg-slate-900 text-white px-2.5 py-1.5 rounded-lg text-center">📞 Call</a>}
                        <button onClick={() => openReminder(tenant)} className="text-[11px] font-bold bg-orange-500 text-white px-2.5 py-1.5 rounded-lg">💬 Remind</button>
                        {tenant.phone && <a href={waLink(tenant.phone, generateReminderMessage(tenant))} target="_blank" rel="noreferrer" className="text-[11px] font-bold bg-green-500 text-white px-2.5 py-1.5 rounded-lg text-center">WhatsApp</a>}
                      </div>
                    </div>
                  ))}
                  {reminderList.length === 0 && <p className="text-sm text-emerald-700 bg-emerald-50 p-3 rounded-xl text-center">🎉 No reminders needed — all paid for {monthLabel(monthFilter)}</p>}
                </div>
                {reminderList.length > 0 && (
                  <div className="flex gap-2 mt-3">
                    <button onClick={generateBulkReminders} className="flex-1 bg-orange-600 text-white font-bold py-2.5 rounded-xl text-xs">📋 Copy All Reminders ({reminderList.length})</button>
                    <button onClick={() => { if (bulkRem) { navigator.clipboard.writeText(bulkRem); showToast("Bulk reminders copied"); } else generateBulkReminders(); }} className="bg-slate-100 font-bold px-3 py-2.5 rounded-xl text-xs">Copy Again</button>
                  </div>
                )}
                {bulkRem && (
                  <textarea value={bulkRem} onChange={e => setBulkRem(e.target.value)} className="mt-3 w-full border border-slate-200 rounded-xl p-3 text-xs min-h-[120px] bg-slate-50" placeholder="Bulk reminders will appear here..." />
                )}
              </div>

              {/* Fully Paid — Generate Messages */}
              <div className="bg-white rounded-2xl border border-emerald-200 p-5 shadow-sm">
                <h3 className="font-extrabold text-emerald-800 flex items-center gap-2">✅ Fully Paid Clients <span className="ml-auto bg-emerald-100 text-emerald-700 text-xs px-2 py-1 rounded-full">{fullyPaidList.length}</span></h3>
                <p className="text-xs text-slate-500 mt-1">Generate thank-you messages for clients who paid in full for {monthLabel(monthFilter)}.</p>
                <div className="mt-3 space-y-2 max-h-72 overflow-y-auto">
                  {fullyPaidList.map(({ tenant, paid, latest }) => (
                    <div key={tenant.id} className="flex items-center gap-3 p-3 rounded-xl bg-emerald-50 border border-emerald-100">
                      <div className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold text-sm shrink-0">{tenant.fullName.split(" ").map(w => w[0]).join("").slice(0, 2)}</div>
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-sm text-slate-900 truncate">{tenant.fullName}</div>
                        <div className="text-xs text-slate-500">{tenant.plotName} • {tenant.houseNo} • {tenant.phone}</div>
                        <div className="text-xs text-emerald-700 font-semibold">Paid {fmt(paid)} / {fmt(tenantTotalDue(tenant, monthFilter, paid))} — Fully Paid 🎉</div>
                      </div>
                      <div className="flex flex-col gap-1 shrink-0">
                        <button onClick={() => openFullPaymentMessage(tenant, latest)} className="text-[11px] font-bold bg-emerald-600 text-white px-2.5 py-1.5 rounded-lg">💬 Message</button>
                        {tenant.phone && <a href={telLink(tenant.phone)} className="text-[11px] font-bold bg-slate-900 text-white px-2.5 py-1.5 rounded-lg text-center">📞 Call</a>}
                        {tenant.phone && <a href={waLink(tenant.phone, generateFullPaymentMessage(tenant, latest))} target="_blank" rel="noreferrer" className="text-[11px] font-bold bg-green-500 text-white px-2.5 py-1.5 rounded-lg text-center">WhatsApp</a>}
                      </div>
                    </div>
                  ))}
                  {fullyPaidList.length === 0 && <p className="text-sm text-slate-400 text-center py-4">No fully-paid clients for {monthLabel(monthFilter)} yet</p>}
                </div>
                {fullyPaidList.length > 0 && (
                  <div className="flex gap-2 mt-3">
                    <button onClick={generateBulkMessages} className="flex-1 bg-[#0F3D2E] text-white font-bold py-2.5 rounded-xl text-xs">📋 Copy All Messages ({fullyPaidList.length})</button>
                    <button onClick={() => { if (bulkMsg) { navigator.clipboard.writeText(bulkMsg); showToast("Bulk messages copied"); } else generateBulkMessages(); }} className="bg-slate-100 font-bold px-3 py-2.5 rounded-xl text-xs">Copy Again</button>
                  </div>
                )}
                {bulkMsg && (
                  <textarea value={bulkMsg} onChange={e => setBulkMsg(e.target.value)} className="mt-3 w-full border border-slate-200 rounded-xl p-3 text-xs min-h-[120px] bg-slate-50" placeholder="Bulk messages will appear here..." />
                )}
              </div>

              {/* Recent payments */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="font-extrabold text-slate-900">Recent Payments</h3>
                <div className="mt-3 space-y-2">
                  {payments.slice(0, 6).map(p => (
                    <div key={p.id} className="flex justify-between items-center p-3 rounded-xl hover:bg-slate-50 border border-slate-100">
                      <div>
                        <div className="font-bold text-sm">{p.tenantName} <span className="text-slate-400 font-normal">• {p.houseNo}</span></div>
                        <div className="text-xs text-slate-500">{p.plotName} • {monthLabel(p.forMonth)} • {p.paymentDate}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-extrabold text-emerald-700">{fmt(p.amount)}</div>
                        <div className="text-[11px] text-slate-400">{p.receiptCode} {!isApproved(p) && <span className={`font-extrabold ${p.status === "Not Approved" ? "text-red-600" : "text-amber-700"}`}>• {statusBadge(p.status).label}</span>}</div>
                      </div>
                    </div>
                  ))}
                  {payments.length === 0 && <p className="text-sm text-slate-400 text-center py-4">No payments yet</p>}
                </div>
                <button onClick={() => setActiveTab("payments")} className="w-full mt-3 bg-[#0F3D2E] text-white font-bold py-2.5 rounded-xl text-sm">View Full Ledger →</button>
              </div>

              {/* Quick stats */}
              <div className="bg-[#0F3D2E] text-white rounded-2xl p-5">
                <h3 className="font-extrabold">Quick Insights</h3>
                <ul className="mt-3 space-y-2 text-sm text-emerald-100">
                  <li>• Occupancy: <b className="text-white">{kpis.occupancy}%</b> ({tenants.filter(t => t.status === "Active").length}/{tenants.length} active)</li>
                  <li>• Avg total due: <b className="text-white">{activeTenants.length ? fmt(Math.round(kpis.expected / activeTenants.length)) : fmt(0)}</b> (rent+bills)</li>
                  <li>• Bills this month: <b className="text-white">⚡{fmt(activeTenants.reduce((s, t) => s + (t.electricityBill || 0), 0))} + 💧{fmt(activeTenants.reduce((s, t) => s + (t.waterBill || 0), 0))}</b></li>
                  <li>• Penalties applied: <b className="text-white">{fmt(kpis.penaltiesTotal)}</b></li>
                  <li>• Deposits held: <b className="text-white">{fmt(tenants.reduce((s, t) => s + t.securityDeposit, 0))}</b></li>
                  <li>• Notice given (moving out): <b className="text-white">{tenants.filter(t => t.status === "Notice Given").length}</b></li>
                  <li>• Vacant units: <b className="text-white">{tenants.filter(t => t.status === "Vacant" || t.status === "Vacated").length + vacantUnits.length}</b> ({vacantUnits.filter(v => v.status === "Ready to Let").length} ready to let) <button onClick={() => setActiveTab("vacant")} className="ml-1 text-[11px] underline text-amber-300">manage</button></li>
                  <li>• Pending approvals: <b className="text-white">{payments.filter(p => isAwaiting(p)).length}</b> <button onClick={() => setActiveTab("approvals")} className="ml-1 text-[11px] underline text-amber-300">review</button></li>
                </ul>
                {tenants.length === 0 && (
                  <button onClick={seedDemo} className="w-full mt-4 bg-amber-500 text-[#0F3D2E] font-bold py-2.5 rounded-xl text-sm">Load Demo Data to Explore</button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TENANTS TAB */}
        {activeTab === "tenants" && (
          <div className="grid lg:grid-cols-3 gap-4 mt-4 pb-10">
            {/* Form */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm h-fit lg:sticky lg:top-40">
              <h3 className="font-extrabold text-slate-900 text-lg">{editingId ? "Edit Tenant" : "Add New Tenant / Unit"}</h3>
              <p className="text-xs text-slate-500 mt-1">Register a tenant in a plot. New plot names auto-create the plot.</p>
              <form onSubmit={handleTenantSubmit} className="mt-4 space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-600">Plot / Building Name *</label>
                  <input list="plotList" value={tForm.plotName} onChange={e => setTForm({ ...tForm, plotName: e.target.value })} placeholder="e.g. Ambua Heights - Block A" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald-500" required />
                  <datalist id="plotList">{uniquePlots.map(n => <option key={n} value={n} />)}</datalist>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-600">House / Unit No. *</label>
                    <input value={tForm.houseNo} onChange={e => setTForm({ ...tForm, houseNo: e.target.value })} placeholder="A1" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald-500" required />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-600">Status</label>
                    <select value={tForm.status} onChange={e => setTForm({ ...tForm, status: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none">
                      <option>Active</option><option>Vacated</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">Tenant Full Name *</label>
                  <input value={tForm.fullName} onChange={e => setTForm({ ...tForm, fullName: e.target.value })} placeholder="Full name" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald-500" required />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-600">Phone Number</label>
                    <input value={tForm.phone} onChange={e => setTForm({ ...tForm, phone: e.target.value })} placeholder="07XX XXX XXX" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald-500" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-600">National ID (for agreement)</label>
                    <input value={tForm.nationalId} onChange={e => setTForm({ ...tForm, nationalId: e.target.value })} placeholder="e.g. 12345678" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald-500" />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">Unit Type / Category *</label>
                  <div className="grid grid-cols-2 gap-2 mt-1">
                    {UNIT_TYPES.map(ut => (
                      <button type="button" key={ut} onClick={() => setTForm({ ...tForm, unitType: ut })} className={`text-xs font-bold px-3 py-2.5 rounded-xl border-2 text-left ${tForm.unitType === ut ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white text-slate-700 border-slate-200 hover:border-emerald-300"}`}>{unitTypeIcon(ut)} {ut}</button>
                    ))}
                  </div>
                </div>
                <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 space-y-3">
                  <div className="text-xs font-extrabold text-sky-800 uppercase tracking-wider">💧⚡ Water & Power Meter Type</div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-600">💧 Water Type</label>
                      <select value={tForm.waterType} onChange={e => setTForm({ ...tForm, waterType: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none bg-white">
                        {METER_TYPES.map(m => <option key={m}>{m}</option>)}
                      </select>
                      <input value={tForm.waterMeterNo} onChange={e => setTForm({ ...tForm, waterMeterNo: e.target.value })} placeholder="Water meter no. (optional)" className="mt-1.5 w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none bg-white" />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-600">⚡ Power Type</label>
                      <select value={tForm.powerType} onChange={e => setTForm({ ...tForm, powerType: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none bg-white">
                        {METER_TYPES.map(m => <option key={m}>{m}</option>)}
                      </select>
                      <input value={tForm.powerMeterNo} onChange={e => setTForm({ ...tForm, powerMeterNo: e.target.value })} placeholder="Meter / sub-meter no. (optional)" className="mt-1.5 w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none bg-white" />
                    </div>
                  </div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">🧑‍🔧 Caretaker Room Available</span>
                    <span className="flex items-center gap-2">
                      <span className={`text-[11px] font-bold ${tForm.caretakerRoom ? "text-emerald-700" : "text-slate-400"}`}>{tForm.caretakerRoom ? "Yes" : "No"}</span>
                      <input type="checkbox" checked={tForm.caretakerRoom} onChange={e => setTForm({ ...tForm, caretakerRoom: e.target.checked })} className="sr-only" />
                      <span onClick={() => setTForm({ ...tForm, caretakerRoom: !tForm.caretakerRoom })} className={`relative inline-block w-11 h-6 rounded-full transition ${tForm.caretakerRoom ? "bg-emerald-500" : "bg-slate-300"}`}><span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition ${tForm.caretakerRoom ? "left-5" : "left-0.5"}`} /></span>
                    </span>
                  </label>
                  {tForm.caretakerRoom && (
                    <div className="grid grid-cols-2 gap-2">
                      <input value={tForm.caretakerName} onChange={e => setTForm({ ...tForm, caretakerName: e.target.value })} placeholder="Caretaker name (optional)" className="border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none bg-white" />
                      <input value={tForm.caretakerPhone} onChange={e => setTForm({ ...tForm, caretakerPhone: e.target.value })} placeholder="Caretaker phone (optional)" className="border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none bg-white" />
                      <input value={tForm.caretakerRoomNotes} onChange={e => setTForm({ ...tForm, caretakerRoomNotes: e.target.value })} placeholder="Notes (e.g. room next to gate)" className="col-span-2 border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none bg-white" />
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-slate-600">Monthly Rent (KSh)</label>
                    <input type="number" value={tForm.monthlyRent} onChange={e => setTForm({ ...tForm, monthlyRent: e.target.value })} placeholder="25000" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald-500" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-600">Security Deposit</label>
                    <input type="number" value={tForm.securityDeposit} onChange={e => setTForm({ ...tForm, securityDeposit: e.target.value })} placeholder="25000" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald-500" />
                  </div>
                </div>
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-3">
                  <div className="text-xs font-extrabold text-amber-800 uppercase tracking-wider">📅 Due Date & Monthly Bills — Edit These</div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-600">Rent Due Day (1-28)</label>
                      <input type="number" min={1} max={28} value={tForm.rentDueDay} onChange={e => setTForm({ ...tForm, rentDueDay: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald-500 bg-white" />
                      <p className="text-[10px] text-slate-500 mt-0.5">Each tenant can have a different due date</p>
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-600">Penalty if Late (KSh)</label>
                      <input type="number" value={tForm.penaltyAmount} onChange={e => setTForm({ ...tForm, penaltyAmount: e.target.value })} placeholder="2000" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald-500 bg-white" />
                      <p className="text-[10px] text-slate-500 mt-0.5">Applied when past due & unpaid</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-600">⚡ Electricity Bill /mo (KSh)</label>
                      <input type="number" value={tForm.electricityBill} onChange={e => setTForm({ ...tForm, electricityBill: e.target.value })} placeholder="1500" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald-500 bg-white" />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-600">💧 Water Bill /mo (KSh)</label>
                      <input type="number" value={tForm.waterBill} onChange={e => setTForm({ ...tForm, waterBill: e.target.value })} placeholder="800" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald-500 bg-white" />
                    </div>
                  </div>
                  <div className="text-[11px] bg-white rounded-lg p-2 text-slate-600">
                    Total monthly due: <b>{fmt((Number(tForm.monthlyRent) || 0) + (Number(tForm.electricityBill) || 0) + (Number(tForm.waterBill) || 0))}</b> (Rent + Electricity + Water) {Number(tForm.penaltyAmount) > 0 && <>+ Penalty <b>{fmt(Number(tForm.penaltyAmount))}</b> if late</>}
                  </div>
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">Move-In Date</label>
                  <input type="date" value={tForm.moveInDate} onChange={e => setTForm({ ...tForm, moveInDate: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none" />
                </div>
                <div className="flex gap-2 pt-1">
                  <button type="submit" disabled={tenantSubmitting} aria-busy={tenantSubmitting} className="flex-1 bg-[#0F3D2E] hover:bg-emerald-800 disabled:bg-slate-400 disabled:cursor-not-allowed text-white font-bold py-3 rounded-xl text-sm">
                    {tenantSubmitting ? (editingId ? "Saving changes…" : "Adding tenant…") : (editingId ? "Update Tenant" : "Add Tenant")}
                  </button>
                  {editingId && <button type="button" disabled={tenantSubmitting} onClick={resetTenantForm} className="px-4 bg-slate-100 font-bold rounded-xl text-sm disabled:opacity-50">Cancel</button>}
                </div>
                {!online && <p className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg text-center">Offline — will save locally and sync later</p>}
              </form>
            </div>

            {/* List */}
            <div className="lg:col-span-2 space-y-3">
              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row gap-3">
                <input value={tenantSearch} onChange={e => setTenantSearch(e.target.value)} placeholder="Search plot, house, name or phone..." className="flex-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald-500" />
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none">
                  <option value="all">All Statuses</option>
                  <option value="active">Active Only</option>
                  <option>Paid</option><option>Partial</option><option>Unpaid</option><option>Overpaid</option>
                  <option value="Notice Given">🚪 Notice Given</option>
                  <option value="Vacant">🏚️ Vacant</option>
                </select>
              </div>
              <div className="flex gap-2 flex-wrap">
                {["all", "Paid", "Partial", "Unpaid", "Overpaid"].map(s => (
                  <button key={s} onClick={() => setStatusFilter(s)} className={`text-xs font-bold px-3 py-1.5 rounded-full border ${statusFilter === s ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white text-slate-600 border-slate-200"}`}>
                    {s === "all" ? "All" : s} {s !== "all" && `(${activeTenants.filter(t => tenantRentStatus(t) === s).length})`}
                  </button>
                ))}
                <button onClick={() => setStatusFilter("Notice Given")} className={`text-xs font-bold px-3 py-1.5 rounded-full border ${statusFilter === "Notice Given" ? "bg-orange-600 text-white border-orange-600" : "bg-orange-50 text-orange-700 border-orange-200"}`}>🚪 Notice Given ({tenants.filter(t => t.status === "Notice Given").length})</button>
                <button onClick={() => setStatusFilter("Vacant")} className={`text-xs font-bold px-3 py-1.5 rounded-full border ${statusFilter === "Vacant" ? "bg-slate-700 text-white border-slate-700" : "bg-slate-50 text-slate-600 border-slate-200"}`}>🏚️ Vacant ({tenants.filter(t => t.status === "Vacant" || t.status === "Vacated").length})</button>
                <button onClick={() => setActiveTab("vacant")} className="text-xs font-bold px-3 py-1.5 rounded-full border bg-amber-50 text-amber-800 border-amber-200">+ Add unit without tenant</button>
                <span className="ml-auto text-xs text-slate-500 self-center">{displayedTenants.length} shown • {monthLabel(monthFilter)}</span>
              </div>

              {displayedTenants.map(t => {
                const paid = paidForTenant(t.id, monthFilter);
                const totalDue = tenantTotalDue(t, monthFilter, paid);
                const bal = Math.max(0, totalDue - paid);
                const penalty = penaltyFor(t, monthFilter, paid);
                const st = tenantRentStatus(t);
                const totalPaid = paidForTenantAll(t.id);
                const overdue = isPastDue(t, monthFilter) && bal > 0;
                const stColor = st === "Paid" ? "bg-emerald-100 text-emerald-700" : st === "Partial" ? "bg-amber-100 text-amber-700" : st === "Unpaid" ? "bg-red-100 text-red-700" : "bg-violet-100 text-violet-700";
                return (
                  <div key={t.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm hover:shadow-md transition">
                    <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                      <div className="w-11 h-11 rounded-full bg-[#0F3D2E] text-white flex items-center justify-center font-extrabold shrink-0">{t.fullName.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase()}</div>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-slate-900">{t.fullName}</span>
                          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${stColor}`}>{st} • {monthLabel(monthFilter)}</span>
                          {t.status === "Notice Given" ? (
                            <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-300">🚪 Notice Given{t.expectedMoveOut ? ` (Vacating ${new Date(t.expectedMoveOut + "T00:00:00").toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" })})` : " — Moving out soon"}</span>
                          ) : t.status === "Vacant" || t.status === "Vacated" ? (
                            <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-slate-800 text-white">🏚️ Vacant</span>
                          ) : (
                            <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${t.status === "Active" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-slate-100 text-slate-500"}`}>{t.status}</span>
                          )}
                          {overdue && <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-600 text-white">⏰ Overdue — Due {dueDateLabel(t, monthFilter)}</span>}
                          {t.vacateNoticeRef && t.vacateRequestStatus !== "Approved" && <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-orange-100 text-orange-900 border border-orange-300">🚪 Vacate Notice Logged — Due {ordinalDate(t.vacateDueDate || "")} by 2:00 PM <button onClick={() => openVacateNotice(t)} className="bg-orange-600 text-white px-1.5 py-0.5 rounded">Open</button></span>}
                          {t.landlordNoticeAckAt && <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300" title={`${t.landlordNoticeAckBy || "Benedict Nyatangi"} • ${new Date(t.landlordNoticeAckAt).toLocaleString("en-KE")}`}>✓ Notice Received by Landlord</span>}
                          {t.vacateNoticeRef && t.vacateRequestStatus === "Approved" && <StampChip kind="clearance" refCode={t.vacateNoticeRef} dateText={(t.vacateDueDate || "").slice(0, 10)} />}
                          {t.vacateRequestStatus === "Pending Approval" && <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">🚪 Vacate requested{t.vacateRequestDate ? ` for ${t.vacateRequestDate}` : ""} <button onClick={() => reviewVacate(t, "approve")} className="bg-emerald-600 text-white px-1.5 py-0.5 rounded">Approve</button><button onClick={() => reviewVacate(t, "reject")} className="bg-red-600 text-white px-1.5 py-0.5 rounded">Reject</button></span>}
                          {t.vacateRequestStatus === "Approved" && <StampChip kind="clearance" refCode={`ANR-VAC-${t.plotName.replace(/[^A-Za-z0-9]+/g, "").slice(0, 6).toUpperCase()}-${t.houseNo}`} dateText={(t.vacateRequestDate || "").slice(0, 10) || todayISO()} />}
                          {t.onboardedBy === "caretaker" && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200" title="Onboarded by caretaker">🧑‍🔧 onboarded by caretaker</span>}
                        </div>
                        <div className="text-sm text-slate-600 mt-0.5">{t.plotName} • <b>House {t.houseNo}</b> • {t.phone || "No phone"} • <span className="text-xs">Due: {dueDateLabel(t, monthFilter)} (Day {t.rentDueDay || 5})</span></div>
                        <div className="flex flex-wrap gap-1.5 mt-1.5">
                          <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${unitTypeCls(unitTypeOf(t))}`}>{unitTypeIcon(unitTypeOf(t))} {unitTypeOf(t)}</span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${meterCls(waterTypeOf(t))}`} title={t.waterMeterNo ? `Water meter ${t.waterMeterNo}` : ""}>💧 Water: {waterTypeOf(t)}{t.waterMeterNo ? ` #${t.waterMeterNo}` : ""}</span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${meterCls(powerTypeOf(t))}`} title={t.powerMeterNo ? `Power meter ${t.powerMeterNo}` : ""}>⚡ Power: {powerTypeOf(t)}{t.powerMeterNo ? ` #${t.powerMeterNo}` : ""}</span>
                          {hasCaretakerRoom(t) ? <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-800" title={t.caretakerRoomNotes || ""}>🧑‍🔧 Caretaker room: Yes{t.caretakerName ? ` • ${t.caretakerName}` : ""}{t.caretakerPhone ? ` ${t.caretakerPhone}` : ""}</span> : <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">Caretaker room: No</span>}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-xs">
                          <div className="bg-slate-50 rounded-lg p-2"><div className="text-slate-400 font-bold uppercase text-[10px]">Rent + Bills Due</div><div className="font-bold">{fmt(totalDue)}</div><div className="text-[10px] text-slate-500">Rent {fmt(t.monthlyRent)} + ⚡{fmt(t.electricityBill || 0)} + 💧{fmt(t.waterBill || 0)}{penalty > 0 && <> + ⚠️{fmt(penalty)}</>}</div></div>
                          <div className="bg-emerald-50 rounded-lg p-2"><div className="text-emerald-600 font-bold uppercase text-[10px]">Paid ({monthLabel(monthFilter)})</div><div className="font-bold text-emerald-700">{fmt(paid)}</div></div>
                          <div className="bg-red-50 rounded-lg p-2"><div className="text-red-500 font-bold uppercase text-[10px]">Balance</div><div className="font-bold text-red-700">{fmt(bal)}</div></div>
                          <div className="bg-amber-50 rounded-lg p-2"><div className="text-amber-600 font-bold uppercase text-[10px]">Total Paid All Time</div><div className="font-bold">{fmt(totalPaid)}</div></div>
                        </div>
                        <div className="mt-2 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full ${st === "Paid" || st === "Overpaid" ? "bg-emerald-500" : st === "Partial" ? "bg-amber-500" : "bg-red-400"}`} style={{ width: `${totalDue ? Math.min(100, (paid / totalDue) * 100) : 0}%` }} />
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1">Deposit: {fmt(t.securityDeposit)} • Moved in: {t.moveInDate || "—"} • ⚡ Electricity: {fmt(t.electricityBill || 0)}/mo • 💧 Water: {fmt(t.waterBill || 0)}/mo • Penalty: {fmt(t.penaltyAmount || 0)}</div>
                        {t.status === "Notice Given" && <div className="mt-2 text-[11px] bg-orange-50 border border-orange-200 text-orange-800 rounded-lg p-2">🚪 Notice given {t.noticeDate || "—"} • Expected move-out <b>{t.expectedMoveOut || "TBD"}</b>{t.noticeNotes ? ` • ${t.noticeNotes}` : ""} — confirm move-out when the tenant leaves to mark the unit Vacant.</div>}
                      </div>
                      <div className="flex sm:flex-col gap-1.5 shrink-0">
                        <button onClick={() => editTenant(t)} className="text-xs font-bold bg-slate-900 text-white px-3 py-2 rounded-lg">Edit</button>
                        {(t.status === "Active" || t.status === "Notice Given") && <button onClick={() => openVacateNotice(t)} className="text-xs font-extrabold bg-orange-600 text-white px-3 py-2 rounded-lg">🚪 Vacate / Notice</button>}
                        {t.status === "Notice Given" && <button onClick={() => confirmMoveOut(t)} className="text-xs font-bold bg-slate-700 text-white px-3 py-2 rounded-lg">✓ Confirm Move-Out</button>}
                        {(t.status === "Active" || t.status === "Notice Given") && <button onClick={() => confirmMoveOut(t)} className="text-xs font-bold bg-slate-100 text-slate-700 border border-slate-300 px-3 py-2 rounded-lg">🏚️ Mark Vacant</button>}
                        {(t.status === "Vacant" || t.status === "Vacated") && <button onClick={async () => { const payload = { ...t, status: "Active", noticeDate: "", expectedMoveOut: "", noticeNotes: "" }; const r = await apiPut<Tenant>("/api/tenants", payload); if (r.ok && r.data) { setTenants(prev => prev.map(x => x.id === t.id ? r.data! : x)); showToast("✓ Re-activated tenant"); } else showToast(`❌ ${r.error}`); }} className="text-xs font-bold bg-emerald-600 text-white px-3 py-2 rounded-lg">↩ Re-activate</button>}
                        <button onClick={() => { setPForm(p => ({ ...p, tenantId: t.id, amount: bal ? String(bal) : "", forMonth: monthFilter })); setActiveTab("payments"); }} className="text-xs font-bold bg-emerald-600 text-white px-3 py-2 rounded-lg">Collect</button>
                        <button onClick={() => setStatementTenant(t)} className="text-xs font-bold bg-indigo-600 text-white px-3 py-2 rounded-lg">📄 Statement</button>
                        {t.phone && <a href={telLink(t.phone)} className="text-xs font-bold bg-slate-900 text-white px-3 py-2 rounded-lg text-center">📞 Call</a>}
                        {t.phone && <a href={waLink(t.phone, bal > 0 ? generateReminderMessage(t) : generateFullPaymentMessage(t))} target="_blank" rel="noreferrer" className="text-xs font-bold bg-green-500 text-white px-3 py-2 rounded-lg text-center">💬 WhatsApp</a>}
                        {t.phone && <a href={smsLink(t.phone, bal > 0 ? generateReminderMessage(t) : generateFullPaymentMessage(t))} className="text-xs font-bold bg-amber-500 text-[#0F3D2E] px-3 py-2 rounded-lg text-center">📱 SMS</a>}
                        {bal > 0 && (
                          <button onClick={() => openReminder(t)} className="text-xs font-bold bg-orange-500 text-white px-3 py-2 rounded-lg">⏰ Rent Reminder</button>
                        )}
                        {(st === "Paid" || st === "Overpaid") && (
                          <button onClick={() => openFullPaymentMessage(t)} className="text-xs font-bold bg-green-600 text-white px-3 py-2 rounded-lg">💬 Full-Pay Msg</button>
                        )}
                        <button onClick={() => deleteTenant(t.id, t.fullName)} className="text-xs font-bold bg-red-50 text-red-700 border border-red-200 px-3 py-2 rounded-lg">Delete</button>
                      </div>
                    </div>
                  </div>
                );
              })}
              {displayedTenants.length === 0 && (
                <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center">
                  <div className="text-4xl mb-2">🏠</div>
                  <p className="font-bold text-slate-700">No tenants found</p>
                  <p className="text-sm text-slate-500 mt-1">Add your first tenant using the form or load demo data.</p>
                  <button onClick={seedDemo} className="mt-4 bg-amber-500 text-[#0F3D2E] font-bold px-5 py-2.5 rounded-xl text-sm">Load Demo Data</button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* PAYMENTS TAB */}
        {activeTab === "payments" && (
          <div className="space-y-4 mt-4 pb-10">
            {/* Paybill Info */}
            <div className="bg-[#0F3D2E] text-white rounded-2xl p-5 shadow-sm flex flex-col sm:flex-row items-start sm:items-center gap-4 justify-between">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">🏦 Rent Paybill — All 3 Plots</div>
                <div className="text-lg font-extrabold mt-1">{settings.paybillBank || "HFCB"} • Paybill {settings.paybillNumber || "100400"}</div>
                <div className="text-sm text-emerald-200">Account: <b className="text-white">{settings.paybillAccount || "Benom"}</b> • Account Name: <b className="text-white">{settings.paybillName || "Benom Enterprises"}</b></div>
                <div className="text-xs text-emerald-300 mt-1">Applies to: Benom Kokwas • Benom Suffron • Benom Kisumu Ndogo — include in reminders & receipts</div>
              </div>
              <div className="flex gap-2 shrink-0">
                <button onClick={() => { navigator.clipboard.writeText(`${settings.paybillBank} Paybill ${settings.paybillNumber} Account ${settings.paybillAccount} Name ${settings.paybillName}`); showToast("Paybill details copied"); }} className="bg-amber-500 text-[#0F3D2E] font-bold px-4 py-2.5 rounded-xl text-sm">📋 Copy Paybill</button>
                <button onClick={() => setActiveTab("backup")} className="bg-white/10 border border-white/20 font-bold px-4 py-2.5 rounded-xl text-sm">✏️ Edit</button>
              </div>
            </div>
            <div className="grid lg:grid-cols-2 gap-4">
              {/* SMS Parser */}
              <div className="bg-[#0F3D2E] text-white rounded-2xl p-5 shadow-sm">
                <h3 className="font-extrabold text-lg flex items-center gap-2">📱 Quick M-Pesa SMS Parser</h3>
                <p className="text-emerald-200 text-xs mt-1">Paste a raw M-Pesa confirmation SMS to auto-extract code, amount & tenant.</p>
                <textarea value={smsInput} onChange={e => setSmsInput(e.target.value)} placeholder="Paste M-Pesa SMS here... e.g. QK7X9P2M4N Confirmed. You have received KSh 25,000 from JOHN DOE 0712345678 on 12/5/26..." className="mt-3 w-full bg-white/10 border border-white/20 rounded-xl p-3 text-sm placeholder:text-emerald-300/60 outline-none min-h-[100px]" />
                <div className="flex gap-2 mt-3">
                  <button onClick={parseSms} className="flex-1 bg-amber-500 hover:bg-amber-400 text-[#0F3D2E] font-extrabold py-2.5 rounded-xl text-sm">Parse SMS → Fill Form</button>
                  <button onClick={() => { setSmsInput(""); setParsed(null); }} className="px-4 bg-white/10 rounded-xl text-sm font-bold">Clear</button>
                </div>
                {parsed && (
                  <div className="mt-3 bg-white text-slate-900 rounded-xl p-3 text-sm grid grid-cols-2 gap-2">
                    <div><div className="text-[10px] font-bold uppercase text-slate-400">Txn Code</div><div className="font-bold">{parsed.code || "—"}</div></div>
                    <div><div className="text-[10px] font-bold uppercase text-slate-400">Amount</div><div className="font-bold text-emerald-700">{parsed.amount ? fmt(Number(parsed.amount)) : "—"}</div></div>
                    <div><div className="text-[10px] font-bold uppercase text-slate-400">Phone</div><div className="font-bold">{parsed.phone || "—"}</div></div>
                    <div><div className="text-[10px] font-bold uppercase text-slate-400">Matched Tenant</div><div className="font-bold text-xs">{parsed.tenantLabel || "Not matched — select manually"}</div></div>
                  </div>
                )}
                <div className="mt-3 text-[11px] text-emerald-300/80">Tip: Matching uses last 9 digits of phone number. Duplicate codes are blocked automatically.</div>
              </div>

              {/* Payment Form */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <h3 className="font-extrabold text-slate-900 text-lg">{editingPaymentId ? "✏️ Edit Payment" : "Record Payment"}</h3>
                  {editingPaymentId && <span className="text-[11px] font-bold bg-amber-100 text-amber-800 px-2 py-1 rounded-full">EDIT MODE</span>}
                </div>
                {editingPaymentId && <p className="text-xs text-amber-700 bg-amber-50 p-2 rounded-lg mt-2">You are editing an existing payment. Update any field and save — balances recalculate automatically.</p>}
                <form onSubmit={handlePaymentSubmit} className="mt-4 space-y-3">
                  <div>
                    <label className="text-xs font-bold text-slate-600">Tenant / Unit *</label>
                    <select value={pForm.tenantId} onChange={e => setPForm({ ...pForm, tenantId: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald-500" required>
                      <option value="">Select tenant...</option>
                      {uniquePlots.map(plot => (
                        <optgroup key={plot} label={plot}>
                          {tenants.filter(t => t.plotName === plot).map(t => (
                            <option key={t.id} value={t.id}>{t.houseNo} — {t.fullName} ({t.phone}) • {fmt(t.monthlyRent)}/mo</option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    {pForm.tenantId && (() => {
                      const t = tenants.find(x => x.id === pForm.tenantId);
                      if (!t) return null;
                      const paid = paidForTenant(t.id, pForm.forMonth);
                      const total = tenantTotalDue(t, pForm.forMonth, paid);
                      const penalty = penaltyFor(t, pForm.forMonth, paid);
                      return <div className="text-xs mt-1.5 bg-slate-50 p-2 rounded-lg space-y-1">
                        <div>Due {dueDateLabel(t, pForm.forMonth)} (Day {t.rentDueDay || 5}) • Rent <b>{fmt(t.monthlyRent)}</b> + ⚡<b>{fmt(t.electricityBill || 0)}</b> + 💧<b>{fmt(t.waterBill || 0)}</b>{penalty > 0 && <> + ⚠️Penalty <b>{fmt(penalty)}</b></>} = <b>{fmt(total)}</b></div>
                        <div>Paid for {monthLabel(pForm.forMonth)}: <b className="text-emerald-700">{fmt(paid)}</b> • Balance: <b className="text-red-600">{fmt(Math.max(0, total - paid))}</b></div>
                      </div>;
                    })()}
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-600">For Month *</label>
                      <input type="month" value={pForm.forMonth} onChange={e => setPForm({ ...pForm, forMonth: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none" required />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-600">Amount Paid (KSh) *</label>
                      <input type="number" value={pForm.amount} onChange={e => setPForm({ ...pForm, amount: e.target.value })} placeholder="25000" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald-500" required />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-600">Channel</label>
                      <select value={pForm.channel} onChange={e => setPForm({ ...pForm, channel: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none">
                        {CHANNELS.map(c => <option key={c}>{c}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-600">Payment Date</label>
                      <input type="date" value={pForm.paymentDate} onChange={e => setPForm({ ...pForm, paymentDate: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-600">M-Pesa / Txn Code</label>
                      <input value={pForm.txnCode} onChange={e => setPForm({ ...pForm, txnCode: e.target.value })} placeholder="QK7X9P2M4N" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none uppercase" />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-600">System Receipt Code</label>
                      <div className="flex gap-1 mt-1">
                        <input value={pForm.receiptCode} onChange={e => setPForm({ ...pForm, receiptCode: e.target.value })} className="flex-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none" />
                        <button type="button" onClick={() => setPForm({ ...pForm, receiptCode: genReceipt() })} className="bg-slate-100 px-3 rounded-xl text-xs font-bold">↻</button>
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-600">Notes</label>
                    <input value={pForm.notes} onChange={e => setPForm({ ...pForm, notes: e.target.value })} placeholder="Optional notes" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none" />
                  </div>
                  <div className="flex gap-2">
                    <button type="submit" className="flex-1 bg-[#0F3D2E] hover:bg-emerald-800 text-white font-extrabold py-3 rounded-xl text-sm">{editingPaymentId ? "✓ Save Changes" : "✓ Record Payment"}</button>
                    {editingPaymentId && <button type="button" onClick={resetPaymentForm} className="px-5 bg-slate-100 font-bold rounded-xl text-sm">Cancel</button>}
                  </div>
                  {!online && <p className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg text-center">Offline — payment will queue and sync later</p>}
                </form>
              </div>
            </div>

            {/* Ledger */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 flex flex-col sm:flex-row gap-3 justify-between items-start sm:items-center border-b border-slate-100">
                <div>
                  <h3 className="font-extrabold text-slate-900">Payment Transactions Ledger</h3>
                  <p className="text-xs text-slate-500">{displayedPayments.length} records • Sorted by date • {plotFilter === "all" ? "All Plots" : plotFilter}</p>
                  <div className="mt-1"><StampChip kind="statement" refCode={`ANR-LGR-${monthFilter.replace("-", "")}`} dateText={todayISO()} /></div>
                  <div className="flex gap-1.5 mt-2">
                    {["all", "Pending", "Approved", "Not Approved"].map(sf => (
                      <button key={sf} onClick={() => setPaymentStatusFilter(sf)} className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${paymentStatusFilter === sf ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white text-slate-600 border-slate-200"}`}>
                        {sf === "all" ? "All" : sf === "Pending" ? `⏳ Pending/Review (${payments.filter(p => isAwaiting(p)).length})` : sf === "Approved" ? `✓ Approved (${payments.filter(p => isApproved(p)).length})` : `✗ Not Approved (${payments.filter(p => p.status === "Not Approved").length})`}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex gap-2 w-full sm:w-auto">
                  <input value={paymentSearch} onChange={e => setPaymentSearch(e.target.value)} placeholder="Search receipt, tenant, code..." className="flex-1 sm:w-64 border border-slate-300 rounded-xl px-3 py-2 text-sm outline-none" />
                  <button onClick={() => exportCSV("payments")} className="bg-emerald-600 text-white text-xs font-bold px-3 py-2 rounded-xl shrink-0">Export CSV</button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[800px]">
                  <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                    <tr><th className="text-left px-4 py-3">Date</th><th className="text-left px-3 py-3">Receipt</th><th className="text-left px-3 py-3">Tenant</th><th className="text-left px-3 py-3">Plot / House</th><th className="text-center px-3 py-3">For Month</th><th className="text-right px-3 py-3">Amount</th><th className="text-left px-3 py-3">Channel</th><th className="text-left px-3 py-3">Txn Code</th><th className="text-center px-3 py-3">Actions</th></tr>
                  </thead>
                  <tbody>
                    {displayedPayments.map(p => (
                      <tr key={p.id} className="border-t border-slate-100 hover:bg-slate-50">
                        <td className="px-4 py-3 whitespace-nowrap">{p.paymentDate}</td>
                        <td className="px-3 py-3 font-bold text-slate-700">{p.receiptCode}</td>
                        <td className="px-3 py-3"><div className="font-semibold">{p.tenantName}</div><div className="text-xs text-slate-400">{p.phone}</div></td>
                        <td className="px-3 py-3">{p.plotName}<div className="text-xs text-slate-400">House {p.houseNo}</div>{(() => { const t = tenants.find(x => x.id === p.tenantId); return t ? <div className="flex flex-wrap gap-1 mt-1"><span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ${unitTypeCls(unitTypeOf(t))}`}>{unitTypeIcon(unitTypeOf(t))} {unitTypeOf(t)}</span><span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${meterCls(waterTypeOf(t))}`}>💧{waterTypeOf(t)}</span><span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${meterCls(powerTypeOf(t))}`}>⚡{powerTypeOf(t)}</span>{hasCaretakerRoom(t) && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-teal-100 text-teal-800">🧑‍🔧</span>}</div> : null; })()}</td>
                        <td className="text-center px-3 py-3">{monthLabel(p.forMonth)}</td>
                        <td className="text-right px-3 py-3 font-extrabold text-emerald-700">{fmt(p.amount)}</td>
                        <td className="px-3 py-3 text-xs">{p.channel}</td>
                        <td className="px-3 py-3 text-xs font-mono">{p.txnCode || "—"}<div className="mt-1 flex flex-wrap gap-1 items-center"><span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full ${statusBadge(p.status).cls}`} title={p.reviewNote || ""}>{statusBadge(p.status).label}</span>{p.smsVerifiedAt && <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-full bg-emerald-600 text-white" title={`SMS verified by ${p.smsVerifiedBy} • ${new Date(p.smsVerifiedAt).toLocaleString("en-KE")}`}>✓ SMS</span>}</div></td>
                        <td className="text-center px-3 py-3 whitespace-nowrap">
                          {isAwaiting(p) ? (
                            <>
                              <button onClick={() => approvePayment(p.id, true)} className="text-xs font-extrabold bg-emerald-600 text-white px-2.5 py-1.5 rounded-lg mr-1">✓ Approve</button>
                              <button onClick={() => setPaymentStatus(p.id, "reject")} className="text-xs font-bold bg-red-600 text-white px-2.5 py-1.5 rounded-lg mr-1" title="Not Approved">✗</button>
                            </>
                          ) : (
                            <button onClick={() => approvePayment(p.id, false)} className="text-xs font-bold bg-slate-100 text-slate-600 px-2.5 py-1.5 rounded-lg mr-1" title="Revert to Pending">↩</button>
                          )}
                          <button onClick={() => setReceipt(p)} className="text-xs font-bold bg-slate-900 text-white px-2.5 py-1.5 rounded-lg mr-1">Receipt</button>
                          {(() => {
                            const t = tenants.find(x => x.id === p.tenantId);
                            const full = t ? isFullyPaid(t, p.forMonth) : false;
                            return full ? <button onClick={() => t && openFullPaymentMessage(t, p)} className="text-xs font-bold bg-green-600 text-white px-2.5 py-1.5 rounded-lg mr-1">💬 Msg</button> : null;
                          })()}
                          <button onClick={() => editPayment(p)} className="text-xs font-bold bg-amber-500 text-[#0F3D2E] px-2.5 py-1.5 rounded-lg mr-1">Edit</button>
                          <button onClick={() => deletePayment(p.id)} className="text-xs font-bold bg-red-50 text-red-700 border border-red-200 px-2.5 py-1.5 rounded-lg">Delete</button>
                        </td>
                      </tr>
                    ))}
                    {displayedPayments.length === 0 && <tr><td colSpan={9} className="text-center py-10 text-slate-400">No payments found</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="p-4 flex flex-wrap items-center justify-between gap-2 bg-slate-50 border-t border-slate-100">
                <span className="text-[11px] text-slate-500">{displayedPayments.length} entries • {plotFilter === "all" ? "All plots" : plotFilter} • {monthLabel(monthFilter)}</span>
                <OfficialStamp kind="statement" refCode={`ANR-LGR-${monthFilter.replace("-", "")}`} place={plotFilter === "all" ? "All plots" : plotFilter} stampSrc={stampSrc} size="sm" />
              </div>
            </div>
          </div>
        )}

        {/* CODES REGISTER TAB */}
        {activeTab === "codes" && (
          <div className="space-y-4 mt-4 pb-10">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white rounded-2xl border border-slate-200 p-4"><div className="text-[11px] font-bold uppercase text-slate-400">Total Codes</div><div className="text-2xl font-extrabold mt-1">{codesStats.totalCodes}</div><div className="text-xs text-slate-500">{plotFilter === "all" ? "All plots" : plotFilter}</div></div>
              <div className="bg-emerald-50 rounded-2xl border border-emerald-200 p-4"><div className="text-[11px] font-bold uppercase text-emerald-600">Total via Codes</div><div className="text-2xl font-extrabold mt-1 text-emerald-800">{fmt(codesStats.totalAmount)}</div><div className="text-xs text-emerald-600">M-Pesa / Paybill payments</div></div>
              {codesStats.byPlot.map(b => (
                <div key={b.plot} className="bg-white rounded-2xl border border-slate-200 p-4 cursor-pointer hover:border-emerald-300" onClick={() => setPlotFilter(b.plot)}>
                  <div className="text-[11px] font-bold uppercase text-slate-400 truncate">{b.plot}</div>
                  <div className="text-lg font-extrabold mt-1">{b.count} codes</div>
                  <div className="text-xs text-emerald-700 font-semibold">{fmt(b.amount)}</div>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100">
                <h3 className="font-extrabold text-slate-900 text-lg">🧾 Transaction Codes Register</h3>
                <p className="text-xs text-slate-500 mt-0.5">Every M-Pesa / Paybill code you enter, grouped with sender name, phone, house & unit (plot). When tenants forward their payment messages, enter the code in Payments tab — it appears here automatically.</p>
                <div className="flex flex-col sm:flex-row gap-2 mt-3">
                  <input value={codeSearch} onChange={e => setCodeSearch(e.target.value)} placeholder="Search code, sender, phone, house, plot..." className="flex-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-emerald-500" />
                  <select value={codeStatusFilter} onChange={e => setCodeStatusFilter(e.target.value)} className="border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-semibold outline-none">
                    <option value="all">All statuses</option>
                    <option value="Pending">⏳ Pending / Under Review</option>
                    <option value="Approved">✓ Approved only</option>
                    <option value="Not Approved">✗ Not Approved</option>
                  </select>
                  <button onClick={() => { if (!online) { showToast("Go online to export"); return; } window.open("/api/export?type=codes", "_blank"); }} className="bg-emerald-600 text-white text-sm font-bold px-4 py-2.5 rounded-xl">⬇ Export Codes CSV</button>
                  <button onClick={() => setActiveTab("payments")} className="bg-[#0F3D2E] text-white text-sm font-bold px-4 py-2.5 rounded-xl">+ Enter New Code</button>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[900px]">
                  <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                    <tr><th className="text-left px-4 py-3">Transaction Code</th><th className="text-left px-3 py-3">Sender / Tenant</th><th className="text-left px-3 py-3">Phone</th><th className="text-left px-3 py-3">House No</th><th className="text-left px-3 py-3">Unit / Plot Name</th><th className="text-right px-3 py-3">Amount</th><th className="text-left px-3 py-3">Date</th><th className="text-center px-3 py-3">For Month</th><th className="text-center px-3 py-3">Actions</th></tr>
                  </thead>
                  <tbody>
                    {codesList.map(p => (
                      <tr key={p.id} className="border-t border-slate-100 hover:bg-slate-50">
                        <td className="px-4 py-3"><span className="font-mono font-bold bg-slate-900 text-white px-2 py-1 rounded-lg text-xs">{p.txnCode}</span></td>
                        <td className="px-3 py-3 font-semibold">{p.tenantName}</td>
                        <td className="px-3 py-3">{p.phone}</td>
                        <td className="px-3 py-3 font-bold">{p.houseNo}{(() => { const t = tenants.find(x => x.id === p.tenantId); return t ? <div className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full inline-block mt-0.5 ${unitTypeCls(unitTypeOf(t))}`}>{unitTypeIcon(unitTypeOf(t))} {unitTypeOf(t)} • 💧{waterTypeOf(t)[0]} ⚡{powerTypeOf(t)[0]}</div> : null; })()}</td>
                        <td className="px-3 py-3">{p.plotName}</td>
                        <td className="text-right px-3 py-3 font-extrabold text-emerald-700">{fmt(p.amount)}</td>
                        <td className="px-3 py-3 whitespace-nowrap">{p.paymentDate}</td>
                        <td className="text-center px-3 py-3">{monthLabel(p.forMonth)}</td>
                        <td className="text-center px-3 py-3 whitespace-nowrap">
                          {isAwaiting(p) ? (
                            <button onClick={() => approvePayment(p.id, true)} className="text-xs font-extrabold bg-emerald-600 text-white px-2.5 py-1.5 rounded-lg mr-1">✓ Approve</button>
                          ) : (
                            <span className={`text-[10px] font-extrabold px-2 py-1 rounded-full mr-1 ${statusBadge(p.status).cls}`}>{statusBadge(p.status).label}</span>
                          )}
                          <button onClick={() => { navigator.clipboard.writeText(p.txnCode); showToast(`Copied code ${p.txnCode}`); }} className="text-xs font-bold bg-slate-100 px-2.5 py-1.5 rounded-lg mr-1">📋 Copy</button>
                          {p.phone && <a href={telLink(p.phone)} className="text-xs font-bold bg-slate-900 text-white px-2.5 py-1.5 rounded-lg mr-1">📞 Call</a>}
                          <button onClick={() => setReceipt(p)} className="text-xs font-bold bg-emerald-600 text-white px-2.5 py-1.5 rounded-lg mr-1">Receipt</button>
                          <button onClick={() => deletePayment(p.id)} className="text-xs font-bold bg-red-50 text-red-700 border border-red-200 px-2.5 py-1.5 rounded-lg">Delete</button>
                        </td>
                      </tr>
                    ))}
                    {codesList.length === 0 && <tr><td colSpan={9} className="text-center py-10 text-slate-400">No transaction codes yet — record a payment with a code in Payments tab</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="p-3 bg-slate-50 text-xs text-slate-500 flex flex-col sm:flex-row justify-between gap-2">
                <span>{codesList.length} codes shown • Sorted by payment date (newest first)</span>
                <span>Paybill: {settings.paybillBank} {settings.paybillNumber} • {settings.paybillAccount} • {settings.paybillName}</span>
              </div>
            </div>
          </div>
        )}

        {/* CARETAKER TAB (isolated per plot) */}
        {caretakerPlot && (
          <div className="space-y-4 mt-4 pb-10">
            <div className="bg-amber-500 text-[#0F3D2E] rounded-2xl p-5 flex flex-col sm:flex-row justify-between gap-3 items-start sm:items-center">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider">🧑‍🔧 Caretaker View — Isolated</div>
                <div className="text-xl font-extrabold mt-1">Caretaker: {caretakerPlot}</div>
                <div className="text-xs font-semibold mt-0.5">Only this plot is visible. You can onboard tenants into vacant units, submit M-Pesa payments and vacate requests for Admin approval, and edit unit type / water / electricity. Deleting units, plots or tenants and approving payments/vacates require Admin.</div>
              </div>
              <div className="flex gap-2 shrink-0 flex-wrap items-center">
                <input type="month" value={monthFilter} onChange={e => setMonthFilter(e.target.value)} className="bg-white rounded-xl px-3 py-2.5 text-sm font-bold outline-none" />
                <button onClick={() => caretakerShareLink(caretakerPlot)} className="bg-[#0F3D2E] text-white font-bold px-4 py-2.5 rounded-xl text-sm">🔗 Copy Share Link</button>
                {!isRestrictedRole && <button onClick={() => lockCaretaker(caretakerPlot)} className="bg-white font-bold px-4 py-2.5 rounded-xl text-sm">🔒 Lock</button>}
              </div>
            </div>

            <div className="flex gap-2 flex-wrap">
              {([["work", "🧾 Entries & Onboarding"], ["photos", "📷 House Photos"], ["agreements", "📝 Agreements"]] as const).map(([id, label]) => (
                <button key={id} onClick={() => setCaretakerTab(id)} className={`text-sm font-extrabold px-4 py-2.5 rounded-xl border-2 ${caretakerTab === id ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white text-slate-700 border-slate-200"}`}>{label}</button>
              ))}
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white rounded-2xl border border-slate-200 p-4"><div className="text-[11px] font-bold uppercase text-slate-400">Units (Active)</div><div className="text-2xl font-extrabold mt-1">{caretakerStats.units}</div></div>
              <div className="bg-amber-50 rounded-2xl border border-amber-200 p-4"><div className="text-[11px] font-bold uppercase text-amber-600">Expected ({monthLabel(monthFilter)})</div><div className="text-2xl font-extrabold mt-1">{fmt(caretakerStats.expected)}</div></div>
              <div className="bg-emerald-50 rounded-2xl border border-emerald-200 p-4"><div className="text-[11px] font-bold uppercase text-emerald-600">Collected</div><div className="text-2xl font-extrabold mt-1 text-emerald-800">{fmt(caretakerStats.collected)}</div></div>
              <div className="bg-red-50 rounded-2xl border border-red-200 p-4"><div className="text-[11px] font-bold uppercase text-red-500">Balance</div><div className="text-2xl font-extrabold mt-1 text-red-700">{fmt(caretakerStats.balance)}</div></div>
            </div>

            {caretakerTab === "work" && notifs.length > 0 && (
              <div className="bg-white rounded-2xl border border-sky-200 p-4 shadow-sm">
                <div className="flex items-center justify-between"><h4 className="font-extrabold text-slate-900 text-sm">🔔 Decisions from Admin for {caretakerPlot} <span className="ml-1 text-[10px] bg-sky-100 text-sky-800 px-2 py-0.5 rounded-full">{notifUnread} new</span></h4><button onClick={markAllNotifsRead} className="text-[11px] font-bold bg-slate-100 px-2.5 py-1.5 rounded-lg">Mark all read</button></div>
                <div className="mt-2 space-y-1.5 max-h-48 overflow-y-auto">{notifs.slice(0, 8).map(n => <div key={n.id} className={`text-xs rounded-lg px-3 py-2 border ${n.status === "unread" ? "bg-amber-50 border-amber-200" : "bg-slate-50 border-slate-100"}`}><div className="font-bold">{n.title}</div><div className="text-slate-600">{n.message}</div></div>)}</div>
              </div>
            )}

            <div className={`grid lg:grid-cols-2 gap-4 ${caretakerTab === "work" ? "" : "hidden"}`}>
              {/* Caretaker payment submission → Admin approval */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="font-extrabold text-slate-900 text-lg">💳 Submit M-Pesa Payment — {caretakerPlot}</h3>
                <p className="text-xs text-slate-500 mt-1">Paste the tenant's M-Pesa confirmation to auto-fill, then confirm the details. Goes to Admin as <b>Pending Approval</b>.</p>
                <form onSubmit={handleCaretakerSubmit} className="mt-4 space-y-3">
                  <div>
                    <label className="text-xs font-bold text-slate-600">Full M-Pesa confirmation message</label>
                    <textarea value={caretakerForm.mpesaMessage} onChange={e => setCaretakerForm({ ...caretakerForm, mpesaMessage: e.target.value })} placeholder="e.g. QK7X9P2M4N Confirmed. Ksh12,000.00 received from JANE WANJIRU 0712345678 on 5/12/26 at 2:14 PM …" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none min-h-[88px] focus:border-amber-500" />
                    <button type="button" onClick={caretakerParseMessage} className="mt-1.5 w-full bg-slate-900 text-white font-bold py-2.5 rounded-xl text-sm">🔍 Auto-parse message → fill fields below</button>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-600">Tenant / Unit *</label>
                    <select value={caretakerForm.tenantId} onChange={e => setCaretakerForm({ ...caretakerForm, tenantId: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base outline-none focus:border-amber-500 bg-white" required>
                      <option value="">Select tenant / house…</option>
                      {caretakerTenants.filter(t => t.status === "Active" || t.status === "Notice Given").sort((a, b) => a.houseNo.localeCompare(b.houseNo, undefined, { numeric: true })).map(t => <option key={t.id} value={t.id}>H{t.houseNo} — {t.fullName} ({unitTypeOf(t)}){t.phone ? ` • ${t.phone}` : ""}</option>)}
                    </select>
                    <div className="text-[11px] text-slate-500 mt-1">Tenant not listed? <button type="button" onClick={() => setShowOnboard(true)} className="font-bold text-emerald-700 underline">Onboard a new tenant</button> into a vacant unit first.</div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-600">Amount Paid (KSh) *</label>
                      <input type="number" value={caretakerForm.amount} onChange={e => setCaretakerForm({ ...caretakerForm, amount: e.target.value })} placeholder="12000" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base outline-none focus:border-amber-500" required />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-600">M-Pesa Transaction Code *</label>
                      <input value={caretakerForm.txnCode} onChange={e => setCaretakerForm({ ...caretakerForm, txnCode: e.target.value.toUpperCase() })} placeholder="QK7X9P2M4N" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base outline-none uppercase font-mono focus:border-amber-500" required />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-600">M-Pesa phone used to pay *</label>
                      <input value={caretakerForm.payerPhone} onChange={e => setCaretakerForm({ ...caretakerForm, payerPhone: e.target.value })} placeholder="07XX XXX XXX" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base outline-none focus:border-amber-500" required />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-600">For Month</label>
                      <input type="month" value={caretakerForm.forMonth} onChange={e => setCaretakerForm({ ...caretakerForm, forMonth: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base outline-none" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-600">Date paid *</label>
                      <input type="date" value={caretakerForm.paymentDate} onChange={e => setCaretakerForm({ ...caretakerForm, paymentDate: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base outline-none" required />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-600">Time paid *</label>
                      <input type="time" value={caretakerForm.paidTime} onChange={e => setCaretakerForm({ ...caretakerForm, paidTime: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base outline-none" required />
                    </div>
                  </div>
                  <div className="text-[11px] bg-amber-50 border border-amber-200 text-amber-800 rounded-lg p-2">ℹ️ Entries are <b>Pending Approval</b> until Admin verifies the M-Pesa details. Duplicate codes are blocked. The receipt is stamped only after approval.</div>
                  <button type="submit" disabled={caretakerSyncing} className="w-full bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-[#0F3D2E] font-extrabold py-3.5 rounded-xl text-base">{caretakerSyncing ? "☁️ Submitting…" : "📤 Submit for Admin Approval"}</button>
                  {(() => {
                    const unsynced = payments.filter(p => p.plotName === caretakerPlot && String(p.id).startsWith("temp-"));
                    if (!unsynced.length) return <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 p-2 rounded-lg text-center">☁️ All submissions for this plot are synced to the cloud</p>;
                    return (
                      <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-300 p-2 rounded-lg flex items-center justify-between gap-2">
                        <span>⏳ <b>{unsynced.length}</b> submission{unsynced.length === 1 ? "" : "s"} saved on this device, waiting for cloud sync{unsynced[0]?.syncError ? ` — ${unsynced[0].syncError}` : ""}</span>
                        <button type="button" onClick={syncPending} disabled={syncing || !online} className="shrink-0 bg-amber-500 text-[#0F3D2E] font-extrabold px-3 py-1.5 rounded-lg disabled:opacity-50">{syncing ? "Syncing…" : "Retry sync now"}</button>
                      </div>
                    );
                  })()}
                </form>
              </div>

              {/* Recent entries for this plot only */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <div className="flex justify-between items-center">
                  <h3 className="font-extrabold text-slate-900">Recent Entries — {caretakerPlot}</h3>
                  <span className="text-xs bg-amber-100 text-amber-800 font-bold px-2 py-1 rounded-full">{caretakerPayments.length} total</span>
                </div>
                <div className="mt-3 space-y-2 max-h-[420px] overflow-y-auto">
                  {caretakerPayments.slice(0, 20).map(p => (
                    <div key={p.id} className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="flex-1 min-w-0">
                        <div className="font-bold text-sm truncate">{p.tenantName} <span className="text-slate-400 font-normal">• H{p.houseNo}</span></div>
                        <div className="text-xs text-slate-500 font-mono">{p.txnCode || "—"} • {p.paymentDate} • {monthLabel(p.forMonth)}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-extrabold text-emerald-700">{fmt(p.amount)}</div>
                        <div className="text-[11px] text-slate-400">{p.receiptCode}</div>
                        {String(p.id).startsWith("temp-") ? (
                          <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full ${p.syncState === "failed" ? "bg-red-100 text-red-700" : "bg-slate-200 text-slate-700"}`} title={p.syncError || "Waiting for cloud"}>{p.syncState === "failed" ? "📱 On device • retry pending" : "📱 Syncing…"}</span>
                        ) : <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full ${statusBadge(p.status).cls}`} title={p.reviewNote || ""}>☁️ Synced • {statusBadge(p.status).label}</span>}
                        {p.status === "Not Approved" && p.reviewNote && <div className="text-[10px] text-red-600 mt-0.5 max-w-[160px] text-right">{p.reviewNote}</div>}
                      </div>
                    </div>
                  ))}
                  {caretakerPayments.length === 0 && <p className="text-sm text-slate-400 text-center py-8">No entries yet for this plot</p>}
                </div>
                <button onClick={() => plotUpdateWhatsApp(caretakerPlot)} className="w-full mt-4 bg-green-500 hover:bg-green-600 text-white font-extrabold py-3 rounded-xl text-sm">💬 Send Plot Update via WhatsApp → 0722712935</button>
                <p className="text-[11px] text-slate-400 text-center mt-2">Forwards last 20 entries with codes, names, houses & amounts to manager.</p>
              </div>
            </div>

            {/* Available units + Caretaker onboarding */}
            {caretakerTab === "work" && (() => {
              const vacantHere = vacantUnits.filter(v => v.plotName === caretakerPlot);
              const vacatedTenants = caretakerTenants.filter(t => (t.status === "Vacant" || t.status === "Vacated") && !vacantHere.some(v => v.houseNo.toLowerCase() === t.houseNo.toLowerCase()));
              const available = vacantHere.length + vacatedTenants.length;
              return (
                <div className="bg-white rounded-2xl border border-emerald-200 shadow-sm overflow-hidden">
                  <div className="p-4 border-b border-emerald-100 bg-emerald-50 flex flex-col sm:flex-row justify-between gap-2 sm:items-center">
                    <div><h3 className="font-extrabold text-slate-900">🏠 Available Units — {caretakerPlot} <span className="ml-1 text-xs bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">{available} available</span></h3><p className="text-xs text-slate-500">Units become available only after Admin approves a vacate. Onboard new tenants here.</p></div>
                    <button onClick={() => { setShowOnboard(v => !v); if (!showOnboard) setOnboardForm({ ...EMPTY_ONBOARD, moveInDate: todayISO() }); }} className="bg-emerald-600 text-white font-extrabold px-4 py-2.5 rounded-xl text-sm">{showOnboard ? "Close" : "➕ Onboard New Tenant"}</button>
                  </div>
                  {showOnboard && (
                    <form onSubmit={handleOnboard} className="p-4 grid sm:grid-cols-2 gap-3 border-b border-slate-100 bg-white">
                      <div className="sm:col-span-2">
                        <label className="text-xs font-bold text-slate-600">Available unit</label>
                        <select onChange={e => pickAvailableUnit(e.target.value)} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base outline-none bg-white" defaultValue="">
                          <option value="">— Choose a vacant unit or type a new house code below —</option>
                          {vacantHere.map(v => <option key={`v:${v.id}`} value={`v:${v.id}`}>H{v.houseNo} • {unitTypeOf(v)} • {v.status}{v.monthlyRent ? ` • ${fmt(v.monthlyRent)}` : ""}</option>)}
                          {vacatedTenants.map(t => <option key={`t:${t.id}`} value={`t:${t.id}`}>H{t.houseNo} • {unitTypeOf(t)} • Vacated by {t.fullName}</option>)}
                        </select>
                      </div>
                      <div><label className="text-xs font-bold text-slate-600">House / Unit code *</label><input value={onboardForm.houseNo} onChange={e => setOnboardForm({ ...onboardForm, houseNo: e.target.value })} placeholder="e.g. 7" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base outline-none" required /></div>
                      <div><label className="text-xs font-bold text-slate-600">Tenant full name *</label><input value={onboardForm.fullName} onChange={e => setOnboardForm({ ...onboardForm, fullName: e.target.value })} placeholder="Full name" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base outline-none" required /></div>
                      <div><label className="text-xs font-bold text-slate-600">Phone number</label><input value={onboardForm.phone} onChange={e => setOnboardForm({ ...onboardForm, phone: e.target.value })} placeholder="07XX XXX XXX" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base outline-none" /></div>
                      <div><label className="text-xs font-bold text-slate-600">Move-in date</label><input type="date" value={onboardForm.moveInDate} onChange={e => setOnboardForm({ ...onboardForm, moveInDate: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base outline-none" /></div>
                      <div className="sm:col-span-2">
                        <label className="text-xs font-bold text-slate-600">Unit Type *</label>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-1">{UNIT_TYPES.map(ut => <button type="button" key={ut} onClick={() => setOnboardForm({ ...onboardForm, unitType: ut })} className={`text-xs font-bold px-3 py-2.5 rounded-xl border-2 ${onboardForm.unitType === ut ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white text-slate-700 border-slate-200"}`}>{onboardForm.unitType === ut ? "☑" : "☐"} {unitTypeIcon(ut)} {ut}</button>)}</div>
                      </div>
                      <div><label className="text-xs font-bold text-slate-600">💧 Water</label><select value={onboardForm.waterType} onChange={e => setOnboardForm({ ...onboardForm, waterType: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none bg-white">{METER_TYPES.map(m => <option key={m}>{m}</option>)}</select><input value={onboardForm.waterMeterNo} onChange={e => setOnboardForm({ ...onboardForm, waterMeterNo: e.target.value })} placeholder="Water meter no." className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none" /></div>
                      <div><label className="text-xs font-bold text-slate-600">⚡ Electricity</label><select value={onboardForm.powerType} onChange={e => setOnboardForm({ ...onboardForm, powerType: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none bg-white">{METER_TYPES.map(m => <option key={m}>{m}</option>)}</select><input value={onboardForm.powerMeterNo} onChange={e => setOnboardForm({ ...onboardForm, powerMeterNo: e.target.value })} placeholder="Meter / sub-meter no." className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none" /></div>
                      <div><label className="text-xs font-bold text-slate-600">Monthly rent (KSh)</label><input type="number" value={onboardForm.monthlyRent} onChange={e => setOnboardForm({ ...onboardForm, monthlyRent: e.target.value })} placeholder="12000" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base outline-none" /></div>
                      <div><label className="text-xs font-bold text-slate-600">Deposit (KSh)</label><input type="number" value={onboardForm.securityDeposit} onChange={e => setOnboardForm({ ...onboardForm, securityDeposit: e.target.value })} placeholder="= rent" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base outline-none" /></div>
                      <button type="submit" disabled={onboarding} className="sm:col-span-2 bg-emerald-600 disabled:bg-slate-400 text-white font-extrabold py-3.5 rounded-xl text-base">{onboarding ? "Onboarding…" : "✅ Onboard Tenant (Admin is notified)"}</button>
                    </form>
                  )}
                  {available > 0 && (
                    <div className="p-3 flex flex-wrap gap-2">
                      {vacantHere.map(v => <span key={v.id} className="text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 px-3 py-1.5 rounded-xl font-semibold">🏠 H{v.houseNo} • {unitTypeOf(v)} • {v.status} • 💧{waterTypeOf(v)} ⚡{powerTypeOf(v)}</span>)}
                      {vacatedTenants.map(t => <span key={t.id} className="text-xs bg-slate-50 border border-slate-200 text-slate-700 px-3 py-1.5 rounded-xl font-semibold">🏚️ H{t.houseNo} • {unitTypeOf(t)} • Vacated</span>)}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Agreements for this plot — caretaker can draft, witness, upload scans, print/download */}
            <div className={caretakerTab === "photos" ? "" : "hidden"}>
              {(() => {
                const moveOuts = caretakerTenants.filter(t => !!t.vacateDueDate && t.vacateRequestStatus !== "Approved");
                if (!moveOuts.length) return null;
                return (
                  <div className="my-3 bg-orange-50 border-2 border-orange-300 rounded-2xl p-4">
                    <div className="font-extrabold text-orange-900">📷 Move-Out photo reminder — {caretakerPlot}</div>
                    <p className="text-xs text-orange-800 mt-0.5">Capture Move-Out condition photos <b>on the vacate date, before 2:00 PM</b>. Approved photos lock automatically.</p>
                    <div className="mt-2 space-y-1.5">
                      {moveOuts.map(t => (
                        <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-xl border border-orange-200 px-3 py-2 text-xs">
                          <div><b>{t.fullName}</b> • House {t.houseNo} • <span className="font-extrabold text-orange-800">due {ordinalDate(t.vacateDueDate || "")} by 2:00 PM</span>
                            {t.landlordNoticeAckAt && <span className="ml-2 text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300 px-1.5 py-0.5 rounded-full">✓ Landlord received</span>}
                          </div>
                          <button onClick={() => openVacateNotice(t)} className="text-[11px] font-extrabold bg-orange-600 text-white px-2.5 py-1.5 rounded-lg">Open notice</button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
              <AgreementPanel role="caretaker" plotScope={caretakerPlot} photosOnly tenants={tenants as any} settings={{ agencyName: settings.agencyName, managerName: settings.managerName, phone: settings.phone }} logoSrc={logoSrc} stampSrc={stampSrc} showToast={showToast} waLink={waLink} />
            </div>
            <div className={caretakerTab === "agreements" ? "" : "hidden"}>
            <AgreementPanel role="caretaker" plotScope={caretakerPlot} tenants={tenants as any} settings={{ agencyName: settings.agencyName, managerName: settings.managerName, phone: settings.phone }} logoSrc={logoSrc} stampSrc={stampSrc} showToast={showToast} waLink={waLink} />
            </div>

            {/* This plot's tenants (isolated) */}
            <div className={`bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden ${caretakerTab === "work" ? "" : "hidden"}`}>
              <div className="p-4 border-b border-slate-100"><h3 className="font-extrabold text-slate-900">Tenants in {caretakerPlot} ({caretakerTenants.length})</h3><p className="text-xs text-slate-500">Only this plot — other plots hidden.</p></div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[700px]">
                  <thead className="bg-slate-50 text-slate-500 text-xs uppercase"><tr><th className="text-left px-4 py-3">House</th><th className="text-left px-3 py-3">Tenant</th><th className="text-left px-3 py-3">Phone</th><th className="text-right px-3 py-3">Rent+Bills</th><th className="text-right px-3 py-3">Paid ({monthLabel(monthFilter)})</th><th className="text-right px-3 py-3">Balance</th><th className="text-center px-3 py-3">Actions</th></tr></thead>
                  <tbody>
                    {caretakerTenants.map(t => {
                      const paid = paidForTenant(t.id, monthFilter);
                      const total = tenantTotalDue(t, monthFilter, paid);
                      return (
                        <tr key={t.id} className="border-t border-slate-100 hover:bg-slate-50">
                          <td className="px-4 py-3 font-bold">{t.houseNo}<div className="flex flex-wrap gap-1 mt-0.5"><span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ${unitTypeCls(unitTypeOf(t))}`}>{unitTypeIcon(unitTypeOf(t))} {unitTypeOf(t)}</span><span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${meterCls(waterTypeOf(t))}`}>💧{waterTypeOf(t)}</span><span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${meterCls(powerTypeOf(t))}`}>⚡{powerTypeOf(t)}</span>{hasCaretakerRoom(t) && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-teal-100 text-teal-800">🧑‍🔧 room</span>}</div></td>
                          <td className="px-3 py-3 font-semibold">{t.fullName}</td>
                          <td className="px-3 py-3">{t.phone}</td>
                          <td className="text-right px-3 py-3">{fmt(total)}</td>
                          <td className="text-right px-3 py-3 text-emerald-700 font-semibold">{fmt(paid)}</td>
                          <td className="text-right px-3 py-3 text-red-600 font-semibold">{fmt(Math.max(0, total - paid))}</td>
                          <td className="text-center px-3 py-3 whitespace-nowrap">
                            {t.phone && <a href={telLink(t.phone)} className="text-xs font-bold bg-slate-900 text-white px-2.5 py-1.5 rounded-lg mr-1">📞 Call</a>}
                            {t.phone && <a href={waLink(t.phone, generateReminderMessage(t))} target="_blank" rel="noreferrer" className="text-xs font-bold bg-green-500 text-white px-2.5 py-1.5 rounded-lg mr-1">WhatsApp</a>}
                            {(t.status === "Active" || t.status === "Notice Given") && <button onClick={() => openUnitEdit(t)} className="text-xs font-bold bg-sky-600 text-white px-2.5 py-1.5 rounded-lg mr-1" title="Edit unit type / water / electricity only">✏️ Unit</button>}
                            {(t.status === "Active" || t.status === "Notice Given") && !t.vacateNoticeRef && <button onClick={() => openVacateNotice(t)} className="text-xs font-extrabold bg-orange-600 text-white px-2.5 py-1.5 rounded-lg" title="Log a vacate notice reported to you">🚪 Vacate / Notice</button>}
                            {t.vacateNoticeRef && <button onClick={() => openVacateNotice(t)} className="text-[10px] font-extrabold bg-orange-100 text-orange-900 border border-orange-300 px-2 py-1 rounded-full">🚪 Move-Out due {ordinalDate(t.vacateDueDate || "")} by 2:00 PM</button>}
                            {t.landlordNoticeAckAt && <span className="text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-1 rounded-full" title={new Date(t.landlordNoticeAckAt).toLocaleString("en-KE")}>✓ Notice Received by Landlord</span>}
                            {t.vacateRequestStatus === "Pending Approval" && <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-amber-100 text-amber-800 px-2 py-1 rounded-full">⏳ Vacate pending Admin approval{t.vacateRequestDate ? ` (${t.vacateRequestDate})` : ""} <button onClick={() => reviewVacate(t, "cancel")} className="underline">withdraw</button></span>}
                            {t.vacateRequestStatus === "Rejected" && <span className="text-[10px] font-extrabold bg-red-100 text-red-700 px-2 py-1 rounded-full" title={t.vacateReviewNote || ""}>✗ Vacate not approved{t.vacateReviewNote ? ` — ${t.vacateReviewNote}` : ""}</span>}
                            {(t.status === "Vacant" || t.status === "Vacated") && <span className="text-[10px] font-extrabold bg-slate-800 text-white px-2 py-1 rounded-full">🏚️ Vacant — available</span>}
                          </td>
                        </tr>
                      );
                    })}
                    {caretakerTenants.length === 0 && <tr><td colSpan={7} className="text-center py-8 text-slate-400">No tenants in this plot yet</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ✅ APPROVED TAB — landlord one-tap approval queue (also visible to Admin) */}
        {activeTab === "approved" && (
          <div className="mt-4 pb-10">
            <AgreementPanel role={roleMode.type === "landlord" ? "landlord" : "admin"} plotScope={roleMode.type === "landlord" && landlordPlot !== "all" ? landlordPlot : null} tenants={tenants as any} settings={{ agencyName: settings.agencyName, managerName: settings.managerName, phone: settings.phone }} logoSrc={logoSrc} stampSrc={stampSrc} showToast={showToast} waLink={waLink} approvedOnly />
          </div>
        )}

        {/* AGREEMENTS TAB (Admin full • Landlord: view/sign/download) */}
        {activeTab === "agreements" && (
          <div className="mt-4 pb-10">
            <AgreementPanel role={roleMode.type === "landlord" ? "landlord" : "admin"} plotScope={roleMode.type === "landlord" && landlordPlot !== "all" ? landlordPlot : (roleMode.type === "admin" && plotFilter !== "all" ? plotFilter : null)} tenants={tenants as any} settings={{ agencyName: settings.agencyName, managerName: settings.managerName, phone: settings.phone }} logoSrc={logoSrc} stampSrc={stampSrc} showToast={showToast} waLink={waLink} gatewayConfigured={!!gw?.configured && !!gw?.connected} sendViaGateway={sendViaGateway} />
          </div>
        )}

        {/* LANDLORD VIEW TAB (read-only) */}
        {activeTab === "landlord" && (
          <div className="space-y-4 mt-4 pb-10">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col sm:flex-row justify-between gap-3 items-start sm:items-center">
              <div>
                <h3 className="font-extrabold text-slate-900 text-lg">👑 Landlord Portal — Read-Only</h3>
                <p className="text-xs text-slate-500 mt-0.5">Clean monthly statement for {landlordPlot === "all" ? "all owned plots" : landlordPlot}. Read-only — view, copy or call tenants; no edits, approvals or deletions.</p>
              </div>
              <div className="flex gap-2 flex-wrap items-center">
                {!isRestrictedRole && (
                  <select value={landlordPlot} onChange={e => setLandlordPlot(e.target.value)} className="border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-semibold outline-none">
                    <option value="all">All Owned Plots ({uniquePlots.length})</option>
                    {uniquePlots.map(n => <option key={n} value={n}>{n}</option>)}
                  </select>
                )}
                <input type="month" value={monthFilter} onChange={e => setMonthFilter(e.target.value)} className="border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-semibold outline-none" />
                <button onClick={() => window.print()} className="bg-[#0F3D2E] text-white font-bold px-4 py-2.5 rounded-xl text-sm">🖨 Export Statement (PDF/Print)</button>
              </div>
            </div>

            {roleMode.type === "landlord" && (
              <div className="bg-white rounded-2xl border-2 border-emerald-300 shadow-sm p-4 no-print">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="font-extrabold text-slate-900 text-lg">📩 Verify Payments from Phone SMS</h3>
                    <p className="text-xs text-slate-600 mt-0.5">Benedict Nyatangi — paste M-Pesa / HFC Paybill / bank alerts from your phone. Codes &amp; amounts are auto-matched to recorded payments; exact matches are confirmed &amp; stamped instantly.</p>
                  </div>
                  <button onClick={() => setActiveTab("money")} className="text-[11px] font-extrabold bg-emerald-600 text-white px-3 py-2 rounded-lg">Open full verification panel →</button>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button onClick={() => setActiveTab("money")} className="bg-slate-900 text-white font-bold px-4 py-2.5 rounded-xl text-xs">📩 Paste SMS &amp; Auto-Match</button>
                  {payments.some((p: any) => p.smsVerifiedAt) && <span className="text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-1.5 rounded-lg">✓ {payments.filter((p: any) => p.smsVerifiedAt).length} payment(s) SMS-verified</span>}
                </div>
              </div>
            )}

            {(() => {
              const scope = (t: Tenant) => landlordPlot === "all" || t.plotName === landlordPlot;
              const notices = tenants.filter(t => scope(t) && !!t.vacateNoticeRef && t.vacateRequestStatus !== "Approved");
              if (!notices.length) return null;
              return (
                <div className="bg-white rounded-2xl border-2 border-orange-300 p-4 shadow-sm">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h3 className="font-extrabold text-orange-800">🚪 Upcoming Vacancies — {notices.length}</h3>
                    <span className="text-[10px] font-extrabold bg-orange-100 text-orange-800 px-2 py-0.5 rounded-full">Read-only • {landlordPlot === "all" ? "All plots" : landlordPlot}</span>
                  </div>
                  <div className="mt-2 divide-y divide-orange-100">
                    {notices.map(t => (
                      <div key={t.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-extrabold text-slate-900">{t.fullName} <span className="text-slate-500 font-semibold">• House {t.houseNo} • {t.plotName} • {unitTypeOf(t)}</span></div>
                          <div className="text-slate-600">Notice logged {t.vacateNoticeDate || "—"} via {t.vacateNoticeVia || "—"} • Deposit {fmt(t.securityDeposit)} refundable after inspection</div>
                          <div className="flex flex-wrap items-center gap-2 mt-1">
                            <span className="font-extrabold text-orange-800">Vacate &amp; key handover: {ordinalDate(t.vacateDueDate || "")} by 2:00 PM</span>
                            {t.phone && <><a href={telLink(t.phone)} className="no-print text-[10px] font-bold bg-slate-900 text-white px-1.5 py-0.5 rounded">📞</a><button onClick={() => { navigator.clipboard.writeText(t.phone); showToast(`Copied ${t.phone}`); }} className="no-print text-[10px] font-bold bg-slate-100 px-1.5 py-0.5 rounded">📋</button></>}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-1.5">
                            {t.landlordNoticeAckAt ? (
                              <span className="text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-1 rounded-full">✓ Notice Received by Landlord — {t.landlordNoticeAckBy || "Benedict Nyatangi"} • {new Date(t.landlordNoticeAckAt).toLocaleString("en-KE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                            ) : (
                              <button onClick={() => landlordAckNotice(t)} className="no-print text-[11px] font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg">✓ Notice Received</button>
                            )}
                          </div>
                        </div>
                        <StampChip kind="clearance" refCode={t.vacateNoticeRef || ""} dateText={(t.vacateNoticeDate || "").slice(0, 10)} />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
            {(() => {
              const scope = (t: Tenant) => landlordPlot === "all" || t.plotName === landlordPlot;
              const noNotice = tenants.filter(t => scope(t) && (t.status === "Active") && !t.landlordNoticeAckAt);
              if (!noNotice.length) return null;
              return (
                <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-sm no-print">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h3 className="font-extrabold text-slate-900">✓ Notice Received — active units</h3>
                      <p className="text-xs text-slate-500">Did a tenant give notice directly to you (call, message or in person)? Tap to acknowledge — Admin &amp; Caretaker are alerted and the deadline is set to the 5th of next month, latest 2:00 PM.</p>
                    </div>
                    <span className="text-[10px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full">{noNotice.length} unit{noNotice.length > 1 ? "s" : ""}</span>
                  </div>
                  <div className="mt-2 grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {noNotice.slice(0, 12).map(t => (
                      <div key={t.id} className="flex items-center justify-between gap-2 border border-slate-200 rounded-xl px-3 py-2">
                        <div className="min-w-0"><div className="text-xs font-extrabold text-slate-900 truncate">{t.fullName}</div><div className="text-[10px] text-slate-500 truncate">House {t.houseNo} • {t.plotName}</div></div>
                        <button onClick={() => landlordAckNotice(t)} className="shrink-0 text-[11px] font-extrabold bg-emerald-600 text-white px-2.5 py-1.5 rounded-lg">✓ Notice Received</button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            <div id="landlord-print" className="space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <div className="text-center border-b-2 border-[#0F3D2E] pb-4">
                  <img src={logoSrc} alt="Logo" className="w-16 h-16 mx-auto rounded-2xl object-cover bg-black mb-2" />
                  <h2 className="font-extrabold text-lg text-[#0F3D2E]">{settings.agencyName}</h2>
                  <p className="text-xs text-slate-500">{settings.location} • {settings.managerName} • {settings.phone}</p>
                  <span className="inline-block mt-2 bg-emerald-100 text-emerald-700 text-xs font-bold px-3 py-1 rounded-full">LANDLORD STATEMENT — {monthLabel(monthFilter)} — {landlordPlot === "all" ? "All Plots" : landlordPlot}</span>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
                  <div className="bg-slate-50 rounded-xl p-4 text-center"><div className="text-[11px] font-bold uppercase text-slate-400">Total Units</div><div className="text-2xl font-extrabold mt-1">{landlordStats.totalUnits}</div></div>
                  <div className="bg-emerald-50 rounded-xl p-4 text-center"><div className="text-[11px] font-bold uppercase text-emerald-600">Occupied</div><div className="text-2xl font-extrabold mt-1 text-emerald-800">{landlordStats.occupied}</div></div>
                  <div className="bg-amber-50 rounded-xl p-4 text-center"><div className="text-[11px] font-bold uppercase text-amber-600">Vacant</div><div className="text-2xl font-extrabold mt-1 text-amber-800">{landlordStats.vacant + vacantUnits.filter(v => landlordPlot === "all" || v.plotName === landlordPlot).length}</div><div className="text-[10px] text-amber-700">{tenants.filter(t => t.status === "Notice Given" && (landlordPlot === "all" || t.plotName === landlordPlot)).length} on notice</div></div>
                  <div className="bg-slate-900 rounded-xl p-4 text-center text-white"><div className="text-[11px] font-bold uppercase text-slate-400">Collection Rate</div><div className="text-2xl font-extrabold mt-1">{landlordStats.rate}%</div></div>
                </div>
                <div className="flex flex-wrap gap-1.5 mt-3 text-[10px]">
                  {UNIT_TYPES.map(ut => { const n = landlordTenants.filter(t => unitTypeOf(t) === ut).length; return n ? <span key={ut} className={`font-extrabold px-2 py-0.5 rounded-full ${unitTypeCls(ut)}`}>{unitTypeIcon(ut)} {n} × {ut}</span> : null; })}
                  <span className={`font-bold px-2 py-0.5 rounded-full ${meterCls("Prepaid")}`}>💧 Prepaid water: {landlordTenants.filter(t => waterTypeOf(t) === "Prepaid").length}</span>
                  <span className={`font-bold px-2 py-0.5 rounded-full ${meterCls("Postpaid")}`}>💧 Postpaid water: {landlordTenants.filter(t => waterTypeOf(t) === "Postpaid").length}</span>
                  <span className={`font-bold px-2 py-0.5 rounded-full ${meterCls("Prepaid")}`}>⚡ Prepaid power: {landlordTenants.filter(t => powerTypeOf(t) === "Prepaid").length}</span>
                  <span className={`font-bold px-2 py-0.5 rounded-full ${meterCls("Postpaid")}`}>⚡ Postpaid power: {landlordTenants.filter(t => powerTypeOf(t) === "Postpaid").length}</span>
                  <span className="font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-800">🧑‍🔧 Caretaker rooms: {landlordTenants.filter(t => hasCaretakerRoom(t)).length + plots.filter(pl => pl.caretakerRoom && (landlordPlot === "all" || pl.name === landlordPlot)).length}</span>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mt-3">
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-4"><div className="text-[11px] font-bold uppercase text-amber-600">Expected Monthly Rent</div><div className="text-xl font-extrabold mt-1">{fmt(landlordStats.expected)}</div></div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4"><div className="text-[11px] font-bold uppercase text-emerald-600">Total Collected</div><div className="text-xl font-extrabold mt-1 text-emerald-800">{fmt(landlordStats.collected)}</div></div>
                  <div className="bg-red-50 border border-red-200 rounded-xl p-4"><div className="text-[11px] font-bold uppercase text-red-500">Outstanding Balance</div><div className="text-xl font-extrabold mt-1 text-red-700">{fmt(landlordStats.balance)}</div></div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-slate-100"><h3 className="font-extrabold text-slate-900">Unit-by-Unit Rent Status — {monthLabel(monthFilter)}</h3></div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[900px]">
                    <thead className="bg-slate-50 text-slate-500 text-xs uppercase"><tr><th className="text-left px-4 py-3">Plot</th><th className="text-left px-3 py-3">House</th><th className="text-left px-3 py-3">Tenant</th><th className="text-left px-3 py-3">Phone</th><th className="text-right px-3 py-3">Total Due</th><th className="text-right px-3 py-3">Paid</th><th className="text-right px-3 py-3">Balance</th><th className="text-center px-3 py-3">Status</th><th className="no-print text-center px-3 py-3">Notice</th><th className="text-left px-3 py-3">M-Pesa Code</th></tr></thead>
                    <tbody>
                      {landlordUnitRows.map(r => (
                        <tr key={r.tenant.id} className="border-t border-slate-100">
                          <td className="px-4 py-3">{r.tenant.plotName}</td>
                          <td className="px-3 py-3 font-bold">{r.tenant.houseNo}<div className="text-[9px] font-semibold text-slate-500 whitespace-nowrap">{unitTypeIcon(unitTypeOf(r.tenant))} {unitTypeOf(r.tenant)} • 💧{waterTypeOf(r.tenant)} ⚡{powerTypeOf(r.tenant)}{hasCaretakerRoom(r.tenant) ? " • 🧑‍🔧" : ""}</div></td>
                          <td className="px-3 py-3 font-semibold">{r.tenant.fullName}</td>
                          <td className="px-3 py-3 whitespace-nowrap">{r.tenant.phone ? <span className="inline-flex items-center gap-1"><span className="font-mono text-xs">{r.tenant.phone}</span><a href={telLink(r.tenant.phone)} className="no-print text-[10px] font-bold bg-slate-900 text-white px-1.5 py-0.5 rounded" title="Call">📞</a><button onClick={() => { navigator.clipboard.writeText(r.tenant.phone); showToast(`Copied ${r.tenant.phone}`); }} className="no-print text-[10px] font-bold bg-slate-100 px-1.5 py-0.5 rounded" title="Copy">📋</button></span> : <span className="text-xs text-slate-400">—</span>}</td>
                          <td className="text-right px-3 py-3">{fmt(r.total)}</td>
                          <td className="text-right px-3 py-3 text-emerald-700 font-semibold">{fmt(r.paid)}</td>
                          <td className="text-right px-3 py-3 text-red-600 font-semibold">{fmt(r.balance)}</td>
                          <td className="text-center px-3 py-3"><span className={`text-xs font-bold px-2 py-1 rounded-full ${r.status === "Paid" ? "bg-emerald-100 text-emerald-700" : r.status === "Partial" ? "bg-amber-100 text-amber-700" : r.status === "Unpaid" ? "bg-red-100 text-red-700" : "bg-violet-100 text-violet-700"}`}>{r.status}</span></td>
                          <td className="no-print px-3 py-3 text-center whitespace-nowrap">
                            {(() => { if (!(r.tenant.status === "Active" || r.tenant.status === "Notice Given")) return <span className="text-[10px] text-slate-300">—</span>;
                              if (r.tenant.landlordNoticeAckAt) return <span className="text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300 px-1.5 py-0.5 rounded-full" title={`${r.tenant.landlordNoticeAckBy || "Benedict Nyatangi"} • ${new Date(r.tenant.landlordNoticeAckAt).toLocaleString("en-KE")}`}>✓ Received</span>;
                              return <button onClick={() => landlordAckNotice(r.tenant)} className="text-[10px] font-extrabold bg-emerald-600 text-white px-2 py-1 rounded-lg" title={r.tenant.vacateDueDate ? `Vacate due ${ordinalDate(r.tenant.vacateDueDate)} by 2:00 PM` : "No notice logged yet — log it as received"}>✓ Notice Received</button>; })()}
                          </td>
                          <td className="px-3 py-3 font-mono text-xs">{r.latestCode}{(() => { const lp = payments.filter(p => p.tenantId === r.tenant.id && p.forMonth === monthFilter); if (!lp.length) return null; const anyPending = lp.some(p => isAwaiting(p)); return <div className="mt-0.5">{anyPending ? <span className="text-[10px] font-extrabold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full">⏳ Awaiting approval</span> : <span className="text-[10px] font-extrabold bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded-full">✓ Approved</span>}</div>; })()}</td>
                        </tr>
                      ))}
                      {landlordUnitRows.length === 0 && <tr><td colSpan={10} className="text-center py-8 text-slate-400">No units in selection</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="font-extrabold text-slate-900">💰 Remittance / Payout Statement — {monthLabel(monthFilter)}</h3>
                <div className="mt-4 space-y-2 text-sm">
                  <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>Gross rent collected</span><b>{fmt(landlordStats.collected)}</b></div>
                  <div className="flex justify-between bg-amber-50 p-3 rounded-xl"><span>Management / Agency deduction ({landlordStats.feePct}%)</span><b className="text-amber-800">− {fmt(landlordStats.fee)}</b></div>
                  <div className="flex justify-between bg-red-50 p-3 rounded-xl"><span>Penalties applied this month (info)</span><b>{fmt(landlordStats.penalties)}</b></div>
                  <div className="flex justify-between bg-emerald-50 border border-emerald-200 p-4 rounded-xl text-base"><span className="font-bold">Net landlord payout</span><b className="text-emerald-800 text-lg">{fmt(landlordStats.payout)}</b></div>
                  <div className="bg-slate-900 text-white p-4 rounded-xl">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">Agency Commission Payout Account</div>
                    <div className="font-extrabold mt-1">{landlordStats.payoutInfo.bank} • Paybill {landlordStats.payoutInfo.paybill} • Account {landlordStats.payoutInfo.account}</div>
                    <div className="text-sm text-slate-300">Name: {landlordStats.payoutInfo.name} • Agency fee ({landlordStats.feePct}%) = {fmt(landlordStats.fee)}</div>
                    <div className="text-[11px] text-slate-400 mt-1">Edit per-plot payout details in Plots tab, or global defaults in Backup & Settings.</div>
                  </div>
                </div>
                {(() => {
                  const approvedCollected = payments.filter(p => (landlordPlot === "all" || p.plotName === landlordPlot) && p.forMonth === monthFilter && isApproved(p)).reduce((x, p) => x + p.amount, 0);
                  const pendingCollected = payments.filter(p => (landlordPlot === "all" || p.plotName === landlordPlot) && p.forMonth === monthFilter && isAwaiting(p)).reduce((x, p) => x + p.amount, 0);
                  const stmtRef = `ANR-STM-${(landlordPlot === "all" ? "ALL" : landlordPlot.replace(/[^A-Za-z0-9]+/g, "").slice(0, 8).toUpperCase())}-${monthFilter.replace("-", "")}`;
                  return approvedCollected > 0 ? (
                    <div className="mt-5 flex items-center justify-between gap-3">
                      <div className="text-[11px] text-slate-500">{pendingCollected > 0 && <div className="text-amber-700 font-bold">⏳ {fmt(pendingCollected)} still pending approval (excluded from stamp)</div>}<div className="font-bold text-emerald-700 mt-1">✓ APPROVED COLLECTIONS</div><div>{settings.managerName} • {todayISO()}</div></div>
                      <OfficialStamp kind="approved" refCode={stmtRef} place={landlordPlot === "all" ? "All owned plots" : landlordPlot} stampSrc={stampSrc} />
                    </div>
                  ) : (
                    <div className="mt-5 flex justify-center"><span className="bg-amber-100 text-amber-800 border border-amber-300 text-xs font-extrabold px-4 py-2 rounded-full tracking-wider">⏳ AWAITING ADMIN APPROVAL — NO STAMP</span></div>
                  );
                })()}
                <p className="text-center text-[11px] text-slate-400 mt-4">Generated by {settings.agencyName} • {settings.managerName} ({settings.phone}) • {settings.location}</p>
              </div>
            </div>
          </div>
        )}

        {/* APPROVALS TAB — approve codes sent by caretakers */}
        {activeTab === "approvals" && (() => {
          const pendingAll = payments.filter(p => isAwaiting(p)).sort((a, b) => (a.status === b.status ? 0 : a.status === "Under Review" ? -1 : 1) || b.paymentDate.localeCompare(a.paymentDate));
          const notApprovedRecent = payments.filter(p => p.status === "Not Approved").sort((a, b) => b.paymentDate.localeCompare(a.paymentDate)).slice(0, 10);
          const vacatePending = tenants.filter(t => t.vacateRequestStatus === "Pending Approval");
          const pendingByPlot = uniquePlots.map(name => ({ plot: name, items: pendingAll.filter(p => p.plotName === name) })).filter(g => g.items.length > 0);
          const approvedToday = payments.filter(p => isApproved(p) && p.approvedAt && String(p.approvedAt).slice(0, 10) === todayISO());
          const approveAll = async (items: Payment[]) => {
            if (!items.length) return;
            if (!confirm(`Approve all ${items.length} pending payment(s)?`)) return;
            for (const it of items) { await approvePayment(it.id, true); }
            showToast(`Approved ${items.length} payment(s) — stamps applied`);
          };
          return (
            <div className="space-y-4 mt-4 pb-10">
              <div className="bg-[#0F3D2E] text-white rounded-2xl p-5 shadow-sm flex flex-col sm:flex-row justify-between gap-3 items-start sm:items-center">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">Admin Approval Gate</div>
                  <h3 className="font-extrabold text-xl mt-1">✅ Approve Codes from Caretakers</h3>
                  <p className="text-xs text-emerald-200 mt-0.5">Two-stage flow: entries arrive as <b className="text-white">Pending</b> → optionally <b className="text-white">Under Review</b> → then <b className="text-white">Approved</b> (stamped, counted in payout) or <b className="text-white">Not Approved</b> (caretaker notified with your reason).</p>
                </div>
                <div className="flex gap-2 flex-wrap">
                  <div className="bg-white/10 border border-white/20 rounded-xl px-4 py-2 text-center"><div className="text-2xl font-extrabold text-amber-300">{pendingAll.length}</div><div className="text-[10px] uppercase font-bold text-emerald-200">Pending</div></div>
                  <div className="bg-white/10 border border-white/20 rounded-xl px-4 py-2 text-center"><div className="text-2xl font-extrabold">{fmt(pendingAll.reduce((x, p) => x + p.amount, 0))}</div><div className="text-[10px] uppercase font-bold text-emerald-200">Awaiting</div></div>
                  <div className="bg-white/10 border border-white/20 rounded-xl px-4 py-2 text-center"><div className="text-2xl font-extrabold text-emerald-300">{approvedToday.length}</div><div className="text-[10px] uppercase font-bold text-emerald-200">Approved today</div></div>
                  {pendingAll.length > 0 && <button onClick={() => approveAll(pendingAll)} className="bg-amber-500 text-[#0F3D2E] font-extrabold px-4 py-2.5 rounded-xl text-sm self-center">✓ Approve All ({pendingAll.length})</button>}
                </div>
              </div>

              {/* Vacate requests awaiting Admin */}
              <div className="bg-white rounded-2xl border border-orange-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-orange-100 bg-orange-50 flex justify-between items-center">
                  <div><h4 className="font-extrabold text-slate-900">🚪 Vacate Requests</h4><p className="text-xs text-orange-700">{vacatePending.length} pending — units stay occupied until you approve</p></div>
                </div>
                <div className="divide-y divide-slate-100">
                  {vacatePending.map(t => (
                    <div key={t.id} className="p-4 flex flex-col lg:flex-row lg:items-center gap-3">
                      <div className="w-11 h-11 rounded-full bg-orange-500 text-white flex items-center justify-center font-extrabold shrink-0">{t.fullName.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase()}</div>
                      <div className="flex-1 min-w-0">
                        <div className="font-extrabold">{t.fullName} <span className="text-xs text-slate-500 font-semibold">House {t.houseNo} • {t.plotName} • {unitTypeOf(t)}</span></div>
                        <div className="text-xs text-slate-600 mt-0.5">Requested by <b>{t.vacateRequestedBy || "caretaker"}</b>{t.vacateRequestedAt ? ` on ${new Date(t.vacateRequestedAt).toLocaleDateString("en-KE", { day: "numeric", month: "short" })}` : ""} • Vacate date <b>{t.vacateRequestDate || "—"}</b>{t.vacateRequestNotes ? ` • “${t.vacateRequestNotes}”` : ""}</div>
                        {(() => { const paid = paidForTenant(t.id, monthFilter); const due = tenantTotalDue(t, monthFilter, paid); return <div className="text-[11px] text-slate-500 mt-1">This month: paid {fmt(paid)} of {fmt(due)} • balance <b className={due - paid > 0 ? "text-red-600" : "text-emerald-700"}>{fmt(Math.max(0, due - paid))}</b> • deposit held {fmt(t.securityDeposit)}</div>; })()}
                      </div>
                      <div className="flex gap-1.5 flex-wrap shrink-0">
                        <button onClick={() => reviewVacate(t, "approve")} className="text-xs font-extrabold bg-emerald-600 text-white px-3 py-2 rounded-lg">✓ Approve — mark Vacant</button>
                        <button onClick={() => reviewVacate(t, "reject")} className="text-xs font-bold bg-red-600 text-white px-3 py-2 rounded-lg">✗ Reject</button>
                        {t.phone && <a href={telLink(t.phone)} className="text-xs font-bold bg-slate-100 px-3 py-2 rounded-lg">📞</a>}
                        <button onClick={() => editTenant(t)} className="text-xs font-bold bg-slate-900 text-white px-3 py-2 rounded-lg">Open</button>
                      </div>
                    </div>
                  ))}
                  {vacatePending.length === 0 && <div className="p-6 text-center text-sm text-slate-400">No vacate requests pending</div>}
                </div>
              </div>

              {pendingByPlot.map(g => (
                <div key={g.plot} className="bg-white rounded-2xl border border-amber-200 shadow-sm overflow-hidden">
                  <div className="p-4 border-b border-amber-100 bg-amber-50 flex justify-between items-center">
                    <div><h4 className="font-extrabold text-slate-900">🧑‍🔧 {g.plot}</h4><p className="text-xs text-amber-700">{g.items.length} pending • {fmt(g.items.reduce((x, p) => x + p.amount, 0))}</p></div>
                    <button onClick={() => approveAll(g.items)} className="bg-emerald-600 text-white font-bold px-3 py-2 rounded-lg text-xs">✓ Approve all in {g.plot}</button>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {g.items.map(p => {
                      const t = tenants.find(x => x.id === p.tenantId);
                      const paid = t ? paidForTenant(t.id, p.forMonth) : p.amount;
                      const due = t ? tenantTotalDue(t, p.forMonth, paid) : 0;
                      const dupCode = p.txnCode ? payments.filter(x => x.txnCode && x.txnCode.toLowerCase() === p.txnCode.toLowerCase()).length > 1 : false;
                      return (
                        <div key={p.id} className="p-4 flex flex-col lg:flex-row lg:items-center gap-3">
                          <div className="w-11 h-11 rounded-full bg-amber-500 text-[#0F3D2E] flex items-center justify-center font-extrabold shrink-0">{p.tenantName.split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase()}</div>
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2"><span className="font-extrabold">{p.tenantName}</span><span className="text-xs text-slate-500">House {p.houseNo} • {p.phone || "no phone"}</span><span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${statusBadge(p.status).cls}`}>{statusBadge(p.status).label}</span>{dupCode && <span className="text-[10px] font-extrabold bg-red-100 text-red-700 px-2 py-0.5 rounded-full">⚠ DUPLICATE CODE</span>}{p.reviewNote && <span className="text-[10px] text-sky-700 italic">“{p.reviewNote}”</span>}</div>
                            <div className="text-xs text-slate-600 mt-1">Code <span className="font-mono font-bold bg-slate-900 text-white px-1.5 py-0.5 rounded">{p.txnCode || "— no code —"}</span> • {p.channel} • {p.paymentDate}{p.paidTime ? ` ${p.paidTime}` : ""}{p.payerPhone ? <> • paid from <b>{p.payerPhone}</b>{(() => { const t = tenants.find(x => x.id === p.tenantId); return t && t.phone && last9(t.phone) !== last9(p.payerPhone || "") ? <span className="ml-1 text-[10px] font-extrabold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full" title={`Tenant's phone on file: ${t.phone}`}>⚠ different from tenant phone</span> : null; })()}</> : null} • For {monthLabel(p.forMonth)} • Receipt {p.receiptCode}{p.submittedBy === "caretaker" && <span className="ml-1 text-[10px] font-bold bg-amber-50 text-amber-800 px-1.5 py-0.5 rounded-full border border-amber-200">🧑‍🔧 caretaker</span>}</div>
                            {p.mpesaMessage && <details className="mt-1 text-[11px]"><summary className="cursor-pointer text-sky-700 font-bold">📩 View full M-Pesa message</summary><div className="mt-1 bg-slate-50 border border-slate-200 rounded-lg p-2 whitespace-pre-wrap font-mono text-slate-700">{p.mpesaMessage}</div></details>}
                            {t && <div className="text-[11px] text-slate-500 mt-1">Tenant due {fmt(due)} • paid so far {fmt(paid)} (incl. this) • balance {fmt(Math.max(0, due - paid))}</div>}
                          </div>
                          <div className="text-right shrink-0"><div className="text-xl font-extrabold text-emerald-700">{fmt(p.amount)}</div></div>
                          <div className="flex gap-1.5 shrink-0 flex-wrap">
                            <button onClick={() => approvePayment(p.id, true)} className="text-xs font-extrabold bg-emerald-600 text-white px-3 py-2 rounded-lg">✓ Approve</button>
                            {p.status !== "Under Review" && <button onClick={() => setPaymentStatus(p.id, "review")} className="text-xs font-bold bg-sky-600 text-white px-3 py-2 rounded-lg">🔎 Under Review</button>}
                            <button onClick={() => setPaymentStatus(p.id, "reject")} className="text-xs font-bold bg-red-600 text-white px-3 py-2 rounded-lg">✗ Not Approved</button>
                            <button onClick={() => setReceipt(p)} className="text-xs font-bold bg-slate-900 text-white px-3 py-2 rounded-lg">Receipt</button>
                            <button onClick={() => editPayment(p)} className="text-xs font-bold bg-amber-500 text-[#0F3D2E] px-3 py-2 rounded-lg">Edit</button>
                            {p.phone && <a href={telLink(p.phone)} className="text-xs font-bold bg-slate-100 px-3 py-2 rounded-lg">📞</a>}
                            {p.phone && <a href={waLink(p.phone, `Hello ${p.tenantName}, we received your payment of ${fmt(p.amount)} for House ${p.houseNo}, ${p.plotName}${p.txnCode ? ` (code ${p.txnCode})` : ""}. It is being verified by ${settings.agencyName} and you will get a stamped receipt once approved. — ${settings.managerName} ${settings.phone}`)} target="_blank" rel="noreferrer" className="text-xs font-bold bg-green-500 text-white px-3 py-2 rounded-lg">💬</a>}
                            <button onClick={() => deletePayment(p.id)} className="text-xs font-bold bg-red-50 text-red-700 border border-red-200 px-3 py-2 rounded-lg">Delete</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
              {pendingAll.length === 0 && (
                <div className="bg-white rounded-2xl border border-dashed border-emerald-300 p-12 text-center">
                  <div className="text-4xl">🎉</div>
                  <p className="font-extrabold text-emerald-800 mt-2">All caught up — no pending codes</p>
                  <p className="text-xs text-slate-500 mt-1">New caretaker entries will appear here automatically for your approval.</p>
                </div>
              )}

              {notApprovedRecent.length > 0 && (
                <div className="bg-white rounded-2xl border border-red-200 p-4 shadow-sm">
                  <h4 className="font-extrabold text-red-700 text-sm">✗ Not Approved (recent {notApprovedRecent.length})</h4>
                  <div className="mt-2 space-y-1.5">{notApprovedRecent.map(p => <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-xs bg-red-50 border border-red-100 rounded-lg px-3 py-2"><span><b>{p.tenantName}</b> • H{p.houseNo} • {p.plotName} • {fmt(p.amount)}{p.txnCode ? ` • ${p.txnCode}` : ""}{p.reviewNote ? <span className="text-red-700 italic"> — {p.reviewNote}</span> : null}</span><span className="flex gap-1"><button onClick={() => approvePayment(p.id, true)} className="font-bold bg-emerald-600 text-white px-2 py-1 rounded-lg">Approve after all</button><button onClick={() => setPaymentStatus(p.id, "pending", "")} className="font-bold bg-slate-100 px-2 py-1 rounded-lg">↩ Pending</button></span></div>)}</div>
                </div>
              )}

              {approvedToday.length > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                  <h4 className="font-extrabold text-slate-900 text-sm">Approved today ({approvedToday.length})</h4>
                  <div className="mt-2 flex flex-wrap gap-2">{approvedToday.map(p => <span key={p.id} className="text-[11px] bg-emerald-50 border border-emerald-200 text-emerald-800 px-2 py-1 rounded-full">{p.tenantName} • H{p.houseNo} • {fmt(p.amount)} <button onClick={() => approvePayment(p.id, false)} className="ml-1 text-slate-400 hover:text-red-600" title="Undo">↩</button></span>)}</div>
                </div>
              )}
            </div>
          );
        })()}

        {/* MONEY COLLECTED TAB (Admin + Landlord) */}
        {activeTab === "money" && (
          <div className="space-y-4 mt-4 pb-10">
        {/* 📩 Bulk SMS Paste & Auto-Match — verify payments from phone SMS (Landlord + Admin) */}
        {activeTab === "money" && (roleMode.type === "landlord" || roleMode.type === "admin") && (
          <div className="bg-white rounded-2xl border-2 border-emerald-300 shadow-sm p-4 no-print">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-extrabold text-slate-900 text-lg">📩 Verify Payments from Phone SMS</h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {roleMode.type === "landlord" ? "Benedict Nyatangi — " : ""}Paste one or many copied SMS alerts from your phone (M-Pesa, HFC Paybill 100400, bank alerts). Codes &amp; KSh amounts are extracted automatically and matched against recorded payments.
                </p>
              </div>
              <span className="text-[10px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-1 rounded-full">Auto-stamped ✓ Verified by {roleMode.type === "landlord" ? "Landlord" : "Admin"} SMS</span>
            </div>
            <textarea
              value={smsPaste}
              onChange={e => setSmsPaste(e.target.value)}
              placeholder={`Paste SMS messages here, one per line or all together. Examples:

QK7X9P2M4N Confirmed. Ksh25,000.00 received from WANJIKU MUTHONI 0712345678 on 5/1/27 at 10:12 AM.

HFCB: Paybill 100400 — Ksh 16,000.00 received from MARTIN KARIUKI. Ref: SGH4K2LP9Q.`}
              className="mt-3 w-full border-2 border-slate-300 rounded-xl px-3 py-2.5 text-sm min-h-[130px] font-mono outline-none focus:border-emerald-500"
            />
            <div className="flex flex-wrap gap-2 mt-2">
              <button disabled={smsBusy} onClick={autoMatchSms} className="bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold px-5 py-3 rounded-xl text-sm disabled:opacity-60">{smsBusy ? "Matching…" : "⚡ Auto-Match & Confirm"}</button>
              <button onClick={() => { setSmsPaste(""); setSmsSummary(null); }} className="bg-slate-100 font-bold px-4 py-3 rounded-xl text-sm">Clear</button>
              <button onClick={async () => { const r = await apiGet<any>("/api/settings"); const k = r.ok && r.data ? (r.data.smsWebhookKey || "ANR-SMS-KEY") : "ANR-SMS-KEY"; navigator.clipboard.writeText(`${window.location.origin}/api/payments/sms-webhook  •  key: ${k}`); showToast("Webhook URL & agency key copied — paste into your Android SMS forwarder"); }} className="bg-slate-900 text-white font-bold px-4 py-3 rounded-xl text-sm">🔗 Copy Webhook URL &amp; Key</button>
              <span className="text-[11px] text-slate-500 self-center">Exact match (code + amount) is auto-confirmed &amp; stamped; mismatches are flagged, never auto-approved.</span>
            </div>

            {smsSummary && (
              <div className="mt-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3"><div className="text-[10px] font-extrabold uppercase text-emerald-600">Auto-confirmed</div><div className="text-xl font-extrabold text-emerald-800">{smsSummary.verified}</div></div>
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3"><div className="text-[10px] font-extrabold uppercase text-amber-600">Amount mismatch</div><div className="text-xl font-extrabold text-amber-800">{smsSummary.mismatches}</div></div>
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3"><div className="text-[10px] font-extrabold uppercase text-slate-500">Unmatched codes</div><div className="text-xl font-extrabold text-slate-700">{smsSummary.unmatched}</div></div>
                  <div className="bg-sky-50 border border-sky-200 rounded-xl p-3"><div className="text-[10px] font-extrabold uppercase text-sky-600">Already verified</div><div className="text-xl font-extrabold text-sky-800">{smsSummary.alreadyVerified}</div></div>
                </div>
                <div className="mt-2 text-sm font-extrabold text-slate-800">{smsSummary.verified} payment{smsSummary.verified === 1 ? "" : "s"} auto-confirmed, {smsSummary.mismatches} mismatch{smsSummary.mismatches === 1 ? "" : "es"}{smsSummary.unmatched ? `, ${smsSummary.unmatched} unmatched` : ""}{smsSummary.noAmount ? `, ${smsSummary.noAmount} without an amount` : ""} — {smsSummary.processed} code{smsSummary.processed === 1 ? "" : "s"} read.</div>
                <div className="mt-2 divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
                  {smsSummary.results.map((r: any, i: number) => {
                    const style = r.outcome === "verified" ? "bg-emerald-50" : r.outcome === "mismatch" ? "bg-amber-50" : r.outcome === "already-verified" ? "bg-sky-50" : "bg-white";
                    const badge = r.outcome === "verified" ? "bg-emerald-600 text-white" : r.outcome === "mismatch" ? "bg-amber-500 text-white" : r.outcome === "already-verified" ? "bg-sky-600 text-white" : r.outcome === "no-amount" ? "bg-slate-500 text-white" : "bg-red-600 text-white";
                    const label = r.outcome === "verified" ? "✓ VERIFIED & STAMPED" : r.outcome === "mismatch" ? "⚠ AMOUNT MISMATCH" : r.outcome === "already-verified" ? "✓ ALREADY VERIFIED" : r.outcome === "no-amount" ? "NO AMOUNT" : "✗ NOT IN SYSTEM";
                    return (
                      <div key={`${r.code}-${i}`} className={`${style} px-3 py-2 flex flex-wrap items-center justify-between gap-2`}>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-extrabold text-xs bg-slate-900 text-white px-1.5 py-0.5 rounded">{r.code}</span>
                            <span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ${badge}`}>{label}</span>
                            {r.amount > 0 && <span className="text-xs font-bold">{fmt(r.amount)}</span>}
                          </div>
                          <div className="text-[11px] text-slate-700 mt-0.5">{r.message}</div>
                          {r.tenantName && <div className="text-[10px] text-slate-500">{r.plotName} • House {r.houseNo} • {r.tenantName} • receipt {r.receiptCode}</div>}
                        </div>
                        {r.outcome === "verified" && r.paymentId && <button onClick={() => { const p = payments.find(x => x.id === r.paymentId); if (p) setReceipt(p); }} className="text-[10px] font-bold bg-slate-900 text-white px-2 py-1 rounded-lg">Receipt</button>}
                        {r.outcome === "mismatch" && r.paymentId && <button onClick={() => { const p = payments.find(x => x.id === r.paymentId); if (p) editPayment(p); }} className="text-[10px] font-bold bg-amber-600 text-white px-2 py-1 rounded-lg">Fix amount</button>}
                      </div>
                    );
                  })}
                  {smsSummary.results.length === 0 && <div className="p-4 text-center text-xs text-slate-500">No transaction codes were found in the pasted text. Copy the full SMS including the reference code.</div>}
                </div>
              </div>
            )}
          </div>
        )}


            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm no-print flex flex-col sm:flex-row justify-between gap-3 items-start sm:items-center">
              <div>
                <h3 className="font-extrabold text-slate-900 text-lg">💵 Money Collected — {monthLabel(monthFilter)}</h3>
                <p className="text-xs text-slate-500 mt-0.5">Approved collections are stamped & payout-ready. Pending payments await Admin approval and are shown separately.</p>
              </div>
              <div className="flex gap-2 flex-wrap">
                <select value={moneyPlot} onChange={e => setMoneyPlot(e.target.value)} className="border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-semibold outline-none">
                  <option value="all">All Plots</option>
                  {uniquePlots.map(n => <option key={n} value={n}>{n}</option>)}
                </select>
                <input type="month" value={monthFilter} onChange={e => setMonthFilter(e.target.value)} className="border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-semibold outline-none" />
                <button onClick={() => window.print()} className="bg-[#0F3D2E] text-white font-bold px-4 py-2.5 rounded-xl text-sm">🖨 Print / Save as PDF</button>
                <button onClick={downloadLandlordReport} className="bg-emerald-600 text-white font-bold px-4 py-2.5 rounded-xl text-sm">⬇ Download Report</button>
              </div>
            </div>

            <div id="money-print" className="space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm no-print grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-emerald-50 rounded-2xl border border-emerald-200 p-4"><div className="text-[11px] font-bold uppercase text-emerald-600">✅ Approved Collected</div><div className="text-xl font-extrabold mt-1 text-emerald-800">{fmt(moneyTotals.approved)}</div><div className="text-[11px] text-emerald-600 mt-0.5">Ready for landlord payout</div></div>
                <div className="bg-amber-50 rounded-2xl border border-amber-200 p-4"><div className="text-[11px] font-bold uppercase text-amber-600">⏳ Pending Approval</div><div className="text-xl font-extrabold mt-1 text-amber-800">{fmt(moneyTotals.pending)}</div><div className="text-[11px] text-amber-600 mt-0.5">Awaiting Admin approval</div></div>
                <div className="bg-slate-50 rounded-2xl border border-slate-200 p-4"><div className="text-[11px] font-bold uppercase text-slate-400">Agent Fee ({moneyTotals.feePct}%)</div><div className="text-xl font-extrabold mt-1 text-amber-700">{fmt(moneyTotals.fee)}</div><div className="text-[11px] text-slate-500 mt-0.5">Mgmt / agency deduction</div></div>
                <div className="bg-slate-900 rounded-2xl p-4 text-white"><div className="text-[11px] font-bold uppercase text-slate-400">Net to Landlord</div><div className="text-xl font-extrabold mt-1">{fmt(moneyTotals.payout)}</div><div className="text-[11px] text-emerald-300 mt-0.5">Agent fee → {moneyTotals.payoutInfo.bank} {moneyTotals.payoutInfo.paybill} • Acc {moneyTotals.payoutInfo.account}</div></div>
              </div>

              {/* Hard-copy report (prints clean) */}
              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                <div className="text-center border-b-2 border-[#0F3D2E] pb-4">
                  <img src={logoSrc} alt="Logo" className="w-20 h-20 mx-auto object-contain mb-2 rounded-xl" />
                  <h2 className="font-extrabold text-xl text-[#0F3D2E]">{settings.agencyName}</h2>
                  <p className="text-xs text-slate-500">{settings.location} • Manager: {settings.managerName} • {settings.phone}</p>
                  <span className="inline-block mt-2 bg-emerald-100 text-emerald-700 text-xs font-bold px-3 py-1 rounded-full">LANDLORD PAYMENT REPORT — {activeMoneyPlot === "all" ? "All Plots" : activeMoneyPlot} — {monthLabel(monthFilter)}</span>
                </div>

                <div className="mt-4 text-sm space-y-1">
                  <div className="flex justify-between"><span className="text-slate-500">Plot / Report</span><b>{activeMoneyPlot === "all" ? "All Plots" : activeMoneyPlot} — {monthLabel(monthFilter)}</b></div>
                  <div className="flex justify-between"><span className="text-slate-500">Paybill</span><b>{settings.paybillBank} Paybill {settings.paybillNumber} • Account: {settings.paybillAccount} • {settings.paybillName}</b></div>
                </div>

                <table className="w-full mt-4 text-sm">
                  <thead><tr className="bg-slate-50 text-slate-500 text-xs uppercase"><th className="text-left px-3 py-2">Tenant</th><th className="text-left px-3 py-2">Unit</th><th className="text-right px-3 py-2">Amount Paid</th><th className="text-left px-3 py-2">Reference Code</th><th className="text-center px-3 py-2">Status</th></tr></thead>
                  <tbody>
                    {moneyRows.map(r => (
                      <tr key={r.tenant.id} className="border-t border-slate-100">
                        <td className="px-3 py-2 font-semibold">{r.tenant.fullName}</td>
                        <td className="px-3 py-2">{r.tenant.houseNo}</td>
                        <td className="text-right px-3 py-2 font-bold">{fmt(r.paid)}</td>
                        <td className="px-3 py-2 font-mono text-xs">{r.latest?.txnCode || "—"}</td>
                        <td className="text-center px-3 py-2"><span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${r.latest && isApproved(r.latest) ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{r.latest && isApproved(r.latest) ? "Approved" : "Pending"}</span>{(r.latest as any)?.smsVerifiedAt && <div className="text-[9px] font-extrabold text-emerald-700 mt-0.5">✓ SMS</div>}</td>
                      </tr>
                    ))}
                    {moneyRows.length === 0 && <tr><td colSpan={5} className="text-center py-8 text-slate-400">No payments recorded this month</td></tr>}
                  </tbody>
                </table>

                <div className="mt-4 space-y-2 text-sm">
                  <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>Total Collected (Approved)</span><b>{fmt(moneyTotals.approved)}</b></div>
                  <div className="flex justify-between bg-amber-50 p-3 rounded-xl"><span>Pending (not yet approved — excluded)</span><b className="text-amber-800">{fmt(moneyTotals.pending)}</b></div>
                  <div className="flex justify-between bg-amber-50 p-3 rounded-xl"><span>Agent Fee ({moneyTotals.feePct}%)</span><b className="text-amber-800">− {fmt(moneyTotals.fee)}</b></div>
                  <div className="flex justify-between bg-red-50 p-3 rounded-xl"><span>Penalties / Deductions</span><b>{fmt(moneyTotals.penalties)}</b></div>
                  <div className="flex justify-between bg-emerald-50 border border-emerald-200 p-4 rounded-xl text-base"><span className="font-bold">Net Remittance to Landlord</span><b className="text-emerald-800 text-lg">{fmt(moneyTotals.payout)}</b></div>
                  <div className="bg-slate-900 text-white p-4 rounded-xl text-center"><div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">Agency Commission Payout Account</div><div className="font-extrabold mt-1">{moneyTotals.payoutInfo.bank} • Paybill {moneyTotals.payoutInfo.paybill} • Account {moneyTotals.payoutInfo.account}</div><div className="text-sm text-slate-300">Name: {moneyTotals.payoutInfo.name} • Agent fee ({moneyTotals.feePct}%) = {fmt(moneyTotals.fee)}</div></div>
                </div>

                <div className="mt-3 flex justify-center"><StampChip kind="statement" refCode={`ANR-STM-${(activeMoneyPlot === "all" ? "ALL" : activeMoneyPlot.replace(/[^A-Za-z0-9]+/g, "").slice(0, 8).toUpperCase())}-${monthFilter.replace("-", "")}`} dateText={todayISO()} /></div>
                {moneyTotals.approved > 0 ? (
                  <div className="mt-4 flex items-center justify-end gap-4">
                    <div className="text-right text-[11px] text-slate-500"><div className="font-bold text-emerald-700">APPROVED BY ADMIN</div><div>{settings.managerName} • {todayISO()}</div></div>
                    <OfficialStamp kind="approved" refCode={`ANR-STM-${(activeMoneyPlot === "all" ? "ALL" : activeMoneyPlot.replace(/[^A-Za-z0-9]+/g, "").slice(0, 8).toUpperCase())}-${monthFilter.replace("-", "")}`} place={activeMoneyPlot === "all" ? "All plots" : activeMoneyPlot} stampSrc={stampSrc} />
                  </div>
                ) : (
                  <div className="mt-5 flex justify-center"><span className="bg-amber-100 text-amber-800 border border-amber-300 text-xs font-extrabold px-4 py-2 rounded-full tracking-wider">⏳ AWAITING ADMIN APPROVAL — NO STAMP</span></div>
                )}

                <p className="text-center text-[10px] text-slate-400 mt-5 border-t border-slate-100 pt-3">Generated on {todayISO()} • {settings.agencyName} • {settings.managerName}</p>
              </div>

              <p className="text-[11px] text-slate-400 text-center no-print">Tip: use Print / Save as PDF to make a physical hard copy. The stamp appears once collections are approved.</p>
            </div>
          </div>
        )}

        {/* VACANT UNITS TAB */}
        {activeTab === "vacant" && (
          <div className="space-y-4 mt-4 pb-10">
            <div className="grid lg:grid-cols-3 gap-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm h-fit">
                <h3 className="font-extrabold text-slate-900 text-lg">{editingVacantId ? "✏️ Edit Vacant Unit" : "➕ Add Vacant Unit"}</h3>
                <p className="text-xs text-slate-500 mt-1">Track vacant/available units even without a tenant. Assign one to create a tenant in minutes.</p>
                <form onSubmit={handleVacantSave} className="mt-4 space-y-3">
                  <div>
                    <label className="text-xs font-bold text-slate-600">Plot *</label>
                    <select value={vacantForm.plotName} onChange={e => setVacantForm({ ...vacantForm, plotName: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none" required>
                      <option value="">Select plot...</option>
                      {uniquePlots.map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-bold text-slate-600">House / Unit Code *</label>
                      <input value={vacantForm.houseNo} onChange={e => setVacantForm({ ...vacantForm, houseNo: e.target.value })} placeholder="e.g. 1" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none" required />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-600">Unit Type</label>
                      <select value={vacantForm.unitType} onChange={e => setVacantForm({ ...vacantForm, unitType: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none" required>
                        {UNIT_TYPES.map(ut => <option key={ut} value={ut}>{unitTypeIcon(ut)} {ut}</option>)}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-600">Monthly Rent (KSh)</label>
                    <input type="number" value={vacantForm.monthlyRent} onChange={e => setVacantForm({ ...vacantForm, monthlyRent: e.target.value })} placeholder="18000" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none" />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-600">Status</label>
                    <select value={vacantForm.status} onChange={e => setVacantForm({ ...vacantForm, status: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none">
                      <option>Ready to Let</option><option>Cleaning/Repairs</option><option>Under Offer</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-600">Notes</label>
                    <input value={vacantForm.notes} onChange={e => setVacantForm({ ...vacantForm, notes: e.target.value })} placeholder="Optional notes" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none" />
                  </div>
                  <div className="grid grid-cols-2 gap-3 bg-sky-50 border border-sky-200 rounded-xl p-3">
                    <div>
                      <label className="text-xs font-bold text-slate-600">💧 Water Type</label>
                      <select value={vacantForm.waterType} onChange={e => setVacantForm({ ...vacantForm, waterType: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2 text-sm outline-none bg-white">{METER_TYPES.map(m => <option key={m}>{m}</option>)}</select>
                      <input value={vacantForm.waterMeterNo} onChange={e => setVacantForm({ ...vacantForm, waterMeterNo: e.target.value })} placeholder="Meter no." className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-1.5 text-xs outline-none bg-white" />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-600">⚡ Power Type</label>
                      <select value={vacantForm.powerType} onChange={e => setVacantForm({ ...vacantForm, powerType: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2 text-sm outline-none bg-white">{METER_TYPES.map(m => <option key={m}>{m}</option>)}</select>
                      <input value={vacantForm.powerMeterNo} onChange={e => setVacantForm({ ...vacantForm, powerMeterNo: e.target.value })} placeholder="Meter / sub-meter no." className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-1.5 text-xs outline-none bg-white" />
                    </div>
                  </div>
                  <label className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl p-3 cursor-pointer">
                    <span className="text-xs font-extrabold text-slate-700">🧑‍🔧 Caretaker Room Available</span>
                    <span className="flex items-center gap-2"><span className={`text-[11px] font-bold ${vacantForm.caretakerRoom ? "text-emerald-700" : "text-slate-400"}`}>{vacantForm.caretakerRoom ? "Yes" : "No"}</span><input type="checkbox" checked={vacantForm.caretakerRoom} onChange={e => setVacantForm({ ...vacantForm, caretakerRoom: e.target.checked })} className="w-5 h-5 accent-emerald-600" /></span>
                  </label>
                  {vacantForm.caretakerRoom && <input value={vacantForm.caretakerRoomNotes} onChange={e => setVacantForm({ ...vacantForm, caretakerRoomNotes: e.target.value })} placeholder="Caretaker room notes (optional)" className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none" />}
                  <div className="flex gap-2">
                    <button type="submit" className="flex-1 bg-[#0F3D2E] text-white font-bold py-3 rounded-xl text-sm">{editingVacantId ? "Save Changes" : "Add Vacant Unit"}</button>
                    {editingVacantId && <button type="button" onClick={() => { setEditingVacantId(null); setVacantForm({ ...EMPTY_VFORM }); }} className="px-4 bg-slate-100 font-bold rounded-xl text-sm">Cancel</button>}
                  </div>
                </form>
              </div>
              <div className="lg:col-span-2 space-y-3">
                {uniquePlots.map(plotName => {
                  const units = vacantUnits.filter(v => v.plotName === plotName);
                  if (!units.length) return null;
                  return (
                    <div key={plotName} className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                      <div className="p-4 border-b border-slate-100"><h4 className="font-extrabold text-slate-900">{plotName} <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full ml-1">{units.length} vacant</span></h4></div>
                      <table className="w-full text-sm">
                        <thead className="bg-slate-50 text-slate-500 text-xs uppercase"><tr><th className="text-left px-4 py-2">House</th><th className="text-left px-3 py-2">Type</th><th className="text-right px-3 py-2">Rent</th><th className="text-center px-3 py-2">Status</th><th className="text-left px-3 py-2">Notes</th><th className="text-center px-3 py-2">Actions</th></tr></thead>
                        <tbody>
                          {units.map(v => (
                            <tr key={v.id} className="border-t border-slate-100 hover:bg-slate-50">
                              <td className="px-4 py-3 font-bold">{v.houseNo}</td>
                              <td className="px-3 py-3"><span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${unitTypeCls(unitTypeOf(v))}`}>{unitTypeIcon(unitTypeOf(v))} {unitTypeOf(v)}</span><div className="flex gap-1 mt-1"><span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${meterCls(waterTypeOf(v))}`}>💧{waterTypeOf(v)}</span><span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${meterCls(powerTypeOf(v))}`}>⚡{powerTypeOf(v)}</span>{hasCaretakerRoom(v) && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-teal-100 text-teal-800">🧑‍🔧</span>}</div></td>
                              <td className="text-right px-3 py-3 font-semibold">{fmt(v.monthlyRent)}</td>
                              <td className="text-center px-3 py-3"><span className={`text-xs font-bold px-2 py-1 rounded-full ${v.status === "Ready to Let" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{v.status}</span></td>
                              <td className="px-3 py-3 text-xs text-slate-500 max-w-[160px] truncate">{v.notes}</td>
                              <td className="text-center px-3 py-3 whitespace-nowrap">
                                <button onClick={() => assignVacantTenant(v)} className="text-xs font-bold bg-emerald-600 text-white px-2 py-1.5 rounded-lg mr-1">Assign Tenant</button>
                                <button onClick={() => copyHouseInfo(v)} className="text-xs font-bold bg-slate-100 text-slate-700 px-2 py-1.5 rounded-lg mr-1">Copy Info</button>
                                <button onClick={() => { setEditingVacantId(v.id); setVacantForm({ plotName: v.plotName, houseNo: v.houseNo, unitType: unitTypeOf(v), monthlyRent: String(v.monthlyRent), status: v.status, notes: v.notes, caretakerRoom: hasCaretakerRoom(v), caretakerRoomNotes: v.caretakerRoomNotes || "", waterType: waterTypeOf(v), waterMeterNo: v.waterMeterNo || "", powerType: powerTypeOf(v), powerMeterNo: v.powerMeterNo || "" }); }} className="text-xs font-bold bg-amber-500 text-[#0F3D2E] px-2 py-1.5 rounded-lg mr-1">Edit</button>
                                <button onClick={() => deleteVacant(v.id)} className="text-xs font-bold bg-red-50 text-red-700 border border-red-200 px-2 py-1.5 rounded-lg">Delete</button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })}
                {vacantUnits.length === 0 && <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center text-slate-400">No vacant units yet — add one using the form. Tenants who vacate can also be tracked here.</div>}
              </div>
            </div>
          </div>
        )}

        {/* PLOTS TAB */}
        {activeTab === "plots" && (
          <div className="grid lg:grid-cols-3 gap-4 mt-4 pb-10">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm h-fit">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-slate-900 text-lg">{editingPlotId ? "✏️ Edit Plot" : "Add New Plot"}</h3>
                {editingPlotId && <span className="text-[11px] font-bold bg-amber-100 text-amber-800 px-2 py-1 rounded-full">EDIT MODE</span>}
              </div>
              <p className="text-xs text-slate-500 mt-1">{editingPlotId ? "Renaming a plot updates all its tenants & payments automatically." : "Plots group housing units. Tenants auto-create plots too."}</p>
              <form onSubmit={addPlot} className="mt-4 space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-600">Plot Name *</label>
                  <input value={newPlot.name} onChange={e => setNewPlot({ ...newPlot, name: e.target.value })} placeholder="e.g. Ambua Heights - Block C" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none" required />
                </div>
                <div>
                  <label className="text-xs font-bold text-slate-600">Location</label>
                  <input value={newPlot.location} onChange={e => setNewPlot({ ...newPlot, location: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none" />
                </div>
                <div className="bg-teal-50 border border-teal-200 rounded-xl p-3 space-y-2">
                  <label className="flex items-center justify-between cursor-pointer">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-teal-800">🧑‍🔧 Caretaker Room Available (plot level)</span>
                    <span className="flex items-center gap-2"><span className={`text-[11px] font-bold ${newPlot.caretakerRoom ? "text-emerald-700" : "text-slate-400"}`}>{newPlot.caretakerRoom ? "Yes" : "No"}</span><input type="checkbox" checked={newPlot.caretakerRoom} onChange={e => setNewPlot({ ...newPlot, caretakerRoom: e.target.checked })} className="w-5 h-5 accent-emerald-600" /></span>
                  </label>
                  {newPlot.caretakerRoom && (
                    <div className="grid grid-cols-2 gap-2">
                      <input value={newPlot.caretakerName} onChange={e => setNewPlot({ ...newPlot, caretakerName: e.target.value })} placeholder="Caretaker name" className="border border-slate-300 rounded-lg px-2 py-2 text-sm outline-none bg-white" />
                      <input value={newPlot.caretakerPhone} onChange={e => setNewPlot({ ...newPlot, caretakerPhone: e.target.value })} placeholder="Caretaker phone" className="border border-slate-300 rounded-lg px-2 py-2 text-sm outline-none bg-white" />
                      <input value={newPlot.caretakerRoomNotes} onChange={e => setNewPlot({ ...newPlot, caretakerRoomNotes: e.target.value })} placeholder="Notes (e.g. ground floor, next to gate)" className="col-span-2 border border-slate-300 rounded-lg px-2 py-2 text-sm outline-none bg-white" />
                    </div>
                  )}
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">🏦 Landlord Payout / Agency Commission Account (per plot)</div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className="text-[11px] font-bold text-slate-600">Bank</label><input value={newPlot.landlordBank} onChange={e => setNewPlot({ ...newPlot, landlordBank: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-2 text-sm outline-none bg-white" /></div>
                    <div><label className="text-[11px] font-bold text-slate-600">Paybill</label><input value={newPlot.landlordPaybill} onChange={e => setNewPlot({ ...newPlot, landlordPaybill: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-2 text-sm outline-none bg-white" /></div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className="text-[11px] font-bold text-slate-600">Account No.</label><input value={newPlot.landlordAccount} onChange={e => setNewPlot({ ...newPlot, landlordAccount: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-2 text-sm outline-none bg-white" /></div>
                    <div><label className="text-[11px] font-bold text-slate-600">Landlord Name (Account Name)</label><input value={newPlot.landlordName} onChange={e => setNewPlot({ ...newPlot, landlordName: e.target.value })} placeholder="Benedict Nyatangi" className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-2 text-sm outline-none bg-white" /></div>
                  </div>
                  <div><label className="text-[11px] font-bold text-slate-600">Management Fee %</label><input type="number" value={newPlot.managementFeePercent} onChange={e => setNewPlot({ ...newPlot, managementFeePercent: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-2 text-sm outline-none bg-white" /></div>
                  <div className="grid grid-cols-2 gap-2">
                    <div><label className="text-[11px] font-bold text-slate-600">Landlord ID / Reg No. (agreements)</label><input value={newPlot.landlordIdNo} onChange={e => setNewPlot({ ...newPlot, landlordIdNo: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-2 text-sm outline-none bg-white" /></div>
                    <div><label className="text-[11px] font-bold text-slate-600">Landlord phone</label><input value={newPlot.landlordPhone} onChange={e => setNewPlot({ ...newPlot, landlordPhone: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-2 text-sm outline-none bg-white" /></div>
                  </div>
                  <div><label className="text-[11px] font-bold text-slate-600">🧑‍🔧 Caretaker PIN (4-digit)</label><input value={newPlot.caretakerPin} onChange={e => setNewPlot({ ...newPlot, caretakerPin: e.target.value.replace(/\D/g, "").slice(0, 4) })} placeholder="1234" className="mt-1 w-full border border-slate-300 rounded-lg px-2 py-2 text-sm outline-none bg-white" /></div>
                </div>
                <div className="flex gap-2">
                  <button type="submit" className="flex-1 bg-[#0F3D2E] text-white font-bold py-3 rounded-xl text-sm">{editingPlotId ? "Save Plot Changes" : "Add Plot"}</button>
                  {editingPlotId && <button type="button" onClick={resetPlotForm} className="px-4 bg-slate-100 font-bold rounded-xl text-sm">Cancel</button>}
                </div>
              </form>
              <div className="mt-6 bg-slate-50 rounded-xl p-4">
                <h4 className="font-bold text-sm">How plots work</h4>
                <ul className="text-xs text-slate-600 mt-2 space-y-1 list-disc pl-4">
                  <li>Each plot contains multiple housing units (houses/flats).</li>
                  <li>Filter by plot to see KPIs for that plot only.</li>
                  <li>Plot performance shows expected vs collected rent.</li>
                </ul>
              </div>
            </div>
            <div className="lg:col-span-2 grid sm:grid-cols-2 gap-3">
              {plotStats.map(s => (
                <div key={s.plot} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                  <div className="flex justify-between items-start">
                    <div>
                      <h4 className="font-extrabold text-slate-900">{s.plot}</h4>
                      <p className="text-xs text-slate-500">{s.active} active • {s.units} total units</p>
                      {(() => { const pl = plots.find(x => x.name === s.plot); const byType = UNIT_TYPES.map(ut => [ut, tenants.filter(t => t.plotName === s.plot && unitTypeOf(t) === ut).length] as const).filter(([, n]) => n > 0); return <div className="flex flex-wrap gap-1 mt-1">{byType.map(([ut, n]) => <span key={ut} className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ${unitTypeCls(ut)}`}>{unitTypeIcon(ut)} {n} {ut}</span>)}{pl?.caretakerRoom ? <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-teal-100 text-teal-800" title={pl.caretakerRoomNotes || ""}>🧑‍🔧 Caretaker room{pl.caretakerName ? `: ${pl.caretakerName}` : ""}{pl.caretakerPhone ? ` ${pl.caretakerPhone}` : ""}</span> : <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500">No caretaker room</span>}</div>; })()}
                    </div>
                    <span className={`text-xs font-bold px-2 py-1 rounded-full ${s.rate >= 80 ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{s.rate}%</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 mt-4 text-center">
                    <div className="bg-slate-50 rounded-lg p-2"><div className="text-[10px] font-bold uppercase text-slate-400">Expected</div><div className="font-bold text-sm">{fmt(s.expected)}</div></div>
                    <div className="bg-emerald-50 rounded-lg p-2"><div className="text-[10px] font-bold uppercase text-emerald-600">Collected</div><div className="font-bold text-sm text-emerald-700">{fmt(s.collected)}</div></div>
                    <div className="bg-red-50 rounded-lg p-2"><div className="text-[10px] font-bold uppercase text-red-500">Balance</div><div className="font-bold text-sm text-red-700">{fmt(s.balance)}</div></div>
                  </div>
                  <div className="mt-3 h-2 bg-slate-100 rounded-full overflow-hidden"><div className="h-full bg-emerald-500" style={{ width: `${s.rate}%` }} /></div>
                  <div className="flex gap-2 mt-4">
                    <button onClick={() => { setPlotFilter(s.plot); setActiveTab("overview"); }} className="flex-1 bg-[#0F3D2E] text-white text-xs font-bold py-2 rounded-lg">View</button>
                    <button onClick={() => { const p = plots.find(x => x.name === s.plot); if (p) editPlot(p); else showToast("Plot not in registry — add it first via form"); }} className="bg-amber-500 text-[#0F3D2E] text-xs font-bold px-3 py-2 rounded-lg">Edit</button>
                    <button onClick={() => { const p = plots.find(x => x.name === s.plot); if (p) deletePlot(p.id, s.plot); else showToast("Plot not in registry — delete tenants first"); }} className="bg-red-50 text-red-700 border border-red-200 text-xs font-bold px-3 py-2 rounded-lg">Delete</button>
                  </div>
                </div>
              ))}
              {plotStats.length === 0 && <div className="sm:col-span-2 bg-white rounded-2xl border border-dashed p-10 text-center text-slate-400">No plots yet</div>}
            </div>
          </div>
        )}

        {/* BACKUP TAB */}
        {activeTab === "backup" && (
          <div className="grid lg:grid-cols-2 gap-4 mt-4 pb-10">
            <div className="space-y-4">
              <div className="bg-[#0F3D2E] text-white rounded-2xl p-5 shadow-sm">
                <h3 className="font-extrabold text-lg">🚀 Start Using — Your Edit Mandate</h3>
                <p className="text-emerald-200 text-xs mt-1">You can edit <b className="text-white">everything</b> below — no locks, no approvals. Changes save instantly and sync to cloud.</p>
                <ol className="mt-3 space-y-1.5 text-xs text-emerald-100 list-decimal pl-4">
                  <li><b className="text-white">Edit agency info</b> here → header & receipts update live.</li>
                  <li><b className="text-white">Plots tab</b> → Add / Edit / Delete plots (rename cascades to tenants).</li>
                  <li><b className="text-white">Tenants tab</b> → Add / Edit / Delete any tenant, change rent, deposit, status.</li>
                  <li><b className="text-white">Payments tab</b> → Record, Edit, Delete any payment; paste M-Pesa SMS to auto-fill.</li>
                  <li><b className="text-white">Backup</b> → Export JSON/CSV regularly. Works offline — syncs when online.</li>
                </ol>
                <div className="flex gap-2 mt-4">
                  <button onClick={() => setActiveTab("plots")} className="flex-1 bg-amber-500 text-[#0F3D2E] font-bold py-2 rounded-lg text-xs">Go to Plots →</button>
                  <button onClick={() => setActiveTab("tenants")} className="flex-1 bg-white text-[#0F3D2E] font-bold py-2 rounded-lg text-xs">Add Tenants →</button>
                </div>
              </div>

              {/* Brand: Logo + Official Stamp uploaders */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="font-extrabold text-slate-900 text-lg">🎨 Brand Logo & Official Stamp</h3>
                <p className="text-xs text-slate-500 mt-0.5">Your Ambua Nest Realty logo and stamp are pre-loaded. Upload your own originals to replace them — saved as Base64 so they persist across reloads, backups and devices.</p>
                <div className="grid sm:grid-cols-2 gap-4 mt-4">
                  <div className="border border-slate-200 rounded-xl p-4 text-center bg-slate-50">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">Agency Logo</div>
                    <img src={logoSrc} alt="Logo preview" className="w-28 h-28 mx-auto mt-3 rounded-2xl object-cover bg-black shadow" />
                    <p className="text-[11px] text-slate-500 mt-2">Header badge • favicon/app icon • faded watermark on every view</p>
                    <label className="inline-block mt-3 bg-[#0F3D2E] text-white font-bold px-4 py-2 rounded-xl text-xs cursor-pointer">
                      ⬆ Upload Agency Logo
                      <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) readImageFile(f, d => saveImageData("logoData", d)); e.currentTarget.value = ""; }} />
                    </label>
                    {settings.logoData && <button onClick={() => saveImageData("logoData", "")} className="block mx-auto mt-2 text-[11px] font-bold text-red-600">Reset to default logo</button>}
                  </div>
                  <div className="border border-slate-200 rounded-xl p-4 text-center bg-slate-50">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">Official Stamp</div>
                    <img src={stampSrc} alt="Stamp preview" className="w-28 h-28 mx-auto mt-3 object-contain rotate-[-8deg]" />
                    <p className="text-[11px] text-slate-500 mt-2">Stamped on <b>approved</b> tenant receipts & landlord statements only</p>
                    <label className="inline-block mt-3 bg-emerald-600 text-white font-bold px-4 py-2 rounded-xl text-xs cursor-pointer">
                      ⬆ Upload Official Stamp
                      <input type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) readImageFile(f, d => saveImageData("stampData", d)); e.currentTarget.value = ""; }} />
                    </label>
                    {settings.stampData && <button onClick={() => saveImageData("stampData", "")} className="block mx-auto mt-2 text-[11px] font-bold text-red-600">Reset to default stamp</button>}
                  </div>
                </div>
                <div className="mt-3 text-[11px] bg-amber-50 border border-amber-200 text-amber-800 rounded-lg p-2">Stamp rule: <b>Pending</b> payments (from caretakers) show "AWAITING ADMIN APPROVAL" instead of the stamp. Approve them in the <b>✅ Approvals</b> tab to stamp.</div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="font-extrabold text-slate-900 text-lg">✏️ Agency Header & Receipt Settings — Edit Here</h3>
                <p className="text-xs text-slate-500">Shown on header and printed receipts. Edit and Save — no restart needed.</p>
                <form onSubmit={saveSettings} className="mt-4 space-y-3">
                  <div><label className="text-xs font-bold text-slate-600">Agency Name</label><input value={sForm.agencyName} onChange={e => setSForm({ ...sForm, agencyName: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none" /></div>
                  <div><label className="text-xs font-bold text-slate-600">Agent / Manager Account Name (Beavon Atambo)</label><input value={sForm.managerName} onChange={e => setSForm({ ...sForm, managerName: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none" /></div>
                  <div className="grid grid-cols-2 gap-3">
                    <div><label className="text-xs font-bold text-slate-600">Phone</label><input value={sForm.phone} onChange={e => setSForm({ ...sForm, phone: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none" /></div>
                    <div><label className="text-xs font-bold text-slate-600">Location</label><input value={sForm.location} onChange={e => setSForm({ ...sForm, location: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none" /></div>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-3">
                    <div className="text-xs font-extrabold text-emerald-800 uppercase tracking-wider">🏦 Rent Paybill — All 3 Plots (Edit Here)</div>
                    <div className="grid grid-cols-2 gap-3">
                      <div><label className="text-xs font-bold text-slate-600">Bank</label><input value={sForm.paybillBank || ""} onChange={e => setSForm({ ...sForm, paybillBank: e.target.value })} placeholder="HFCB" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none bg-white" /></div>
                      <div><label className="text-xs font-bold text-slate-600">Paybill / Business No.</label><input value={sForm.paybillNumber || ""} onChange={e => setSForm({ ...sForm, paybillNumber: e.target.value })} placeholder="100400" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none bg-white" /></div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div><label className="text-xs font-bold text-slate-600">Account Number</label><input value={sForm.paybillAccount || ""} onChange={e => setSForm({ ...sForm, paybillAccount: e.target.value })} placeholder="Benom" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none bg-white" /></div>
                      <div><label className="text-xs font-bold text-slate-600">Account Name</label><input value={sForm.paybillName || ""} onChange={e => setSForm({ ...sForm, paybillName: e.target.value })} placeholder="Benom Enterprises" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none bg-white" /></div>
                    </div>
                    <div className="text-[11px] text-emerald-800 bg-white rounded-lg p-2">Preview: <b>{sForm.paybillBank || "HFCB"} Paybill {sForm.paybillNumber || "100400"} • Account: {sForm.paybillAccount || "Benom"} • Name: {sForm.paybillName || "Benom Enterprises"}</b> — shown in header, reminders & receipts</div>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-600">💬 Full-Payment Message Template</label>
                    <p className="text-[11px] text-slate-500 mt-0.5">Placeholders: {"{tenantName} {agencyName} {plotName} {houseNo} {monthLabel} {rent} {electricity} {water} {penalty} {totalDue} {amountPaid} {balance} {receiptCode} {paymentDate} {dueDate} {paybillBank} {paybillNumber} {paybillAccount} {paybillName} {managerName} {phone} {location} {txnCode} {channel} {unitType} {waterType} {powerType} {caretakerRoom} {unitSummary}"}</p>
                    <textarea value={sForm.messageTemplate || ""} onChange={e => setSForm({ ...sForm, messageTemplate: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none min-h-[140px] font-mono" />
                    <button type="button" onClick={() => setSForm({ ...sForm, messageTemplate: DEFAULT_TEMPLATE })} className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-full mt-1">Reset to Default Template</button>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-600">⏰ Rent Reminder Message Template</label>
                    <p className="text-[11px] text-slate-500 mt-0.5">Placeholders: {"{tenantName} {agencyName} {plotName} {houseNo} {monthLabel} {rent} {electricity} {water} {penalty} {penaltyLine} {totalDue} {amountPaid} {balance} {dueDate} {daysOverdue} {overdueLine} {paybillBank} {paybillNumber} {paybillAccount} {paybillName} {managerName} {phone} {location} {unitType} {waterType} {powerType} {caretakerRoom} {unitSummary}"}</p>
                    <textarea value={sForm.reminderTemplate || ""} onChange={e => setSForm({ ...sForm, reminderTemplate: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none min-h-[140px] font-mono" />
                    <button type="button" onClick={() => setSForm({ ...sForm, reminderTemplate: DEFAULT_REMINDER })} className="text-[11px] font-bold text-orange-700 bg-orange-50 px-2 py-1 rounded-full mt-1">Reset to Default Reminder</button>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-2">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">📩 SMS Forwarder Webhook (optional)</div>
                    <p className="text-[11px] text-slate-600">If you use an Android SMS-forwarder app, point it at <code className="bg-white px-1 rounded">/api/payments/sms-webhook</code> with this key (header <code className="bg-white px-1 rounded">x-agency-key</code>). It runs the same auto-match logic.</p>
                    <div className="flex gap-2">
                      <input value={sForm.smsWebhookKey || ""} onChange={e => setSForm({ ...sForm, smsWebhookKey: e.target.value })} placeholder="ANR-SMS-KEY" className="flex-1 border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none bg-white font-mono" />
                      <button type="button" onClick={() => setSForm({ ...sForm, smsWebhookKey: `ANR-${Math.random().toString(36).slice(2, 10).toUpperCase()}` })} className="bg-emerald-600 text-white font-bold px-3 rounded-xl text-xs">Generate</button>
                    </div>
                  </div>
                  <div className="bg-slate-900 text-white rounded-xl p-3 space-y-3">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-slate-300">🏦 Landlord Payout / Agency Commission Account (Global Defaults)</div>
                    <div className="grid grid-cols-2 gap-3">
                      <div><label className="text-xs font-bold text-slate-300">Bank</label><input value={sForm.landlordBank || ""} onChange={e => setSForm({ ...sForm, landlordBank: e.target.value })} placeholder="Equity Bank" className="mt-1 w-full border border-slate-600 rounded-xl px-3 py-2.5 text-sm outline-none bg-slate-800 text-white" /></div>
                      <div><label className="text-xs font-bold text-slate-300">Paybill</label><input value={sForm.landlordPaybill || ""} onChange={e => setSForm({ ...sForm, landlordPaybill: e.target.value })} placeholder="247247" className="mt-1 w-full border border-slate-600 rounded-xl px-3 py-2.5 text-sm outline-none bg-slate-800 text-white" /></div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div><label className="text-xs font-bold text-slate-300">Account No.</label><input value={sForm.landlordAccount || ""} onChange={e => setSForm({ ...sForm, landlordAccount: e.target.value })} placeholder="407352" className="mt-1 w-full border border-slate-600 rounded-xl px-3 py-2.5 text-sm outline-none bg-slate-800 text-white" /></div>
                      <div><label className="text-xs font-bold text-slate-300">Landlord Name (Account Name)</label><input value={sForm.landlordName || ""} onChange={e => setSForm({ ...sForm, landlordName: e.target.value })} placeholder="Benedict Nyatangi" className="mt-1 w-full border border-slate-600 rounded-xl px-3 py-2.5 text-sm outline-none bg-slate-800 text-white" /></div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div><label className="text-xs font-bold text-slate-300">Management Fee %</label><input type="number" value={sForm.managementFeePercent ?? 10} onChange={e => setSForm({ ...sForm, managementFeePercent: Number(e.target.value) })} className="mt-1 w-full border border-slate-600 rounded-xl px-3 py-2.5 text-sm outline-none bg-slate-800 text-white" /></div>
                      <div><label className="text-xs font-bold text-slate-300">Caretaker PIN (default)</label><input value={sForm.caretakerPin || ""} onChange={e => setSForm({ ...sForm, caretakerPin: e.target.value.replace(/\D/g, "").slice(0, 4) })} placeholder="1234" className="mt-1 w-full border border-slate-600 rounded-xl px-3 py-2.5 text-sm outline-none bg-slate-800 text-white" /></div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="hidden"><label className="text-xs font-bold text-slate-300">Admin PIN (not used — Admin is password-free)</label><input value={sForm.adminPin || ""} onChange={e => setSForm({ ...sForm, adminPin: e.target.value.replace(/\D/g, "").slice(0, 4) })} placeholder="1234" className="mt-1 w-full border border-slate-600 rounded-xl px-3 py-2.5 text-sm outline-none bg-slate-800 text-white" /></div>
                      <div><label className="text-xs font-bold text-slate-300">Landlord PIN (4-digit)</label><input value={sForm.landlordPin || ""} onChange={e => setSForm({ ...sForm, landlordPin: e.target.value.replace(/\D/g, "").slice(0, 4) })} placeholder="1234" className="mt-1 w-full border border-slate-600 rounded-xl px-3 py-2.5 text-sm outline-none bg-slate-800 text-white" /></div>
                    </div>
                    <div className="text-[11px] text-slate-400">Per-plot payout overrides in Plots tab. Per-plot Caretaker PINs in Plots tab. All PINs 4-digit, required on startup.</div>
                  </div>
                  <button type="submit" className="w-full bg-[#0F3D2E] text-white font-bold py-3 rounded-xl text-sm">Save Settings & Templates</button>
                </form>
              </div>

              {/* Role Links & PINs */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="font-extrabold text-slate-900 text-lg">🔗 Role Links & PINs — Copy & Send on WhatsApp</h3>
                <p className="text-xs text-slate-500 mt-1">Each link loads ONLY that role's view (no Admin tabs). PIN required on startup. Edit PINs here (Admin/Landlord) or per-plot in Plots tab.</p>
                <div className="mt-4 space-y-3">
                  <div className="bg-slate-900 text-white rounded-xl p-4">
                    <div className="flex flex-col sm:flex-row justify-between gap-2">
                      <div><div className="font-extrabold">👑 Admin / Manager (Full Access — password-free, no PIN)</div><div className="text-xs text-slate-300 font-mono break-all">{roleShareLink("admin")}</div></div>
                      <div className="flex gap-2 shrink-0 items-start">
                        <input value={sForm.adminPin || ""} onChange={e => setSForm({ ...sForm, adminPin: e.target.value.replace(/\D/g, "").slice(0, 4) })} placeholder="PIN" className="w-20 bg-slate-800 border border-slate-600 rounded-lg px-2 py-2 text-sm text-center font-bold" />
                        <button onClick={() => copyRoleLink("admin")} className="bg-amber-500 text-[#0F3D2E] font-bold px-3 py-2 rounded-lg text-xs">📋 Copy Link</button>
                      </div>
                    </div>
                  </div>
                  {uniquePlots.map(plotName => {
                    const pl = plots.find(p => p.name === plotName);
                    return (
                      <div key={plotName} className="bg-amber-50 border border-amber-200 rounded-xl p-4">
                        <div className="flex flex-col sm:flex-row justify-between gap-2">
                          <div>
                            <div className="font-extrabold text-amber-900">🧑‍🔧 Caretaker: {plotName}</div>
                            <div className="text-xs text-amber-700 font-mono break-all">{roleShareLink("caretaker", plotName)}</div>
                          </div>
                          <div className="flex gap-2 shrink-0 items-start flex-wrap">
                            <input defaultValue={pl?.caretakerPin || "1234"} id={`pin-${plotName}`} placeholder="PIN" className="w-20 bg-white border border-amber-300 rounded-lg px-2 py-2 text-sm text-center font-bold" />
                            <button onClick={async () => {
                              const el = document.getElementById(`pin-${plotName}`) as HTMLInputElement;
                              const pin = (el?.value || "1234").replace(/\D/g, "").slice(0, 4) || "1234";
                              if (!pl) return;
                              const r = await apiPut<Plot>("/api/plots", { id: pl.id, name: pl.name, location: pl.location, landlordBank: pl.landlordBank, landlordPaybill: pl.landlordPaybill, landlordAccount: pl.landlordAccount, landlordName: pl.landlordName, managementFeePercent: pl.managementFeePercent, caretakerPin: pin });
                              if (r.ok && r.data) { setPlots(prev => prev.map(x => x.id === pl.id ? r.data! : x)); showToast(`✓ PIN updated for ${plotName}`); } else showToast(`❌ ${r.error}`);
                            }} className="bg-slate-900 text-white font-bold px-3 py-2 rounded-lg text-xs">Save PIN</button>
                            <button onClick={() => copyRoleLink("caretaker", plotName)} className="bg-amber-500 text-[#0F3D2E] font-bold px-3 py-2 rounded-lg text-xs">📋 Copy Link</button>
                            <a href={roleShareLink("caretaker", plotName)} target="_blank" rel="noreferrer" className="bg-white border border-amber-300 font-bold px-3 py-2 rounded-lg text-xs">Open</a>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4">
                    <div className="flex flex-col sm:flex-row justify-between gap-2">
                      <div>
                        <div className="font-extrabold text-emerald-900">👑 Landlord Portal</div>
                        <div className="text-xs text-emerald-700 font-mono break-all">{roleShareLink("landlord")}</div>
                      </div>
                      <div className="flex gap-2 shrink-0 items-start">
                        <input value={sForm.landlordPin || ""} onChange={e => setSForm({ ...sForm, landlordPin: e.target.value.replace(/\D/g, "").slice(0, 4) })} placeholder="PIN" className="w-20 bg-white border border-emerald-300 rounded-lg px-2 py-2 text-sm text-center font-bold" />
                        <button onClick={() => copyRoleLink("landlord")} className="bg-emerald-600 text-white font-bold px-3 py-2 rounded-lg text-xs">📋 Copy Link</button>
                        <a href={roleShareLink("landlord")} target="_blank" rel="noreferrer" className="bg-white border border-emerald-300 font-bold px-3 py-2 rounded-lg text-xs">Open</a>
                      </div>
                    </div>
                    <button onClick={saveSettings} className="w-full mt-3 bg-[#0F3D2E] text-white font-bold py-2.5 rounded-xl text-xs">💾 Save PIN Changes</button>
                  </div>
                  <div className="text-[11px] text-slate-500 bg-slate-50 p-3 rounded-xl">Links: <b>?role=caretaker&plot=kisumu-ndogo</b> • <b>?role=caretaker&plot=kokwas</b> • <b>?role=caretaker&plot=sulfron</b> • <b>?role=landlord</b>. Restricted roles cannot see navigation, other plots, or Backup.</div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <h3 className="font-extrabold text-slate-900">📡 Self-hosted WhatsApp Gateway</h3>
                  <button onClick={loadGatewayStatus} className="text-[11px] font-bold bg-slate-100 px-2.5 py-1.5 rounded-lg">↻ Check</button>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">Your own WhatsApp API (ambua-whatsapp-gateway) for house-hunting clients & rent messages — no Meta Cloud API.</p>
                <div className="mt-3 space-y-2 text-sm">
                  {!gw && <div className="bg-slate-50 p-3 rounded-xl text-slate-500 text-xs">Checking…</div>}
                  {gw && !gw.configured && <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl text-xs text-amber-800">Not configured. On the website's Render service set <b>WHATSAPP_GATEWAY_URL</b> and <b>WHATSAPP_GATEWAY_KEY</b> (the gateway's API_SECRET), then redeploy. Deploy the gateway from the <b>ambua-whatsapp-gateway</b> folder (see its README).</div>}
                  {gw && gw.configured && (
                    <>
                      <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>Gateway link</span><b className={gw.connected ? "text-emerald-700" : "text-red-600"}>{gw.connected ? `✅ Linked${gw.me?.phone ? ` as ${gw.me.phone}` : ""}` : "⛔ Not linked — open the gateway /qr page"}</b></div>
                      {gw.sent && <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>Sent via API</span><b>🏠 {gw.sent.houseHuntingSent} house-hunting • 🧾 {gw.sent.rentManagementSent} rent</b></div>}
                      {gw.error && <div className="bg-red-50 border border-red-200 p-3 rounded-xl text-xs text-red-700">{gw.error}</div>}
                      <div className="text-[11px] text-slate-500 bg-emerald-50 p-3 rounded-xl">When linked, Rent Reminder and Full-Payment message windows show <b>📡 Auto-send via WhatsApp API</b> — messages go out from the agency number with human-like spacing. Client replies arrive in 🔔 Notifications.</div>
                    </>
                  )}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="font-extrabold text-slate-900">🏢 Workspace, Plan & Limits</h3>
                {agencyMeta ? (
                  <div className="mt-3 space-y-2 text-sm">
                    <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>Workspace</span><b>{agencyMeta.name}</b></div>
                    <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>Plan</span><b>{agencyMeta.planLabel} • KSh {agencyMeta.monthlyFeeKes.toLocaleString("en-KE")}/mo</b></div>
                    <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>Status</span><b className={agencyMeta.writable ? "text-emerald-700" : "text-red-600"}>{agencyMeta.status.toUpperCase()} • {agencyMeta.daysLeft} days left</b></div>
                    <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>Units used</span><b>{agencyMeta.units}{agencyMeta.unitLimit ? ` / ${agencyMeta.unitLimit}` : " / ∞"}</b></div>
                    <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>{agencyMeta.status === "trial" ? "1-Month Free Trial ends" : "Renews on"}</span><b>{new Date((agencyMeta.status === "trial" ? agencyMeta.trialEndsAt : agencyMeta.periodEnd) || Date.now()).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" })}</b></div>
                    <div className="text-[11px] text-slate-500 bg-amber-50 p-3 rounded-xl">Branding below (agency name, logo, stamp, Paybill) applies to <b>this workspace only</b>. Plans: Starter ≤30 units · Growth ≤100 · Pro unlimited. Every new agency gets a <b>1-month (30-day) free trial</b>.</div>
                    <div className="flex flex-wrap gap-2">
                      {agencyMeta.isPrimary ? <a href="/platform" className="text-xs font-extrabold bg-[#0F3D2E] text-white px-3 py-2 rounded-lg">👑 Platform billing</a> : <a href="/login" className="text-xs font-extrabold bg-[#0F3D2E] text-white px-3 py-2 rounded-lg">Switch / renew workspace</a>}
                      <a href="/register" className="text-xs font-bold bg-white border border-slate-200 px-3 py-2 rounded-lg">＋ Register another agency</a>
                    </div>
                  </div>
                ) : <p className="text-xs text-slate-500 mt-1">Loading workspace…</p>}
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="font-extrabold text-slate-900">Offline & Storage</h3>
                <div className="mt-3 space-y-2 text-sm">
                  <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>Connection</span><b className={online ? "text-emerald-700" : "text-amber-700"}>{online ? "Online" : "Offline"}</b></div>
                  <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>Pending sync items</span><b>{pending.length}</b></div>
                  <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>Tenants stored</span><b>{tenants.length}</b></div>
                  <div className="flex justify-between bg-slate-50 p-3 rounded-xl"><span>Payments stored</span><b>{payments.length}</b></div>
                  <div className="text-[11px] text-slate-500 bg-amber-50 p-3 rounded-xl">Data is stored in PostgreSQL (cloud) + automatically mirrored to this browser (localStorage) for offline use. Keys: ambua_nest_realty_*_v2</div>
                  {pending.length > 0 && <button onClick={syncPending} className="w-full bg-amber-500 text-[#0F3D2E] font-bold py-2.5 rounded-xl text-sm">Sync Now ({pending.length})</button>}
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="font-extrabold text-slate-900 text-lg">JSON Backup & Restore</h3>
                <p className="text-xs text-slate-500 mt-1">Full snapshot for safekeeping or moving to another device.</p>
                <div className="grid grid-cols-2 gap-3 mt-4">
                  <button onClick={exportJSON} className="bg-[#0F3D2E] text-white font-bold py-3 rounded-xl text-sm">⬇ Export JSON Backup</button>
                  <button onClick={() => fileRef.current?.click()} className="bg-white border-2 border-slate-300 font-bold py-3 rounded-xl text-sm">⬆ Restore from JSON</button>
                  <input ref={fileRef} type="file" accept=".json" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) importJSON(f); }} />
                </div>
                <div className="text-[11px] text-slate-400 mt-2">Filename: ambua-nest-rent-backup-YYYY-MM-DD.json</div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="font-extrabold text-slate-900 text-lg">CSV Spreadsheet Exports</h3>
                <p className="text-xs text-slate-500 mt-1">Open in Excel / Google Sheets.</p>
                <div className="space-y-2 mt-4">
                  <button onClick={() => exportCSV("payments")} className="w-full bg-emerald-600 text-white font-bold py-3 rounded-xl text-sm text-left px-4">📄 Payments Ledger CSV <span className="float-right text-emerald-200 text-xs">with plot, house, tenant & phone</span></button>
                  <button onClick={() => exportCSV("codes")} className="w-full bg-slate-900 text-white font-bold py-3 rounded-xl text-sm text-left px-4">🧾 Transaction Codes CSV <span className="float-right text-slate-400 text-xs">code + sender + phone + house + unit</span></button>
                  <button onClick={() => exportCSV("tenants")} className="w-full bg-slate-700 text-white font-bold py-3 rounded-xl text-sm text-left px-4">📄 Tenants CSV <span className="float-right text-slate-400 text-xs">all units & rent details</span></button>
                  <button onClick={() => exportCSV("summary")} className="w-full bg-amber-500 text-[#0F3D2E] font-bold py-3 rounded-xl text-sm text-left px-4">📊 Plot Summary CSV <span className="float-right text-amber-800 text-xs">expected vs collected per plot</span></button>
                </div>
              </div>

              <div className="bg-red-50 border border-red-200 rounded-2xl p-5">
                <h3 className="font-extrabold text-red-700">Danger Zone</h3>
                <p className="text-xs text-red-600 mt-1">Reset clears all tenants, payments and plots from the database.</p>
                <div className="flex gap-2 mt-4">
                  <button onClick={resetAll} className="flex-1 bg-red-600 text-white font-bold py-3 rounded-xl text-sm">Reset All Data</button>
                  <button onClick={seedDemo} className="flex-1 bg-white border border-red-300 text-red-700 font-bold py-3 rounded-xl text-sm">Load Demo Data</button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Tenant Statement Modal — stamped, printable */}
      {statementTenant && (() => {
        const t = statementTenant;
        const stmtRef = `ANR-TS-${t.plotName.replace(/[^A-Za-z0-9]+/g, "").slice(0, 6).toUpperCase()}-${t.houseNo}-${monthFilter.replace("-", "")}`;
        const rows = payments.filter(p => p.tenantId === t.id).sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
        const paidMonth = paidForTenant(t.id, monthFilter);
        const dueMonth = tenantTotalDue(t, monthFilter, paidMonth);
        const totalPaid = paidForTenantAll(t.id);
        return (
          <div className="fixed inset-0 bg-black/70 z-[9999] flex items-start justify-center overflow-y-auto p-3 sm:p-6" onClick={() => setStatementTenant(null)}>
            <div className="bg-white rounded-2xl max-w-2xl w-full my-4 max-h-[calc(100vh-2rem)] overflow-y-auto shadow-2xl" onClick={e => e.stopPropagation()}>
              <div id="statement-print" className="p-6">
                <div className="flex items-center gap-3 border-b-2 border-[#0F3D2E] pb-3">
                  <img src={logoSrc} alt="Logo" className="w-14 h-14 rounded-xl object-cover bg-black" />
                  <div className="flex-1"><div className="font-extrabold text-[#0F3D2E]">{settings.agencyName}</div><div className="text-[11px] text-slate-500">{settings.location} • {settings.managerName} • {settings.phone}</div></div>
                  <div className="text-right text-[11px]"><div className="font-extrabold text-slate-700">TENANT STATEMENT</div><div className="text-slate-500">{monthLabel(monthFilter)}</div></div>
                </div>
                <div className="grid sm:grid-cols-2 gap-2 text-xs mt-3">
                  <div><span className="text-slate-500">Tenant:</span> <b>{t.fullName}</b></div>
                  <div><span className="text-slate-500">National ID:</span> <b>{t.nationalId || "—"}</b></div>
                  <div><span className="text-slate-500">Unit:</span> <b>{t.plotName} • House {t.houseNo} • {unitTypeOf(t)}</b></div>
                  <div><span className="text-slate-500">Phone:</span> <b>{t.phone || "—"}</b></div>
                  <div><span className="text-slate-500">Rent + bills due:</span> <b>{fmt(dueMonth)}</b></div>
                  <div><span className="text-slate-500">Paid ({monthLabel(monthFilter)}):</span> <b>{fmt(paidMonth)}</b></div>
                  <div><span className="text-slate-500">Balance:</span> <b className="text-red-700">{fmt(Math.max(0, dueMonth - paidMonth))}</b></div>
                  <div><span className="text-slate-500">Total paid (all time):</span> <b className="text-emerald-700">{fmt(totalPaid)}</b></div>
                  <div><span className="text-slate-500">Utilities:</span> <b>💧 {waterTypeOf(t)} • ⚡ {powerTypeOf(t)}</b></div>
                  <div><span className="text-slate-500">Caretaker room:</span> <b>{hasCaretakerRoom(t) ? "Yes" : "No"}</b></div>
                </div>
                <table className="w-full text-xs mt-3">
                  <thead><tr className="bg-slate-50 text-slate-500 uppercase text-[10px]"><th className="text-left px-2 py-1.5">Date</th><th className="text-left px-2 py-1.5">Receipt</th><th className="text-left px-2 py-1.5">Code</th><th className="text-center px-2 py-1.5">Month</th><th className="text-right px-2 py-1.5">Amount</th><th className="text-center px-2 py-1.5">Status</th></tr></thead>
                  <tbody>
                    {rows.map(p => <tr key={p.id} className="border-t border-slate-100"><td className="px-2 py-1.5">{p.paymentDate}</td><td className="px-2 py-1.5 font-mono">{p.receiptCode}</td><td className="px-2 py-1.5 font-mono">{p.txnCode || "—"}</td><td className="text-center px-2 py-1.5">{monthLabel(p.forMonth)}</td><td className="text-right px-2 py-1.5 font-bold">{fmt(p.amount)}</td><td className="text-center px-2 py-1.5"><span className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded-full ${statusBadge(p.status).cls}`}>{statusBadge(p.status).label}</span></td></tr>)}
                    {rows.length === 0 && <tr><td colSpan={6} className="text-center py-4 text-slate-400">No payments recorded</td></tr>}
                  </tbody>
                </table>
                <div className="mt-3 flex flex-wrap items-end justify-between gap-3 border-t-2 border-[#0F3D2E] pt-3">
                  <div className="text-[10px] text-slate-500">{settings.agencyName} • Tenant Statement • {monthLabel(monthFilter)}<br />This statement reflects records held by Ambua Nest Realty as at {todayISO()}.</div>
                  <OfficialStamp kind="statement" refCode={stmtRef} place={`H${t.houseNo} • ${t.plotName}`} stampSrc={stampSrc} size="sm" />
                </div>
              </div>
              <div className="no-print flex gap-2 p-4 border-t border-slate-100 bg-slate-50 rounded-b-2xl">
                <button onClick={() => window.print()} className="flex-1 bg-[#0F3D2E] text-white font-bold py-2.5 rounded-xl text-sm">🖨 Print / Save as PDF</button>
                <button onClick={() => setStatementTenant(null)} className="px-4 bg-white border border-slate-300 font-bold rounded-xl text-sm">Close</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Receipt Modal */}
      {receipt && (
        <div className="fixed inset-0 bg-black/70 z-[9999] flex items-start justify-center overflow-y-auto p-3 sm:p-6" onClick={() => setReceipt(null)}>
          <div className="bg-white rounded-2xl max-w-lg w-full my-4 max-h-[calc(100vh-2rem)] overflow-y-auto shadow-2xl" onClick={e => e.stopPropagation()}>
            <div id="receipt-print" className="p-6">
              <div className="text-center border-b-2 border-[#0F3D2E] pb-4">
                <img src={logoSrc} alt="Logo" className="w-16 h-16 mx-auto rounded-2xl object-cover bg-black" />
                <h2 className="font-extrabold text-lg text-[#0F3D2E] mt-2">{settings.agencyName}</h2>
                <p className="text-xs text-slate-500">{settings.location} • {settings.managerName} • {settings.phone}</p>
                <span className="inline-block mt-2 bg-emerald-100 text-emerald-700 text-xs font-bold px-3 py-1 rounded-full">OFFICIAL RENT RECEIPT</span>
                {!isApproved(receipt) && <div className="mt-2"><span className={`inline-block border text-[11px] font-extrabold px-3 py-1 rounded-full tracking-wider ${receipt.status === "Not Approved" ? "bg-red-100 text-red-800 border-red-300" : receipt.status === "Under Review" ? "bg-sky-100 text-sky-800 border-sky-300" : "bg-amber-100 text-amber-800 border-amber-300"}`}>{receipt.status === "Not Approved" ? "✗ NOT APPROVED" : receipt.status === "Under Review" ? "🔎 UNDER REVIEW BY ADMIN" : "⏳ AWAITING ADMIN APPROVAL"}</span></div>}
              </div>
              <div className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-slate-500">Receipt No.</span><b>{receipt.receiptCode}</b></div>
                <div className="flex justify-between"><span className="text-slate-500">Payment Date</span><b>{receipt.paymentDate}</b></div>
                <div className="flex justify-between"><span className="text-slate-500">Tenant</span><b>{receipt.tenantName}</b></div>
                <div className="flex justify-between"><span className="text-slate-500">Plot / House</span><b>{receipt.plotName} • {receipt.houseNo}</b></div>
                {(() => { const t = tenants.find(x => x.id === receipt.tenantId); return t ? <div className="flex justify-between items-center gap-2"><span className="text-slate-500">Unit</span><span className="flex flex-wrap gap-1 justify-end"><span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${unitTypeCls(unitTypeOf(t))}`}>{unitTypeIcon(unitTypeOf(t))} {unitTypeOf(t)}</span><span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${meterCls(waterTypeOf(t))}`}>💧 {waterTypeOf(t)}</span><span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${meterCls(powerTypeOf(t))}`}>⚡ {powerTypeOf(t)}</span>{hasCaretakerRoom(t) && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-800">🧑‍🔧 Caretaker room</span>}</span></div> : null; })()}
                <div className="flex justify-between"><span className="text-slate-500">Phone</span><b>{receipt.phone}</b></div>
                <div className="flex justify-between"><span className="text-slate-500">For Month</span><b>{monthLabel(receipt.forMonth)}</b></div>
                <div className="flex justify-between"><span className="text-slate-500">Channel</span><b>{receipt.channel}</b></div>
                {receipt.txnCode && <div className="flex justify-between"><span className="text-slate-500">Txn Code</span><b className="font-mono">{receipt.txnCode}</b></div>}
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-center mt-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-600">Amount Received</div>
                  <div className="text-2xl font-extrabold text-emerald-800 mt-1">{fmt(receipt.amount)}</div>
                  <div className="text-xs text-emerald-700 mt-1 italic">{numberToWords(receipt.amount)}</div>
                </div>
                {(() => {
                  const t = tenants.find(x => x.id === receipt.tenantId);
                  if (!t) return null;
                  const paid = paidForTenant(t.id, receipt.forMonth);
                  const total = tenantTotalDue(t, receipt.forMonth, paid);
                  const bal = Math.max(0, total - paid);
                  const penalty = penaltyFor(t, receipt.forMonth, paid);
                  return (
                    <div>
                      <div className="grid grid-cols-3 gap-2 text-center text-xs mt-3">
                        <div className="bg-slate-50 p-2 rounded-lg"><div className="text-slate-400 font-bold uppercase text-[10px]">Total Due</div><div className="font-bold">{fmt(total)}</div><div className="text-[10px] text-slate-500">Rent {fmt(t.monthlyRent)} + ⚡{fmt(t.electricityBill || 0)} + 💧{fmt(t.waterBill || 0)}{penalty > 0 && <> + ⚠️{fmt(penalty)}</>}</div></div>
                        <div className="bg-emerald-50 p-2 rounded-lg"><div className="text-emerald-600 font-bold uppercase text-[10px]">Paid This Month</div><div className="font-bold text-emerald-700">{fmt(paid)}</div></div>
                        <div className="bg-red-50 p-2 rounded-lg"><div className="text-red-500 font-bold uppercase text-[10px]">Balance</div><div className="font-bold text-red-700">{fmt(bal)}</div></div>
                      </div>
                      <div className="text-[11px] text-slate-500 text-center mt-1">Due date: {dueDateLabel(t, receipt.forMonth)} (Day {t.rentDueDay || 5})</div>
                    </div>
                  );
                })()}
                {receipt.notes && <div className="text-xs bg-slate-50 p-3 rounded-lg mt-3"><b>Notes:</b> {receipt.notes}</div>}
                {isApproved(receipt) ? (
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <div className="text-[11px] text-slate-500"><div className="font-bold text-emerald-700">✓ APPROVED</div><div>{receipt.approvedAt ? new Date(receipt.approvedAt).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" }) : receipt.paymentDate}</div><div>{settings.managerName}</div></div>
                    <OfficialStamp kind="approved" refCode={receipt.receiptCode} dateText={receipt.approvedAt ? new Date(receipt.approvedAt).toLocaleString("en-KE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : receipt.paymentDate} place={`${receipt.plotName} • House ${receipt.houseNo}`} stampSrc={stampSrc} />
                  </div>
                ) : (
                  <div className={`mt-4 border border-dashed rounded-xl p-3 text-center text-[11px] font-semibold ${receipt.status === "Not Approved" ? "bg-red-50 border-red-300 text-red-800" : "bg-amber-50 border-amber-300 text-amber-800"}`}>{receipt.status === "Not Approved" ? `This payment was NOT approved by Admin${receipt.reviewNote ? ` — ${receipt.reviewNote}` : ""}. No official stamp.` : "This receipt is provisional. The official stamp will appear once Admin approves the payment."}</div>
                )}
                {receipt.smsVerifiedAt && (
                  <div className="mt-3 bg-emerald-50 border-2 border-emerald-500 rounded-xl p-2.5 text-center">
                    <div className="text-[11px] font-extrabold text-emerald-800">✓ VERIFIED BY {String(receipt.smsVerifiedBy || "").toUpperCase()} SMS{(receipt.smsVerifiedBy || "").length ? "" : ""}</div>
                    <div className="text-[10px] text-slate-600">{new Date(receipt.smsVerifiedAt).toLocaleString("en-KE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })} • SMS amount {fmt(Number(receipt.smsVerifiedAmount || 0))}</div>
                    {receipt.smsVerifiedSnippet && <div className="text-[9px] text-slate-500 italic mt-0.5 truncate" title={receipt.smsVerifiedSnippet}>“{receipt.smsVerifiedSnippet.slice(0, 90)}”</div>}
                  </div>
                )}
                <div className="mt-4 flex justify-center"><StampChip kind={isApproved(receipt) ? "approved" : "official"} refCode={receipt.receiptCode} dateText={receipt.paymentDate} /></div>
                <p className="text-center text-[11px] text-slate-400 mt-2">Thank you for your payment. • {settings.agencyName} • {settings.location}</p>
              </div>
            </div>
            <div className="no-print flex flex-wrap gap-2 p-4 border-t border-slate-100 bg-slate-50 rounded-b-2xl">
              <button onClick={() => window.print()} className="flex-1 bg-[#0F3D2E] text-white font-bold py-2.5 rounded-xl text-sm">🖨 Print Receipt</button>
              <button onClick={() => copyWhatsApp(receipt)} className="flex-1 bg-green-500 text-white font-bold py-2.5 rounded-xl text-sm">💬 Copy WhatsApp</button>
              {(() => {
                const t = tenants.find(x => x.id === receipt.tenantId);
                const full = t ? isFullyPaid(t, receipt.forMonth) : false;
                return full && t ? <button onClick={() => { setReceipt(null); openFullPaymentMessage(t, receipt); }} className="flex-1 bg-emerald-600 text-white font-bold py-2.5 rounded-xl text-sm">✅ Full-Pay Message</button> : null;
              })()}
              <button onClick={() => setReceipt(null)} className="px-4 bg-white border border-slate-300 font-bold rounded-xl text-sm">Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Payment Message Modal */}
      {msgTenant && (
        <div className="fixed inset-0 bg-black/70 z-[9999] flex items-start justify-center overflow-y-auto p-3 sm:p-6" onClick={() => { setMsgTenant(null); setMsgPayment(null); }}>
          <div className="bg-white rounded-2xl max-w-lg w-full my-4 max-h-[calc(100vh-2rem)] overflow-y-auto shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-slate-100 flex items-start justify-between">
              <div>
                <h3 className="font-extrabold text-lg text-emerald-800">✅ Full-Payment Message</h3>
                <p className="text-xs text-slate-500 mt-0.5">{msgTenant.fullName} • {msgTenant.plotName} • House {msgTenant.houseNo} • {msgTenant.phone}</p>
                <div className="flex flex-wrap gap-1 mt-1"><span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${unitTypeCls(unitTypeOf(msgTenant))}`}>{unitTypeIcon(unitTypeOf(msgTenant))} {unitTypeOf(msgTenant)}</span><span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${meterCls(waterTypeOf(msgTenant))}`}>💧 {waterTypeOf(msgTenant)}</span><span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${meterCls(powerTypeOf(msgTenant))}`}>⚡ {powerTypeOf(msgTenant)}</span>{hasCaretakerRoom(msgTenant) && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-800">🧑‍🔧 Caretaker room</span>}</div>
                <span className="inline-block mt-2 bg-emerald-100 text-emerald-700 text-[11px] font-bold px-2 py-1 rounded-full">Fully Paid for {monthLabel(msgPayment?.forMonth || monthFilter)} 🎉</span>
              </div>
              <button onClick={() => { setMsgTenant(null); setMsgPayment(null); }} className="w-8 h-8 rounded-full bg-slate-100 font-bold">×</button>
            </div>
            <div className="p-5">
              <label className="text-xs font-bold text-slate-600">Generated Message (editable)</label>
              <textarea value={msgText} onChange={e => setMsgText(e.target.value)} className="mt-1 w-full border border-slate-300 rounded-xl p-3 text-sm min-h-[220px] outline-none focus:border-emerald-500" />
              <div className="grid grid-cols-2 gap-2 mt-3">
                <button onClick={() => { navigator.clipboard.writeText(msgText); showToast("Message copied — paste in WhatsApp/SMS"); }} className="bg-slate-900 text-white font-bold py-3 rounded-xl text-sm">📋 Copy Message</button>
                {msgTenant.phone && <a href={waLink(msgTenant.phone, msgText)} target="_blank" rel="noreferrer" className="bg-green-500 text-white font-bold py-3 rounded-xl text-sm text-center">💬 Send via WhatsApp</a>}
                {msgTenant.phone && <a href={smsLink(msgTenant.phone, msgText)} className="bg-amber-500 text-[#0F3D2E] font-bold py-3 rounded-xl text-sm text-center">📱 Send via SMS</a>}
                {gw?.configured && msgTenant.phone && <button disabled={gwSending || !gw.connected} onClick={() => sendViaGateway(msgTenant.phone, msgText, "rent_management", msgTenant.fullName, msgTenant.plotName)} className="bg-[#0F3D2E] text-white font-bold py-3 rounded-xl text-sm disabled:opacity-50">{gwSending ? "Sending…" : gw.connected ? "📡 Auto-send via WhatsApp API" : "📡 API not linked"}</button>}
                <button onClick={() => { const w = window.open("", "_blank"); if (w) { w.document.write(`<pre style="font-family:sans-serif;padding:20px;white-space:pre-wrap">${msgText.replace(/</g, "&lt;")}</pre>`); w.document.close(); w.print(); } }} className="bg-white border-2 border-slate-300 font-bold py-3 rounded-xl text-sm">🖨 Print Message</button>
              </div>
              <p className="text-[11px] text-slate-400 mt-3 text-center">Tip: Edit the template in Backup & Settings to customize all future messages.</p>
            </div>
          </div>
        </div>
      )}

      {/* Rent Reminder Modal */}
      {remTenant && (
        <div className="fixed inset-0 bg-black/70 z-[9999] flex items-start justify-center overflow-y-auto p-3 sm:p-6" onClick={() => setRemTenant(null)}>
          <div className="bg-white rounded-2xl max-w-lg w-full my-4 max-h-[calc(100vh-2rem)] overflow-y-auto shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-slate-100 flex items-start justify-between">
              <div>
                <h3 className="font-extrabold text-lg text-orange-800">⏰ Rent Reminder Message</h3>
                <p className="text-xs text-slate-500 mt-0.5">{remTenant.fullName} • {remTenant.plotName} • House {remTenant.houseNo} • {remTenant.phone}</p>
                <div className="flex flex-wrap gap-1 mt-1"><span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${unitTypeCls(unitTypeOf(remTenant))}`}>{unitTypeIcon(unitTypeOf(remTenant))} {unitTypeOf(remTenant)}</span><span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${meterCls(waterTypeOf(remTenant))}`}>💧 {waterTypeOf(remTenant)}</span><span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${meterCls(powerTypeOf(remTenant))}`}>⚡ {powerTypeOf(remTenant)}</span>{hasCaretakerRoom(remTenant) && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-800">🧑‍🔧 Caretaker room</span>}</div>
                <span className="inline-block mt-2 bg-orange-100 text-orange-700 text-[11px] font-bold px-2 py-1 rounded-full">Balance for {monthLabel(monthFilter)} — Due {dueDateLabel(remTenant, monthFilter)}</span>
              </div>
              <button onClick={() => setRemTenant(null)} className="w-8 h-8 rounded-full bg-slate-100 font-bold">×</button>
            </div>
            <div className="p-5">
              <label className="text-xs font-bold text-slate-600">Generated Reminder (editable)</label>
              <textarea value={remText} onChange={e => setRemText(e.target.value)} className="mt-1 w-full border border-slate-300 rounded-xl p-3 text-sm min-h-[220px] outline-none focus:border-orange-500" />
              <div className="grid grid-cols-2 gap-2 mt-3">
                <button onClick={() => { navigator.clipboard.writeText(remText); showToast("Reminder copied — paste in WhatsApp/SMS"); }} className="bg-slate-900 text-white font-bold py-3 rounded-xl text-sm">📋 Copy Reminder</button>
                {remTenant.phone && <a href={telLink(remTenant.phone)} className="bg-slate-900 text-white font-bold py-3 rounded-xl text-sm text-center">📞 Call Tenant</a>}
                {remTenant.phone && <a href={waLink(remTenant.phone, remText)} target="_blank" rel="noreferrer" className="bg-green-500 text-white font-bold py-3 rounded-xl text-sm text-center">💬 Send via WhatsApp</a>}
                {remTenant.phone && <a href={smsLink(remTenant.phone, remText)} className="bg-amber-500 text-[#0F3D2E] font-bold py-3 rounded-xl text-sm text-center">📱 Send via SMS</a>}
                {gw?.configured && remTenant.phone && <button disabled={gwSending || !gw.connected} onClick={() => sendViaGateway(remTenant.phone, remText, "rent_management", remTenant.fullName, remTenant.plotName)} className="bg-[#0F3D2E] text-white font-bold py-3 rounded-xl text-sm disabled:opacity-50" title={gw.connected ? "Auto-send from the agency WhatsApp number" : "Gateway not linked — scan /qr"}>{gwSending ? "Sending…" : gw.connected ? "📡 Auto-send via WhatsApp API" : "📡 API not linked"}</button>}
                <button onClick={() => { const w = window.open("", "_blank"); if (w) { w.document.write(`<pre style="font-family:sans-serif;padding:20px;white-space:pre-wrap">${remText.replace(/</g, "&lt;")}</pre>`); w.document.close(); w.print(); } }} className="bg-white border-2 border-slate-300 font-bold py-3 rounded-xl text-sm">🖨 Print Reminder</button>
              </div>
              <p className="text-[11px] text-slate-400 mt-3 text-center">Tip: Edit the reminder template in Backup & Settings to customize all future reminders.</p>
            </div>
          </div>
        </div>
      )}

      {/* Vacate / Give Notice — official acknowledgment workflow */}
      {vacateNoticeTenant && (() => {
        const t = vacateNoticeTenant;
        const logged = !!t.vacateNoticeRef && !!t.vacateDueDate;
        const due = t.vacateDueDate || vacateNoticeForm.dueDate;
        const ack = t.vacateAckMessage || vacateNoticeForm.ackMessage || buildVacateAckMessage(t, due);
        const stampRef = t.vacateNoticeRef || `ANR-VAC-${new Date().getFullYear()}-DRAFT`;
        const place = `H${t.houseNo} • ${t.plotName}`;
        return (
          <div className="fixed inset-0 bg-black/70 z-[9999] flex items-start justify-center overflow-y-auto p-3 sm:p-6" onClick={() => setVacateNoticeTenant(null)}>
            <div className="bg-white rounded-2xl max-w-xl w-full my-4 shadow-2xl" onClick={e => e.stopPropagation()}>
              <div className="p-4 border-b border-orange-100 bg-orange-50 rounded-t-2xl flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-extrabold text-lg text-orange-800">🚪 Vacate / Give Notice</h3>
                  <p className="text-xs text-slate-600 mt-0.5">{t.fullName} • {t.plotName} • House {t.houseNo} • {t.phone || "no phone"}</p>
                </div>
                <button onClick={() => setVacateNoticeTenant(null)} className="w-8 h-8 rounded-full bg-white font-bold shrink-0">×</button>
              </div>

              <div id="vacate-print" className="p-4 space-y-3">
                {!logged ? (
                  <>
                    <div>
                      <label className="text-xs font-bold text-slate-600">Notice received via *</label>
                      <div className="grid grid-cols-2 gap-2 mt-1">
                        {["Message (WhatsApp/SMS)", "Phone Call", "In-Person"].map(v => (
                          <button type="button" key={v} onClick={() => setVacateNoticeForm(f => ({ ...f, via: v }))} className={`text-xs font-bold px-3 py-2.5 rounded-xl border-2 text-left ${vacateNoticeForm.via === v ? "bg-orange-600 text-white border-orange-600" : "bg-white text-slate-700 border-slate-200"}`}>{v === "Phone Call" ? "☎️" : v === "In-Person" ? "🧑‍🤝‍🧑" : "💬"} {v}</button>
                        ))}
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div><label className="text-xs font-bold text-slate-600">Notice date</label><input type="date" value={vacateNoticeForm.noticeDate} onChange={e => setVacateNoticeForm(f => ({ ...f, noticeDate: e.target.value }))} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm" /></div>
                      <div>
                        <label className="text-xs font-bold text-slate-600">Expected vacate date *</label>
                        <input type="date" value={vacateNoticeForm.dueDate} onChange={e => setVacateNoticeForm(f => ({ ...f, dueDate: e.target.value, ackMessage: buildVacateAckMessage(t, e.target.value) }))} className="mt-1 w-full border-2 border-orange-300 rounded-xl px-3 py-2.5 text-sm" />
                        <button type="button" onClick={() => { const d = defaultVacateDate(); setVacateNoticeForm(f => ({ ...f, dueDate: d, ackMessage: buildVacateAckMessage(t, d) })); }} className="text-[10px] font-bold text-orange-700 underline mt-0.5">Reset to 5th of next month</button>
                      </div>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-700">
                      Logged by: <b>{roleMode.type === "caretaker" ? `Caretaker (${roleMode.plot || "plot"})` : "Admin / Agent (Beavon Atambo)"}</b> — recorded automatically on the stamped notice.
                    </div>
                    <div className="bg-orange-50 border-2 border-orange-300 rounded-xl p-3 text-xs text-orange-900">
                      ⏰ <b>Fixed deadline rule:</b> vacate &amp; key handover <b>latest by 2:00 PM (14:00 EAT)</b> on <b>{ordinalDate(vacateNoticeForm.dueDate)}</b>. Applied automatically.
                    </div>
                    <div><label className="text-xs font-bold text-slate-600">Notes (optional)</label><textarea value={vacateNoticeForm.notes} onChange={e => setVacateNoticeForm(f => ({ ...f, notes: e.target.value }))} placeholder="e.g. Tenant called to give notice • key handover & inspection reminder" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm min-h-[64px]" /></div>
                    <div>
                      <label className="text-xs font-bold text-slate-600">Auto-generated acknowledgment message (editable)</label>
                      <textarea value={vacateNoticeForm.ackMessage || buildVacateAckMessage(t, vacateNoticeForm.dueDate)} onChange={e => setVacateNoticeForm(f => ({ ...f, ackMessage: e.target.value }))} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm min-h-[130px]" />
                    </div>
                    <div className="flex gap-2">
                      <button disabled={vacateBusy} onClick={submitVacateNotice} className="flex-1 bg-orange-600 text-white font-extrabold py-3 rounded-xl text-sm disabled:opacity-60">{vacateBusy ? "Logging…" : "🚪 Log Vacate Notice & Save"}</button>
                      <button onClick={() => setVacateNoticeTenant(null)} className="px-5 bg-slate-100 font-bold rounded-xl text-sm">Cancel</button>
                    </div>
                    <p className="text-[11px] text-slate-500">Logging the notice records it with the official Ambua Nest Realty stamp, alerts the Caretaker to schedule Move-Out photos before 2:00 PM, and shows the deadline on the Landlord's view. The unit stays locked until you complete the vacate clearance.</p>
                  </>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3">
                      <div className="text-xs">
                        <div className="font-extrabold text-orange-800 text-sm">🚪 Vacate Notice Logged</div>
                        <div className="text-slate-600">Due <b>{ordinalDate(due)}</b> by <b>2:00 PM</b> • via {t.vacateNoticeVia || "—"}</div>
                        {t.landlordNoticeAckAt && <div className="mt-1 inline-block text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2 py-0.5 rounded-full">✓ Notice Received by Landlord — {t.landlordNoticeAckBy || "Benedict Nyatangi"} • {new Date(t.landlordNoticeAckAt).toLocaleString("en-KE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</div>}
                        <div className="text-slate-500">Logged {t.vacateNoticeDate || "—"} by {t.vacateNoticeLoggedBy || "admin"}{t.vacateAckSentAt ? ` • confirmation sent ${new Date(t.vacateAckSentAt).toLocaleString("en-KE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}` : " • confirmation not yet sent"}</div>
                        {t.vacateNoticeNotes && <div className="text-slate-500 italic mt-0.5">“{t.vacateNoticeNotes}”</div>}
                      </div>
                      <OfficialStamp kind="clearance" refCode={stampRef} dateText={t.vacateNoticeLoggedAt ? new Date(t.vacateNoticeLoggedAt).toLocaleString("en-KE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : undefined} place={place} stampSrc={stampSrc} size="sm" />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-slate-600">Acknowledgment message</label>
                      <textarea value={ack} readOnly className="mt-1 w-full border border-slate-200 bg-slate-50 rounded-xl px-3 py-2.5 text-sm min-h-[120px]" />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      {t.phone && <a href={waLink(t.phone, ack)} target="_blank" rel="noreferrer" onClick={() => markAckSent(t)} className="bg-green-500 text-white font-extrabold py-3 rounded-xl text-sm text-center">💬 Send Notice Confirmation via WhatsApp</a>}
                      {t.phone && <a href={smsLink(t.phone, ack)} onClick={() => markAckSent(t)} className="bg-amber-500 text-[#0F3D2E] font-extrabold py-3 rounded-xl text-sm text-center">📱 Send via SMS</a>}
                      <button onClick={() => { navigator.clipboard.writeText(ack); showToast("Acknowledgment copied"); }} className="bg-slate-900 text-white font-extrabold py-3 rounded-xl text-sm">📋 Copy Message</button>
                      <button onClick={() => window.print()} className="bg-white border-2 border-slate-300 font-extrabold py-3 rounded-xl text-sm">🖨 Print Stamped Notice</button>
                    </div>
                    {t.vacateRequestStatus === "Approved" ? (
                      <div className="bg-slate-800 text-white rounded-xl p-3 text-xs font-bold text-center">🏚️ Vacate clearance completed — unit is Vacant &amp; available for onboarding</div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        <button onClick={() => reviewVacate(t, "approve")} className="bg-emerald-600 text-white font-extrabold py-3 rounded-xl text-sm">✓ Complete Vacate Clearance</button>
                        <button onClick={() => reviewVacate(t, "reject")} className="bg-red-50 text-red-700 border border-red-200 font-bold py-3 rounded-xl text-sm">✗ Reject / Cancel Notice</button>
                      </div>
                    )}
                    <div className="flex justify-between items-center">
                      <button onClick={() => revertVacateNotice(t)} className="text-[11px] font-bold text-slate-500 underline">Revert notice (tenant stays active)</button>
                      <button onClick={() => setVacateNoticeTenant(null)} className="px-4 py-2 bg-slate-100 font-bold rounded-xl text-sm">Close</button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Caretaker scoped Unit Edit Modal */}
      {unitEditTenant && (
        <div className="fixed inset-0 bg-black/70 z-[9999] flex items-start justify-center overflow-y-auto p-3 sm:p-6" onClick={() => setUnitEditTenant(null)}>
          <div className="bg-white rounded-2xl max-w-md w-full my-4 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-slate-100 bg-sky-50 rounded-t-2xl">
              <h3 className="font-extrabold text-lg text-sky-900">✏️ Edit Unit — House {unitEditTenant.houseNo}</h3>
              <p className="text-xs text-slate-600 mt-0.5">{unitEditTenant.fullName} • {unitEditTenant.plotName}. Caretakers can change <b>only</b> unit type and water / electricity details.</p>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="text-xs font-bold text-slate-600">Unit Type</label>
                <div className="grid grid-cols-2 gap-2 mt-1">{(["Single Room", "One Bedroom", "Bed Sitter", "Shop"] as const).map(ut => <button type="button" key={ut} onClick={() => setUnitEditForm({ ...unitEditForm, unitType: ut })} className={`text-xs font-bold px-3 py-2.5 rounded-xl border-2 text-left ${unitEditForm.unitType === ut ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white text-slate-700 border-slate-200"}`}>{unitEditForm.unitType === ut ? "☑" : "☐"} {unitTypeIcon(ut)} {ut}</button>)}</div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="text-xs font-bold text-slate-600">💧 Water</label><select value={unitEditForm.waterType} onChange={e => setUnitEditForm({ ...unitEditForm, waterType: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none">{METER_TYPES.map(m => <option key={m}>{m}</option>)}</select><input value={unitEditForm.waterMeterNo} onChange={e => setUnitEditForm({ ...unitEditForm, waterMeterNo: e.target.value })} placeholder="Water meter / supply info" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none" /></div>
                <div><label className="text-xs font-bold text-slate-600">⚡ Electricity</label><select value={unitEditForm.powerType} onChange={e => setUnitEditForm({ ...unitEditForm, powerType: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none">{METER_TYPES.map(m => <option key={m}>{m}</option>)}</select><input value={unitEditForm.powerMeterNo} onChange={e => setUnitEditForm({ ...unitEditForm, powerMeterNo: e.target.value })} placeholder="Meter / sub-meter / token info" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2 text-xs outline-none" /></div>
              </div>
              <div className="flex gap-2 pt-1"><button onClick={saveUnitEdit} className="flex-1 bg-sky-600 text-white font-extrabold py-3 rounded-xl text-sm">Save Unit Details</button><button onClick={() => setUnitEditTenant(null)} className="px-5 bg-slate-100 font-bold rounded-xl text-sm">Cancel</button></div>
            </div>
          </div>
        </div>
      )}

      {/* Caretaker Vacate Request Modal */}
      {vacateReqTenant && (
        <div className="fixed inset-0 bg-black/70 z-[9999] flex items-start justify-center overflow-y-auto p-3 sm:p-6" onClick={() => setVacateReqTenant(null)}>
          <div className="bg-white rounded-2xl max-w-md w-full my-4 shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="p-5 border-b border-slate-100 bg-orange-50 rounded-t-2xl">
              <h3 className="font-extrabold text-lg text-orange-800">🚪 Vacate Request / Notice</h3>
              <p className="text-xs text-slate-600 mt-0.5">{vacateReqTenant.fullName} • House {vacateReqTenant.houseNo} • {vacateReqTenant.plotName}</p>
            </div>
            <div className="p-5 space-y-3">
              <div><label className="text-xs font-bold text-slate-600">Vacate date *</label><input type="date" value={vacateReqForm.vacateDate} onChange={e => setVacateReqForm({ ...vacateReqForm, vacateDate: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3 text-base outline-none" /></div>
              <div className="flex gap-1.5 flex-wrap">{[["Today", 0], ["+7 days", 7], ["+30 days", 30], ["End of month", -1]].map(([label, days]) => <button key={label as string} type="button" onClick={() => { const b = new Date(); let d: Date; if (days === -1) d = new Date(b.getFullYear(), b.getMonth() + 1, 0); else { d = new Date(b); d.setDate(d.getDate() + (days as number)); } setVacateReqForm({ ...vacateReqForm, vacateDate: d.toISOString().slice(0, 10) }); }} className="text-[11px] font-bold bg-orange-100 text-orange-800 px-2.5 py-1 rounded-full">{label as string}</button>)}</div>
              <div><label className="text-xs font-bold text-slate-600">Notes</label><textarea value={vacateReqForm.notes} onChange={e => setVacateReqForm({ ...vacateReqForm, notes: e.target.value })} placeholder="e.g. Tenant relocating; keys to be returned; deposit refund pending inspection" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none min-h-[70px]" /></div>
              <div className="text-[11px] bg-amber-50 border border-amber-200 text-amber-800 rounded-lg p-2">The unit stays <b>occupied</b> in your view until Admin approves. Once approved it becomes <b>Vacant</b> and appears under Available Units for onboarding.</div>
              <div className="flex gap-2 pt-1"><button onClick={submitVacateRequest} className="flex-1 bg-orange-600 text-white font-extrabold py-3 rounded-xl text-sm">Send for Admin Approval</button><button onClick={() => setVacateReqTenant(null)} className="px-5 bg-slate-100 font-bold rounded-xl text-sm">Cancel</button></div>
            </div>
          </div>
        </div>
      )}

      {/* Caretaker PIN Modal */}
      {pinPlot && (
        <div className="fixed inset-0 bg-black/70 z-[9999] flex items-start justify-center overflow-y-auto p-3 sm:p-6" onClick={() => setPinPlot(null)}>
          <div className="bg-white rounded-2xl max-w-sm w-full my-4 shadow-2xl p-6" onClick={e => e.stopPropagation()}>
            <div className="text-center">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500 flex items-center justify-center text-2xl">🔒</div>
              <h3 className="font-extrabold text-lg mt-3">Caretaker: {pinPlot}</h3>
              <p className="text-xs text-slate-500 mt-1">Enter PIN to open this plot's isolated view. Default PIN is <b>1234</b> (change in Backup & Settings).</p>
              <input type="password" inputMode="numeric" value={pinInput} onChange={e => setPinInput(e.target.value)} onKeyDown={e => e.key === "Enter" && submitPin()} placeholder="Enter PIN" className="mt-4 w-full border-2 border-slate-300 rounded-xl px-4 py-3 text-center text-lg font-bold tracking-widest outline-none focus:border-amber-500" autoFocus />
              <div className="flex gap-2 mt-4">
                <button onClick={submitPin} className="flex-1 bg-amber-500 text-[#0F3D2E] font-extrabold py-3 rounded-xl">Unlock</button>
                <button onClick={() => setPinPlot(null)} className="px-5 bg-slate-100 font-bold rounded-xl">Cancel</button>
              </div>
              <p className="text-[11px] text-slate-400 mt-3">Shareable link: ?caretaker={encodeURIComponent(pinPlot)} — caretaker still needs PIN.</p>
            </div>
          </div>
        </div>
      )}

      <footer className="max-w-7xl mx-auto px-4 sm:px-6 pb-8 text-center text-xs text-slate-400 relative">
        {settings.agencyName} • {settings.location} • Manager: {settings.managerName} • {settings.phone} • Offline-ready • Auto-syncs to cloud
      </footer>
    </div>
  );
}
