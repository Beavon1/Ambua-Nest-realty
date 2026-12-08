"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Building2,
  Camera,
  CheckCircle2,
  Copy,
  CreditCard,
  DoorOpen,
  Download,
  FileSpreadsheet,
  FileText,
  Home,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Palette,
  Phone,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Wand2,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import type {
  AgencyRecord,
  AgreementPhotoRecord,
  AgreementRecord,
  NotificationRecord,
  PaymentRecord,
  PlotRecord,
  TenantRecord,
  VacantUnitRecord,
} from "@/lib/types";
import {
  POWER_TYPES,
  TILL_NAME,
  TILL_NUMBER,
  UNIT_TYPES,
  WATER_TYPES,
} from "@/lib/types";
import { safeFetchJson } from "@/lib/safe-fetch";
import {
  buildFullPaymentMessage,
  buildRentReminderMessage,
  buildSmsUrl,
  buildTelUrl,
  buildWhatsAppUrl,
  formatKsh,
  formatReadableDate,
} from "@/lib/messages";
import { parseBulkSmsMessages, parseSingleSms } from "@/lib/sms-parser";
import { generateLandlordStatementPdfBytes } from "@/lib/pdf-generator";
import { AgencyStamp } from "./AgencyStamp";
import { AgreementModal } from "./AgreementModal";
import { CaretakerView } from "./CaretakerView";
import { LandlordView } from "./LandlordView";
import { ReceiptModal } from "./ReceiptModal";
import { SigningScreen } from "./SigningScreen";
import { SubscriptionLockPanel } from "./SubscriptionLockPanel";
import { VacateModal } from "./VacateModal";

type NavTab =
  | "overview"
  | "plots"
  | "tenants"
  | "payments"
  | "agreements"
  | "photos"
  | "vacates"
  | "branding"
  | "subscription"
  | "settings";

type AgencyWithBilling = AgencyRecord & {
  billing?: {
    effectiveStatus: string;
    daysRemaining: number;
    isWriteLocked: boolean;
    maxUnits: number;
    planLabel: string;
  };
};

interface WorkspacePayload {
  agency: AgencyWithBilling;
  plots: PlotRecord[];
  vacantUnits: VacantUnitRecord[];
  tenants: TenantRecord[];
  payments: PaymentRecord[];
  agreements: AgreementRecord[];
  agreementPhotos: AgreementPhotoRecord[];
  notifications: NotificationRecord[];
}

export function DashboardClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const agreementParam = searchParams.get("agreement");
  const roleParam = searchParams.get("role"); // caretaker | landlord
  const plotParam = searchParams.get("plot");

  const [loading, setLoading] = useState(true);
  const [online, setOnline] = useState(true);
  const [data, setData] = useState<WorkspacePayload | null>(null);
  const [loadError, setLoadError] = useState("");

  // Standalone Sign-Only state (?agreement=REF)
  const [standaloneAgreement, setStandaloneAgreement] = useState<{
    agreement: AgreementRecord;
    photos: AgreementPhotoRecord[];
    agencyBranding: {
      name: string;
      tagline: string;
      location: string;
      phone: string;
      logoData: string;
    };
  } | null>(null);

  // Navigation & Role Mode
  const [activeTab, setActiveTab] = useState<NavTab>("overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [viewRole, setViewRole] = useState<"admin" | "landlord" | "caretaker">(
    roleParam === "landlord"
      ? "landlord"
      : roleParam === "caretaker"
      ? "caretaker"
      : "admin"
  );

  // Role PIN Lock ONLY when opened via ?role=caretaker or ?role=landlord shareable link (Admin is ALWAYS password-free!)
  const [rolePinUnlocked, setRolePinUnlocked] = useState(!roleParam);
  const [rolePinInput, setRolePinInput] = useState("");
  const [rolePinError, setRolePinError] = useState("");

  // Global Filters
  const [plotFilter, setPlotFilter] = useState<string>("all");
  const [monthFilter, setMonthFilter] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [tenantSearch, setTenantSearch] = useState("");
  const [unitTypeFilter, setUnitTypeFilter] = useState("all");
  const [waterFilter, setWaterFilter] = useState("all");
  const [powerFilter, setPowerFilter] = useState("all");
  const [caretakerRoomFilter, setCaretakerRoomFilter] = useState("all");
  const [rentStatusFilter, setRentStatusFilter] = useState("all");

  // Toast / Alert feedback
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  // Modals
  const [tenantModalOpen, setTenantModalOpen] = useState(false);
  const [editingTenant, setEditingTenant] = useState<TenantRecord | null>(null);
  const [isSubmittingTenant, setIsSubmittingTenant] = useState(false);

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);
  const [vacateTenant, setVacateTenant] = useState<TenantRecord | null>(null);
  const [openAgreementId, setOpenAgreementId] = useState<string | null>(null);
  const [phoneSignAgreement, setPhoneSignAgreement] =
    useState<AgreementRecord | null>(null);

  // Payments Sub-Tab
  const [paymentSubTab, setPaymentSubTab] = useState<
    "ledger" | "approvals" | "sms_inbox" | "money_collected"
  >("ledger");

  // Tenant Form State
  const [tPlotId, setTPlotId] = useState("");
  const [tUnitNumber, setTUnitNumber] = useState("");
  const [tUnitType, setTUnitType] = useState("Bed Sitter");
  const [tFullName, setTFullName] = useState("");
  const [tNationalId, setTNationalId] = useState("");
  const [tPhone, setTPhone] = useState("");
  const [tRent, setTRent] = useState("5500");
  const [tDeposit, setTDeposit] = useState("5500");
  const [tDueDay, setTDueDay] = useState("5");
  const [tMoveIn, setTMoveIn] = useState(new Date().toISOString().slice(0, 10));
  const [tWaterType, setTWaterType] = useState("Postpaid");
  const [tWaterMeter, setTWaterMeter] = useState("");
  const [tWaterBill, setTWaterBill] = useState("0");
  const [tPowerType, setTPowerType] = useState("Prepaid");
  const [tPowerMeter, setTPowerMeter] = useState("");
  const [tElecBill, setTElecBill] = useState("0");
  const [tPenalty, setTPenalty] = useState("0");
  const [tPenaltyNotes, setTPenaltyNotes] = useState("");
  const [tCaretakerRoom, setTCaretakerRoom] = useState(false);

  // Payment Form State
  const [pTenantId, setPTenantId] = useState("");
  const [pAmount, setPAmount] = useState("");
  const [pForMonth, setPForMonth] = useState(monthFilter);
  const [pChannel, setPChannel] = useState("M-Pesa Paybill");
  const [pTxnCode, setPTxnCode] = useState("");
  const [pPaidAt, setPPaidAt] = useState(new Date().toISOString().slice(0, 10));
  const [pNotes, setPNotes] = useState("");
  const [pSmsInput, setPSmsInput] = useState("");

  // Bulk SMS Inbox / Matcher State
  const [inboxRawSms, setInboxRawSms] = useState("");
  const [inboxMatches, setInboxMatches] = useState<
    Array<{
      txnCode: string;
      amount: number;
      phone: string;
      senderName: string;
      matchedTenant?: TenantRecord;
      existingPayment?: PaymentRecord;
    }>
  >([]);
  const [bulkVerifySummary, setBulkVerifySummary] = useState("");

  // New Plot Form
  const [showPlotForm, setShowPlotForm] = useState(false);
  const [plName, setPlName] = useState("");
  const [plLocation, setPlLocation] = useState("Eldoret");
  const [plUnits, setPlUnits] = useState("10");
  const [plLandlord, setPlLandlord] = useState("");
  const [plLandlordPhone, setPlLandlordPhone] = useState("");
  const [plCaretaker, setPlCaretaker] = useState("");
  const [plCaretakerPhone, setPlCaretakerPhone] = useState("");
  const [plCaretakerRoom, setPlCaretakerRoom] = useState(false);

  // Vacant Unit Form
  const [vuPlotId, setVuPlotId] = useState("");
  const [vuUnitNo, setVuUnitNo] = useState("");
  const [vuType, setVuType] = useState("Bed Sitter");
  const [vuRent, setVuRent] = useState("5500");
  const [vuStatus, setVuStatus] = useState("Ready to Let");
  const [vuNotes, setVuNotes] = useState("");

  // New Agreement Form
  const [agTenantId, setAgTenantId] = useState("");
  const [agSigningMode, setAgSigningMode] = useState<"online" | "offline">("online");

  // Branding & Settings Form
  const [brName, setBrName] = useState("");
  const [brTagline, setBrTagline] = useState("");
  const [brLocation, setBrLocation] = useState("");
  const [brManager, setBrManager] = useState("");
  const [brPhone, setBrPhone] = useState("");
  const [brPaybillBiz, setBrPaybillBiz] = useState("");
  const [brPaybillAcc, setBrPaybillAcc] = useState("");
  const [brPaybillName, setBrPaybillName] = useState("");
  const [brCommPct, setBrCommPct] = useState("10");
  const [brPayoutBank, setBrPayoutBank] = useState("");
  const [brPayoutPaybill, setBrPayoutPaybill] = useState("");
  const [brPayoutAcc, setBrPayoutAcc] = useState("");
  const [brPayoutName, setBrPayoutName] = useState("");
  const [brLogoData, setBrLogoData] = useState("");
  const [brStampData, setBrStampData] = useState("");
  const [brLandlordPin, setBrLandlordPin] = useState("2026");
  const [brWaUrl, setBrWaUrl] = useState("");
  const [brWaKey, setBrWaKey] = useState("");

  // Bulk Messages Preview Modal
  const [bulkMessageModal, setBulkMessageModal] = useState<{
    title: string;
    items: Array<{ tenant: TenantRecord; text: string }>;
  } | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError("");

    if (agreementParam) {
      const res = await safeFetchJson<{
        agreement: AgreementRecord;
        photos: AgreementPhotoRecord[];
        agencyBranding: {
          name: string;
          tagline: string;
          location: string;
          phone: string;
          logoData: string;
        };
      }>(`/api/workspace?agreement=${encodeURIComponent(agreementParam)}`);
      if (!res.ok || !res.data?.agreement) {
        setLoadError(res.error || "Agreement link not found.");
        setLoading(false);
        return;
      }
      setStandaloneAgreement(res.data);
      setLoading(false);
      return;
    }

    const res = await safeFetchJson<WorkspacePayload>("/api/workspace");
    if (res.status === 401) {
      router.push("/login");
      return;
    }

    if (!res.ok || !res.data) {
      // Offline fallback from localStorage
      try {
        const cachedAgency = localStorage.getItem("ambua_nest_realty_agency_v2");
        const cachedTenants = localStorage.getItem("ambua_nest_realty_tenants_v2");
        const cachedPayments = localStorage.getItem("ambua_nest_realty_payments_v2");
        const cachedPlots = localStorage.getItem("ambua_nest_realty_plots_v2");
        if (cachedAgency && cachedTenants && cachedPayments) {
          setData({
            agency: JSON.parse(cachedAgency),
            plots: cachedPlots ? JSON.parse(cachedPlots) : [],
            vacantUnits: [],
            tenants: JSON.parse(cachedTenants),
            payments: JSON.parse(cachedPayments),
            agreements: [],
            agreementPhotos: [],
            notifications: [],
          });
          setLoadError("Offline mode — loaded locally saved snapshot.");
          setLoading(false);
          return;
        }
      } catch {
        // Ignore storage read failure
      }
      setLoadError(res.error || "Could not load workspace.");
      setLoading(false);
      return;
    }

    const payload = res.data;
    setData(payload);
    setLoading(false);

    // Sync offline localStorage backup cleanly
    try {
      localStorage.setItem("ambua_nest_realty_agency_v2", JSON.stringify(payload.agency));
      localStorage.setItem("ambua_nest_realty_tenants_v2", JSON.stringify(payload.tenants));
      localStorage.setItem("ambua_nest_realty_payments_v2", JSON.stringify(payload.payments));
      localStorage.setItem("ambua_nest_realty_plots_v2", JSON.stringify(payload.plots));
    } catch {
      // Ignore quota errors
    }

    // Hydrate branding/settings form
    const ag = payload.agency;
    setBrName(ag.name);
    setBrTagline(ag.tagline);
    setBrLocation(ag.location);
    setBrManager(ag.managerName);
    setBrPhone(ag.phone);
    setBrPaybillBiz(ag.paybillBusinessNo);
    setBrPaybillAcc(ag.paybillAccountNo);
    setBrPaybillName(ag.paybillAccountName);
    setBrCommPct(String(ag.commissionPct));
    setBrPayoutBank(ag.payoutBank);
    setBrPayoutPaybill(ag.payoutPaybill);
    setBrPayoutAcc(ag.payoutAccount);
    setBrPayoutName(ag.payoutAccountName);
    setBrLogoData(ag.logoData);
    setBrStampData(ag.stampData);
    setBrLandlordPin(ag.landlordPin);
    setBrWaUrl(ag.whatsappGatewayUrl || "");
    setBrWaKey(ag.whatsappGatewayKey || "");

    if (payload.plots[0] && !tPlotId) setTPlotId(payload.plots[0].id);
    if (payload.plots[0] && !vuPlotId) setVuPlotId(payload.plots[0].id);

    // Update page title & dynamic favicon
    document.title = `${ag.name} — Property Management`;
    if (ag.logoData) {
      const iconLink = document.querySelector("link[rel*='icon']") as HTMLLinkElement | null;
      if (iconLink) iconLink.href = ag.logoData;
    }
  }, [agreementParam, router, tPlotId, vuPlotId]);

  useEffect(() => {
    setOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    loadWorkspace();
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [loadWorkspace]);

  function notify(type: "ok" | "err", text: string) {
    setToast({ type, text });
    setTimeout(() => setToast(null), 5000);
  }

  // Standalone Sign-Only screen (?agreement=REF)
  if (agreementParam) {
    if (loading) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center text-sm text-slate-600">
          Loading Tenancy Agreement {agreementParam}...
        </div>
      );
    }
    if (!standaloneAgreement) {
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6 text-sm text-red-700">
          {loadError || "Agreement not found."}
        </div>
      );
    }
    return (
      <SigningScreen
        agreement={standaloneAgreement.agreement}
        photos={standaloneAgreement.photos}
        agencyBranding={standaloneAgreement.agencyBranding}
        isStandaloneLink
        onSigned={loadWorkspace}
      />
    );
  }

  if (loading && !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm font-medium text-slate-600">
        Loading workspace...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-white border border-slate-200 p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-red-700">{loadError || "Workspace unavailable"}</p>
          <button
            type="button"
            onClick={loadWorkspace}
            className="rounded-xl bg-emerald-700 text-white px-4 py-2 text-xs font-semibold"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const { agency, plots, vacantUnits, tenants, payments, agreements, agreementPhotos } =
    data;

  // Role PIN Lock ONLY for ?role=caretaker or ?role=landlord links (Admin is password-free!)
  if (roleParam && !rolePinUnlocked) {
    const targetPlot = plots.find(
      (p) =>
        p.id === plotParam ||
        p.slug === plotParam ||
        p.name.toLowerCase().includes((plotParam || "").toLowerCase())
    );
    const expectedPin =
      roleParam === "landlord"
        ? agency.landlordPin || "2026"
        : targetPlot?.caretakerPin || "1234";

    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (rolePinInput.trim() === expectedPin) {
              setRolePinUnlocked(true);
              setRolePinError("");
            } else {
              setRolePinError("Incorrect 4-digit PIN. Please check with your agency manager.");
            }
          }}
          className="max-w-sm w-full rounded-2xl bg-white p-6 space-y-4 shadow-xl"
        >
          <div className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-emerald-700" />
            <div>
              <h1 className="text-sm font-bold text-slate-900">
                {agency.name} — {roleParam === "landlord" ? "Landlord Portal" : `Caretaker: ${targetPlot?.name || "Plot"}`}
              </h1>
              <p className="text-xs text-slate-500">Enter your 4-digit access PIN</p>
            </div>
          </div>
          {rolePinError && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {rolePinError}
            </p>
          )}
          <input
            type="password"
            maxLength={4}
            inputMode="numeric"
            required
            value={rolePinInput}
            onChange={(e) => setRolePinInput(e.target.value)}
            placeholder="4-digit PIN"
            className="w-full text-center tracking-[0.5em] text-lg font-mono rounded-xl border border-slate-300 px-4 py-2.5"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white py-2.5 text-sm font-bold"
          >
            Unlock View
          </button>
        </form>
      </div>
    );
  }

  // Computed metrics for Overview & Filters
  const activeTenantsAll = tenants.filter((t) => t.status === "active");
  const scopedTenants = activeTenantsAll.filter(
    (t) => plotFilter === "all" || t.plotId === plotFilter
  );
  const scopedVacant = vacantUnits.filter(
    (v) => plotFilter === "all" || v.plotId === plotFilter
  );
  const scopedPlots = plots.filter(
    (p) => plotFilter === "all" || p.id === plotFilter
  );
  const totalCapacityUnits = Math.max(
    scopedTenants.length + scopedVacant.length,
    scopedPlots.reduce((s, p) => s + p.totalUnits, 0)
  );
  const occupancyPct =
    totalCapacityUnits > 0
      ? Math.round((scopedTenants.length / totalCapacityUnits) * 100)
      : 0;

  const monthPayments = payments.filter(
    (p) =>
      p.forMonth === monthFilter &&
      (plotFilter === "all" || p.plotId === plotFilter)
  );
  const approvedMonthPayments = monthPayments.filter((p) => p.status === "Approved");
  const pendingApprovalPayments = payments.filter((p) => p.status === "Pending");

  const expectedMonthlyRent = scopedTenants.reduce(
    (s, t) => s + t.rentAmount + t.waterBill + t.electricityBill + t.penaltyAmount,
    0
  );
  const collectedThisMonth = approvedMonthPayments.reduce((s, p) => s + p.amount, 0);
  const collectionPct =
    expectedMonthlyRent > 0
      ? Math.min(100, Math.round((collectedThisMonth / expectedMonthlyRent) * 100))
      : 0;

  const arrearsList = scopedTenants
    .map((t) => {
      const paid = approvedMonthPayments
        .filter((p) => p.tenantId === t.id)
        .reduce((s, p) => s + p.amount, 0);
      const totalDue = t.rentAmount + t.waterBill + t.electricityBill + t.penaltyAmount;
      const balance = Math.max(0, totalDue - paid);
      const status =
        paid > totalDue
          ? "Overpaid"
          : balance === 0 && totalDue > 0
          ? "Paid"
          : paid > 0
          ? "Partial"
          : "Unpaid";
      return { tenant: t, paid, totalDue, balance, status };
    })
    .sort((a, b) => b.balance - a.balance);

  const totalArrears = arrearsList.reduce((s, x) => s + x.balance, 0);
  const activeVacateNotices = activeTenantsAll.filter(
    (t) => t.vacateStatus !== "none" && t.vacateStatus !== "approved_vacated"
  );
  const openAgreement = agreements.find((a) => a.id === openAgreementId) || null;

  const filteredTenantsList = arrearsList.filter(({ tenant: t, status }) => {
    const q = tenantSearch.trim().toLowerCase();
    if (
      q &&
      !(
        t.fullName.toLowerCase().includes(q) ||
        t.unitNumber.toLowerCase().includes(q) ||
        t.plotName.toLowerCase().includes(q) ||
        t.phone.toLowerCase().includes(q)
      )
    ) {
      return false;
    }
    if (unitTypeFilter !== "all" && t.unitType !== unitTypeFilter) return false;
    if (waterFilter !== "all" && t.waterType !== waterFilter) return false;
    if (powerFilter !== "all" && t.powerType !== powerFilter) return false;
    if (caretakerRoomFilter === "yes" && !t.caretakerRoomAvailable) return false;
    if (caretakerRoomFilter === "no" && t.caretakerRoomAvailable) return false;
    if (rentStatusFilter !== "all" && status !== rentStatusFilter) return false;
    return true;
  });

  // Handlers
  async function handleLogout() {
    await safeFetchJson("/api/agencies/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "logout" }),
    });
    router.push("/login");
    router.refresh();
  }

  function openAddTenantModal(prefill?: {
    plotId?: string;
    unitNumber?: string;
    unitType?: string;
    rent?: number;
  }) {
    setEditingTenant(null);
    setTPlotId(prefill?.plotId || plots[0]?.id || "");
    setTUnitNumber(prefill?.unitNumber || "");
    setTUnitType(prefill?.unitType || "Bed Sitter");
    setTFullName("");
    setTNationalId("");
    setTPhone("");
    setTRent(String(prefill?.rent ?? 5500));
    setTDeposit(String(prefill?.rent ?? 5500));
    setTDueDay("5");
    setTMoveIn(new Date().toISOString().slice(0, 10));
    setTWaterType("Postpaid");
    setTWaterMeter("");
    setTWaterBill("0");
    setTPowerType("Prepaid");
    setTPowerMeter("");
    setTElecBill("0");
    setTPenalty("0");
    setTPenaltyNotes("");
    setTCaretakerRoom(false);
    setTenantModalOpen(true);
  }

  function openEditTenantModal(t: TenantRecord) {
    setEditingTenant(t);
    setTPlotId(t.plotId);
    setTUnitNumber(t.unitNumber);
    setTUnitType(t.unitType);
    setTFullName(t.fullName);
    setTNationalId(t.nationalId);
    setTPhone(t.phone);
    setTRent(String(t.rentAmount));
    setTDeposit(String(t.depositAmount));
    setTDueDay(String(t.rentDueDay));
    setTMoveIn(t.moveInDate);
    setTWaterType(t.waterType);
    setTWaterMeter(t.waterMeterNo);
    setTWaterBill(String(t.waterBill));
    setTPowerType(t.powerType);
    setTPowerMeter(t.powerMeterNo);
    setTElecBill(String(t.electricityBill));
    setTPenalty(String(t.penaltyAmount));
    setTPenaltyNotes(t.penaltyNotes);
    setTCaretakerRoom(t.caretakerRoomAvailable);
    setTenantModalOpen(true);
  }

  async function handleSaveTenant(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmittingTenant) return; // Prevent double-submit on slow mobile networks!
    setIsSubmittingTenant(true);

    const payload = {
      id: editingTenant?.id,
      role: "admin",
      plotId: tPlotId,
      unitNumber: tUnitNumber,
      unitType: tUnitType,
      fullName: tFullName,
      nationalId: tNationalId,
      phone: tPhone,
      rentAmount: Number(tRent || 0),
      depositAmount: Number(tDeposit || 0),
      rentDueDay: Number(tDueDay || 5),
      moveInDate: tMoveIn,
      waterType: tWaterType,
      waterMeterNo: tWaterMeter,
      waterBill: Number(tWaterBill || 0),
      powerType: tPowerType,
      powerMeterNo: tPowerMeter,
      electricityBill: Number(tElecBill || 0),
      penaltyAmount: Number(tPenalty || 0),
      penaltyNotes: tPenaltyNotes,
      caretakerRoomAvailable: tCaretakerRoom,
    };

    const res = await safeFetchJson("/api/tenants", {
      method: editingTenant ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    setIsSubmittingTenant(false);
    if (!res.ok) {
      notify("err", res.error || "Could not save tenant.");
      return;
    }

    setTenantModalOpen(false);
    notify(
      "ok",
      editingTenant ? "Tenant updated cleanly." : "New tenant added without duplicates."
    );
    await loadWorkspace();
  }

  async function handleDeleteTenant(t: TenantRecord) {
    if (
      !window.confirm(
        `Delete tenant ${t.fullName} (${t.plotName} ${t.unitNumber})? Past payment history will remain intact.`
      )
    ) {
      return;
    }
    const res = await safeFetchJson(
      `/api/tenants?id=${encodeURIComponent(t.id)}&role=admin`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      notify("err", res.error || "Could not delete tenant.");
      return;
    }
    notify("ok", "Tenant removed; payment records preserved.");
    await loadWorkspace();
  }

  async function handleCompleteVacateClearance(t: TenantRecord) {
    const res = await safeFetchJson("/api/tenants", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: t.id,
        action: "approve-vacate-clearance",
        role: "admin",
      }),
    });
    if (!res.ok) {
      notify("err", res.error || "Vacate clearance failed.");
      return;
    }
    notify(
      "ok",
      `${t.plotName} — ${t.unitNumber} cleared as Vacated and moved to Vacant Units.`
    );
    await loadWorkspace();
  }

  function handleParseQuickSms() {
    const parsed = parseSingleSms(pSmsInput);
    if (!parsed) {
      notify("err", "No M-Pesa transaction code found in SMS.");
      return;
    }
    setPTxnCode(parsed.txnCode);
    if (parsed.amount > 0) setPAmount(String(parsed.amount));
    if (parsed.phone) {
      const last9 = parsed.phone.replace(/\D/g, "").slice(-9);
      const matched = activeTenantsAll.find(
        (t) => t.phone.replace(/\D/g, "").slice(-9) === last9
      );
      if (matched) setPTenantId(matched.id);
    }
    notify("ok", `Parsed code ${parsed.txnCode} cleanly!`);
  }

  async function handleSavePayment(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmittingPayment) return;
    setIsSubmittingPayment(true);

    const res = await safeFetchJson("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        role: "admin",
        tenantId: pTenantId,
        amount: Number(pAmount),
        forMonth: pForMonth,
        channel: pChannel,
        txnCode: pTxnCode,
        paidAt: pPaidAt,
        notes: pNotes,
        rawSms: pSmsInput,
      }),
    });
    setIsSubmittingPayment(false);

    if (!res.ok) {
      notify("err", res.error || "Could not record payment.");
      return;
    }

    setPaymentModalOpen(false);
    setPTxnCode("");
    setPAmount("");
    setPNotes("");
    setPSmsInput("");
    notify("ok", "Payment recorded with official ANR receipt & stamp!");
    await loadWorkspace();
  }

  async function handlePaymentApproval(
    paymentId: string,
    action: "approve" | "reject"
  ) {
    const reviewNote =
      action === "reject"
        ? window.prompt("Optional note for Caretaker/Tenant:", "Code/amount mismatch") ||
          "Requires verification"
        : "Approved by Admin";

    const res = await safeFetchJson("/api/payments", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: paymentId, action, role: "admin", reviewNote }),
    });
    if (!res.ok) {
      notify("err", res.error || "Could not update payment status.");
      return;
    }
    notify(
      "ok",
      action === "approve" ? "Payment Approved & Stamped!" : "Marked Not Approved."
    );
    await loadWorkspace();
  }

  async function handleDeletePayment(id: string) {
    if (!window.confirm("Delete this payment record?")) return;
    const res = await safeFetchJson(
      `/api/payments?id=${encodeURIComponent(id)}&role=admin`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      notify("err", res.error || "Failed to delete payment.");
      return;
    }
    notify("ok", "Payment deleted.");
    await loadWorkspace();
  }

  function handleAnalyzeInboxSms() {
    const parsed = parseBulkSmsMessages(inboxRawSms);
    if (parsed.length === 0) {
      notify("err", "No 10-character M-Pesa/Bank transaction codes found.");
      return;
    }
    const items = parsed.map((entry) => {
      const last9 = entry.phone.replace(/\D/g, "").slice(-9);
      const matchedTenant = last9
        ? activeTenantsAll.find((t) => t.phone.replace(/\D/g, "").slice(-9) === last9)
        : undefined;
      const existingPayment = payments.find(
        (p) => p.txnCode.toUpperCase() === entry.txnCode.toUpperCase()
      );
      return {
        txnCode: entry.txnCode,
        amount: entry.amount,
        phone: entry.phone,
        senderName: entry.senderName,
        matchedTenant,
        existingPayment,
      };
    });
    setInboxMatches(items);
  }

  async function handleAutoMatchSmsFromAdmin() {
    const res = await safeFetchJson<{ summary: string }>("/api/payments", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "landlord-sms-match", rawSms: inboxRawSms }),
    });
    if (!res.ok || !res.data) {
      notify("err", res.error || "Bulk SMS matching failed.");
      return;
    }
    setBulkVerifySummary(res.data.summary);
    notify("ok", res.data.summary);
    await loadWorkspace();
  }

  async function handleCreatePlot(e: React.FormEvent) {
    e.preventDefault();
    const res = await safeFetchJson("/api/plots", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: plName,
        location: plLocation,
        totalUnits: Number(plUnits || 0),
        landlordName: plLandlord || agency.managerName,
        landlordPhone: plLandlordPhone,
        caretakerName: plCaretaker || "Plot Caretaker",
        caretakerPhone: plCaretakerPhone,
        caretakerRoomAvailable: plCaretakerRoom,
      }),
    });
    if (!res.ok) {
      notify("err", res.error || "Could not add plot.");
      return;
    }
    setPlName("");
    setShowPlotForm(false);
    notify("ok", "New plot & dedicated Caretaker tab added!");
    await loadWorkspace();
  }

  async function handleCreateVacantUnit(e: React.FormEvent) {
    e.preventDefault();
    const res = await safeFetchJson("/api/vacant-units", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        plotId: vuPlotId,
        unitNumber: vuUnitNo,
        unitType: vuType,
        monthlyRent: Number(vuRent || 0),
        status: vuStatus,
        notes: vuNotes,
      }),
    });
    if (!res.ok) {
      notify("err", res.error || "Failed to add vacant unit.");
      return;
    }
    setVuUnitNo("");
    setVuNotes("");
    notify("ok", "Vacant unit added cleanly!");
    await loadWorkspace();
  }

  async function handleCreateAgreement(e: React.FormEvent) {
    e.preventDefault();
    if (!agTenantId) {
      notify("err", "Please select a tenant to generate an agreement.");
      return;
    }
    const res = await safeFetchJson<{ agreement: AgreementRecord }>("/api/agreements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        tenantId: agTenantId,
        signingMode: agSigningMode,
      }),
    });
    if (!res.ok || !res.data?.agreement) {
      notify("err", res.error || "Could not create agreement.");
      return;
    }
    notify("ok", `Agreement ${res.data.agreement.refCode} created!`);
    setOpenAgreementId(res.data.agreement.id);
    await loadWorkspace();
  }

  async function handleSaveBranding(e: React.FormEvent) {
    e.preventDefault();
    const res = await safeFetchJson("/api/agencies", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: brName,
        tagline: brTagline,
        location: brLocation,
        managerName: brManager,
        phone: brPhone,
        paybillBusinessNo: brPaybillBiz,
        paybillAccountNo: brPaybillAcc,
        paybillAccountName: brPaybillName,
        commissionPct: Number(brCommPct || 10),
        payoutBank: brPayoutBank,
        payoutPaybill: brPayoutPaybill,
        payoutAccount: brPayoutAcc,
        payoutAccountName: brPayoutName,
        logoData: brLogoData,
        stampData: brStampData,
        landlordPin: brLandlordPin,
        whatsappGatewayUrl: brWaUrl,
        whatsappGatewayKey: brWaKey,
      }),
    });
    if (!res.ok) {
      notify("err", res.error || "Could not save branding/settings.");
      return;
    }
    notify("ok", "White-label branding, official stamp & settings saved!");
    await loadWorkspace();
  }

  function handleImageUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (v: string) => void
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setter(String(reader.result || ""));
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  function exportCsv(type: "tenants" | "payments") {
    const rows =
      type === "tenants"
        ? [
            [
              "Plot",
              "Unit",
              "Type",
              "Tenant Name",
              "National ID",
              "Phone",
              "Rent",
              "Deposit",
              "Water Type",
              "Power Type",
              "Status",
            ],
            ...tenants.map((t) => [
              t.plotName,
              t.unitNumber,
              t.unitType,
              t.fullName,
              t.nationalId,
              t.phone,
              t.rentAmount,
              t.depositAmount,
              t.waterType,
              t.powerType,
              t.status,
            ]),
          ]
        : [
            [
              "Receipt",
              "Plot",
              "House No",
              "Tenant",
              "Phone",
              "For Month",
              "Amount",
              "Channel",
              "Txn Code",
              "Paid Date",
              "Status",
            ],
            ...payments.map((p) => [
              p.receiptCode,
              p.plotName,
              p.houseNo,
              p.tenantName,
              p.phone,
              p.forMonth,
              p.amount,
              p.channel,
              p.txnCode,
              p.paidAt,
              p.status,
            ]),
          ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${agency.slug}-${type}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleExportBackupJson() {
    const res = await safeFetchJson<Record<string, unknown>>("/api/backup");
    if (!res.ok || !res.data) {
      notify("err", res.error || "Could not export backup.");
      return;
    }
    const blob = new Blob([JSON.stringify(res.data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ambua-nest-rent-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleRestoreBackupJson(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    try {
      const json = JSON.parse(text);
      const res = await safeFetchJson("/api/backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "restore", ...json }),
      });
      if (!res.ok) {
        notify("err", res.error || "Restore failed.");
        return;
      }
      notify("ok", "JSON backup restored cleanly!");
      await loadWorkspace();
    } catch {
      notify("err", "Invalid JSON backup file.");
    }
    e.target.value = "";
  }

  const isLockedRoleLink = Boolean(roleParam);
  const showSidebar = viewRole === "admin" && !isLockedRoleLink;
  const monogram = agency.name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

  const navSections: Array<{
    title: string;
    items: Array<{ id: NavTab; label: string; icon: React.ReactNode; badge?: number }>;
  }> = [
    {
      title: "OPERATIONS",
      items: [
        { id: "overview", label: "Overview", icon: <LayoutDashboard className="h-4 w-4" /> },
        { id: "plots", label: "Plots", icon: <Building2 className="h-4 w-4" /> },
        { id: "tenants", label: "Tenants", icon: <Users className="h-4 w-4" /> },
        {
          id: "payments",
          label: "Payments",
          icon: <CreditCard className="h-4 w-4" />,
          badge: pendingApprovalPayments.length || undefined,
        },
        { id: "agreements", label: "Agreements", icon: <FileText className="h-4 w-4" /> },
      ],
    },
    {
      title: "FIELD & CARETAKER",
      items: [
        { id: "photos", label: "House Photos", icon: <Camera className="h-4 w-4" /> },
        {
          id: "vacates",
          label: "Vacate Notices",
          icon: <DoorOpen className="h-4 w-4" />,
          badge: activeVacateNotices.length || undefined,
        },
      ],
    },
    {
      title: "AGENCY",
      items: [
        { id: "branding", label: "Branding & Stamp", icon: <Palette className="h-4 w-4" /> },
        { id: "subscription", label: "Subscription", icon: <Sparkles className="h-4 w-4" /> },
        { id: "settings", label: "Settings", icon: <Settings className="h-4 w-4" /> },
      ],
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 relative">
      {/* Subtle Centered Brand Watermark across views */}
      {agency.logoData && (
        <div className="pointer-events-none fixed inset-0 z-0 flex items-center justify-center opacity-[0.045]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={agency.logoData}
            alt=""
            className="w-80 h-80 object-contain select-none"
          />
        </div>
      )}

      {/* Permanently Slim White-Labeled Top Bar */}
      <header className="sticky top-0 z-40 h-12 bg-white border-b border-slate-200 px-3 sm:px-4 flex items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-2.5 min-w-0">
          {showSidebar && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle sidebar"
              className="lg:hidden rounded-lg p-1.5 text-slate-700 hover:bg-slate-100"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}
          <div className="h-7 w-7 shrink-0 rounded-lg bg-emerald-700 text-white font-bold text-xs flex items-center justify-center overflow-hidden border border-emerald-800/20">
            {agency.logoData ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={agency.logoData}
                alt={agency.name}
                className="h-full w-full object-cover bg-white"
              />
            ) : (
              monogram
            )}
          </div>
          <span className="font-semibold text-sm text-slate-900 truncate">
            {agency.name}
          </span>
          <span
            className={`hidden md:inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
              online ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"
            }`}
          >
            {online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {online ? "Online" : "Offline"}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {!isLockedRoleLink && (
            <div className="hidden sm:flex items-center rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
              {(["admin", "landlord", "caretaker"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setViewRole(r)}
                  className={`rounded-md px-2 py-1 capitalize transition ${
                    viewRole === r
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          )}

          <span className="hidden md:inline-block rounded-full bg-slate-100 border border-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
            {agency.billing?.planLabel || agency.plan.toUpperCase()}
          </span>

          {viewRole === "admin" && !isLockedRoleLink && (
            <button
              type="button"
              onClick={() => {
                setPTenantId(activeTenantsAll[0]?.id || "");
                setPForMonth(monthFilter);
                setPaymentModalOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-2.5 py-1.5 text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden xs:inline">Log Payment</span>
              <span className="xs:hidden">Pay</span>
            </button>
          )}

          {!isLockedRoleLink && (
            <button
              type="button"
              onClick={handleLogout}
              title="Logout"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 hover:bg-slate-100 px-2 py-1.5 text-xs font-medium text-slate-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          )}
        </div>
      </header>

      {/* Mobile Sidebar Backdrop */}
      {showSidebar && mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
        />
      )}

      {/* Organized Left Sidebar */}
      {showSidebar && (
        <aside
          className={`fixed top-12 bottom-0 left-0 z-50 w-64 bg-slate-900 text-slate-100 flex flex-col justify-between overflow-y-auto transition-transform duration-200 lg:translate-x-0 print:hidden ${
            mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="p-3 space-y-5">
            {navSections.map((sec) => (
              <div key={sec.title} className="space-y-1">
                <p className="px-3 text-[10px] font-bold tracking-wider uppercase text-slate-400">
                  {sec.title}
                </p>
                {sec.items.map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition ${
                        active
                          ? "bg-emerald-600/20 text-emerald-300 border-l-2 border-emerald-400"
                          : "text-slate-300 hover:bg-slate-800/80 hover:text-white"
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        {item.icon}
                        {item.label}
                      </span>
                      {item.badge ? (
                        <span className="rounded-full bg-amber-500 text-slate-950 px-1.5 py-0.5 text-[10px] font-bold">
                          {item.badge}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ))}

            {/* Platform Billing strictly for primary Platform Owner */}
            {agency.isPrimary && (
              <div className="space-y-1 pt-2 border-t border-slate-800">
                <Link
                  href="/platform"
                  className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-slate-800/80"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Platform Billing
                </Link>
              </div>
            )}
          </div>

          <div className="p-3 border-t border-slate-800 text-[11px] text-slate-400 space-y-0.5">
            <p className="font-semibold text-slate-200 truncate">{agency.managerName}</p>
            <p className="truncate">
              {agency.location} • {agency.phone}
            </p>
          </div>
        </aside>
      )}

      {/* Main Scrollable Pane */}
      <main
        className={`relative z-10 min-h-[calc(100vh-3rem)] p-4 sm:p-6 space-y-5 ${
          showSidebar ? "lg:pl-70" : ""
        }`}
      >
        {toast && (
          <div
            className={`fixed bottom-4 right-4 z-[9998] rounded-xl px-4 py-2.5 text-xs font-semibold shadow-lg border ${
              toast.type === "ok"
                ? "bg-emerald-900 text-white border-emerald-700"
                : "bg-red-900 text-white border-red-700"
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* Trial Countdown / Subscription Lock Banner */}
        <SubscriptionLockPanel agency={agency} onRenewed={loadWorkspace} />

        {/* Mobile Role Quick-Switch */}
        {!isLockedRoleLink && (
          <div className="flex sm:hidden items-center gap-1.5 rounded-xl bg-white border border-slate-200 p-1 text-xs font-semibold">
            {(["admin", "landlord", "caretaker"] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setViewRole(r)}
                className={`flex-1 rounded-lg py-1.5 capitalize ${
                  viewRole === r ? "bg-slate-900 text-white" : "text-slate-600"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        )}

        {/* LANDLORD VIEW */}
        {viewRole === "landlord" && (
          <LandlordView
            agency={agency}
            plots={plots}
            tenants={tenants}
            vacantUnits={vacantUnits}
            payments={payments}
            agreements={agreements}
            agreementPhotos={agreementPhotos}
            forMonth={monthFilter}
            onMonthChange={setMonthFilter}
            onRefresh={loadWorkspace}
            onOpenAgreement={(ag) => setOpenAgreementId(ag.id)}
            onOpenReceipt={(p) => setReceiptPayment(p)}
          />
        )}

        {/* CARETAKER VIEW */}
        {viewRole === "caretaker" && (
          <CaretakerView
            agency={agency}
            plots={plots}
            tenants={tenants}
            vacantUnits={vacantUnits}
            payments={payments}
            agreements={agreements}
            agreementPhotos={agreementPhotos}
            lockedPlotParam={roleParam === "caretaker" ? plotParam : null}
            onRefresh={loadWorkspace}
            onOpenVacate={(t) => setVacateTenant(t)}
            onOpenAgreement={(ag) => setOpenAgreementId(ag.id)}
          />
        )}

        {/* ADMIN VIEW */}
        {viewRole === "admin" && (
          <>
            {/* Global Plot & Month Filter Bar on Overview / Tenants / Payments */}
            {(activeTab === "overview" ||
              activeTab === "tenants" ||
              activeTab === "payments") && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white border border-slate-200/80 shadow-xs px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label className="font-semibold text-slate-600" htmlFor="plotFilter">
                    Plot:
                  </label>
                  <select
                    id="plotFilter"
                    value={plotFilter}
                    onChange={(e) => setPlotFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium"
                  >
                    <option value="all">All Plots ({plots.length})</option>
                    {plots.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>

                  <label className="font-semibold text-slate-600 ml-2" htmlFor="monthFilter">
                    Month:
                  </label>
                  <input
                    id="monthFilter"
                    type="month"
                    value={monthFilter}
                    onChange={(e) => setMonthFilter(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium"
                  />
                </div>
                <button
                  type="button"
                  onClick={loadWorkspace}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Sync
                </button>
              </div>
            )}

            {/* OVERVIEW TAB */}
            {activeTab === "overview" && (
              <div className="space-y-4">
                {/* 4 Compact KPI Metric Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-xl bg-white border border-slate-200/80 shadow-xs p-4 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Occupancy
                    </p>
                    <p className="text-xl font-bold tabular-nums text-slate-900">
                      {scopedTenants.length} / {totalCapacityUnits}
                    </p>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 rounded-full"
                        style={{ width: `${occupancyPct}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {occupancyPct}% occupied • {scopedVacant.length} vacant
                    </p>
                  </div>

                  <div className="rounded-xl bg-white border border-slate-200/80 shadow-xs p-4 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Rent Collected This Month
                    </p>
                    <p className="text-xl font-bold tabular-nums text-emerald-700">
                      {formatKsh(collectedThisMonth)}
                    </p>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 rounded-full"
                        style={{ width: `${collectionPct}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {collectionPct}% of {formatKsh(expectedMonthlyRent)}
                    </p>
                  </div>

                  <div className="rounded-xl bg-white border border-slate-200/80 shadow-xs p-4 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Rent Arrears / Pending
                    </p>
                    <p className="text-xl font-bold tabular-nums text-rose-700">
                      {formatKsh(totalArrears)}
                    </p>
                    <p className="text-[11px] text-amber-700 font-medium">
                      {pendingApprovalPayments.length} pending Caretaker approvals
                    </p>
                  </div>

                  <div className="rounded-xl bg-white border border-slate-200/80 shadow-xs p-4 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Agreements &amp; Notices
                    </p>
                    <p className="text-xl font-bold tabular-nums text-slate-900">
                      {agreements.length} Leases
                    </p>
                    <p className="text-[11px] text-slate-600">
                      {activeVacateNotices.length} active vacate notices
                    </p>
                  </div>
                </div>

                {/* Quick Actions Bar */}
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-white border border-slate-200/80 shadow-xs p-3">
                  <span className="text-[11px] font-bold uppercase text-slate-500 mr-1">
                    Quick Actions:
                  </span>
                  <button
                    type="button"
                    onClick={() => openAddTenantModal()}
                    className="inline-flex items-center gap-1 rounded-full bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Tenant
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPTenantId(activeTenantsAll[0]?.id || "");
                      setPForMonth(monthFilter);
                      setPaymentModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Record Rent
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("agreements")}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 px-3 py-1.5 text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tenant Sign Link
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab("payments");
                      setPaymentSubTab("sms_inbox");
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 px-3 py-1.5 text-xs font-semibold"
                  >
                    <Wand2 className="h-3.5 w-3.5 text-emerald-700" />
                    Bulk SMS Matcher
                  </button>
                </div>

                {/* Two-Column Activity Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Recent M-Pesa Payments (Latest 5) */}
                  <div className="rounded-xl bg-white border border-slate-200/80 shadow-xs p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        Recent M-Pesa Payments
                      </h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab("payments")}
                        className="text-xs font-semibold text-emerald-700 hover:underline"
                      >
                        View All →
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      {payments.slice(0, 5).map((p) => (
                        <div
                          key={p.id}
                          className="py-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">
                              {p.tenantName} — {p.plotName} ({p.houseNo})
                            </p>
                            <p className="text-slate-500 font-mono">
                              {p.txnCode} • {p.paidAt} • {p.receiptCode}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-bold tabular-nums text-emerald-700">
                              {formatKsh(p.amount)}
                            </p>
                            <button
                              type="button"
                              onClick={() => setReceiptPayment(p)}
                              className={`text-[10px] font-bold underline ${
                                p.status === "Approved"
                                  ? "text-emerald-700"
                                  : "text-amber-700"
                              }`}
                            >
                              {p.status} • Receipt
                            </button>
                          </div>
                        </div>
                      ))}
                      {payments.length === 0 && (
                        <p className="py-4 text-slate-500">No payments recorded yet.</p>
                      )}
                    </div>
                  </div>

                  {/* Arrears Watchlist */}
                  <div className="rounded-xl bg-white border border-slate-200/80 shadow-xs p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        Arrears Watchlist ({monthFilter})
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          const dueItems = arrearsList
                            .filter((x) => x.balance > 0)
                            .map((x) => ({
                              tenant: x.tenant,
                              text: buildRentReminderMessage({
                                agency,
                                plot: plots.find((pl) => pl.id === x.tenant.plotId),
                                tenant: x.tenant,
                                forMonth: monthFilter,
                                balanceDue: x.balance,
                              }),
                            }));
                          setBulkMessageModal({
                            title: `Automatic Rent Reminders (${dueItems.length} Tenants Due)`,
                            items: dueItems,
                          });
                        }}
                        className="text-xs font-semibold text-emerald-700 hover:underline"
                      >
                        Auto-Remind All Due →
                      </button>
                    </div>
                    <div className="divide-y divide-slate-100 text-xs">
                      {arrearsList
                        .filter((x) => x.balance > 0)
                        .slice(0, 6)
                        .map(({ tenant: t, balance }) => (
                          <div
                            key={t.id}
                            className="py-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 truncate">
                                {t.fullName} — {t.plotName} ({t.unitNumber})
                              </p>
                              <p className="text-slate-500">
                                {t.phone} • Due day {t.rentDueDay}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-bold tabular-nums text-rose-700">
                                {formatKsh(balance)}
                              </span>
                              <a
                                href={buildWhatsAppUrl(
                                  t.phone,
                                  buildRentReminderMessage({
                                    agency,
                                    plot: plots.find((pl) => pl.id === t.plotId),
                                    tenant: t,
                                    forMonth: monthFilter,
                                    balanceDue: balance,
                                  })
                                )}
                                target="_blank"
                                rel="noreferrer"
                                className="rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                              >
                                Remind
                              </a>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* PLOTS & VACANT UNITS TAB */}
            {activeTab === "plots" && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900">
                    Plots &amp; Vacant Units ({plots.length} Plots • {vacantUnits.length}{" "}
                    Vacant)
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowPlotForm(!showPlotForm)}
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2 text-xs font-semibold"
                  >
                    <Plus className="h-4 w-4" />
                    Add New Plot
                  </button>
                </div>

                {showPlotForm && (
                  <form
                    onSubmit={handleCreatePlot}
                    className="rounded-xl bg-white border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs"
                  >
                    <input
                      required
                      value={plName}
                      onChange={(e) => setPlName(e.target.value)}
                      placeholder="Plot Name (e.g. Benom Kapsoya)"
                      className="rounded-lg border border-slate-300 px-3 py-2"
                    />
                    <input
                      value={plLocation}
                      onChange={(e) => setPlLocation(e.target.value)}
                      placeholder="Location"
                      className="rounded-lg border border-slate-300 px-3 py-2"
                    />
                    <input
                      type="number"
                      value={plUnits}
                      onChange={(e) => setPlUnits(e.target.value)}
                      placeholder="Total Units"
                      className="rounded-lg border border-slate-300 px-3 py-2"
                    />
                    <input
                      value={plLandlord}
                      onChange={(e) => setPlLandlord(e.target.value)}
                      placeholder="Landlord Name"
                      className="rounded-lg border border-slate-300 px-3 py-2"
                    />
                    <input
                      value={plLandlordPhone}
                      onChange={(e) => setPlLandlordPhone(e.target.value)}
                      placeholder="Landlord Phone"
                      className="rounded-lg border border-slate-300 px-3 py-2"
                    />
                    <input
                      value={plCaretaker}
                      onChange={(e) => setPlCaretaker(e.target.value)}
                      placeholder="Caretaker Name"
                      className="rounded-lg border border-slate-300 px-3 py-2"
                    />
                    <input
                      value={plCaretakerPhone}
                      onChange={(e) => setPlCaretakerPhone(e.target.value)}
                      placeholder="Caretaker Phone"
                      className="rounded-lg border border-slate-300 px-3 py-2"
                    />
                    <label className="inline-flex items-center gap-2 font-medium px-2">
                      <input
                        type="checkbox"
                        checked={plCaretakerRoom}
                        onChange={(e) => setPlCaretakerRoom(e.target.checked)}
                      />
                      Caretaker Room Available
                    </label>
                    <button
                      type="submit"
                      className="rounded-lg bg-emerald-700 text-white font-bold py-2 px-3"
                    >
                      Save Plot
                    </button>
                  </form>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {plots.map((p) => {
                    const countActive = activeTenantsAll.filter(
                      (t) => t.plotId === p.id
                    ).length;
                    const countVac = vacantUnits.filter((v) => v.plotId === p.id).length;
                    return (
                      <div
                        key={p.id}
                        className="rounded-xl bg-white border border-slate-200 p-4 space-y-2 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-bold text-slate-900">{p.name}</h3>
                            <p className="text-slate-500">{p.location}</p>
                          </div>
                          <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-bold">
                            {countActive} Active / {countVac} Vacant
                          </span>
                        </div>
                        <p>
                          Landlord: <strong>{p.landlordName}</strong>
                        </p>
                        <p>
                          Caretaker: <strong>{p.caretakerName}</strong> ({p.caretakerPhone || "N/A"})
                        </p>
                        <p className="text-slate-600">
                          Paybill {p.paybillBusinessNo} • Acc {p.paybillAccountNo} (
                          {p.paybillAccountName})
                        </p>
                        <p className="text-slate-600">
                          Caretaker Room:{" "}
                          <strong>{p.caretakerRoomAvailable ? "Available" : "None"}</strong>
                        </p>
                      </div>
                    );
                  })}
                </div>

                {/* Dedicated Vacant Units Section */}
                <div className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900">
                    Vacant Units Available to Let ({vacantUnits.length})
                  </h3>
                  <form
                    onSubmit={handleCreateVacantUnit}
                    className="grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200"
                  >
                    <select
                      value={vuPlotId}
                      onChange={(e) => setVuPlotId(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                    >
                      {plots.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      required
                      value={vuUnitNo}
                      onChange={(e) => setVuUnitNo(e.target.value)}
                      placeholder="House / Unit Code"
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                    />
                    <select
                      value={vuType}
                      onChange={(e) => setVuType(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                    >
                      {UNIT_TYPES.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                    <input
                      required
                      type="number"
                      value={vuRent}
                      onChange={(e) => setVuRent(e.target.value)}
                      placeholder="Rent (KSh)"
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                    />
                    <select
                      value={vuStatus}
                      onChange={(e) => setVuStatus(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                    >
                      <option value="Ready to Let">Ready to Let</option>
                      <option value="Cleaning/Repairs">Cleaning/Repairs</option>
                    </select>
                    <button
                      type="submit"
                      className="rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-3 py-1.5"
                    >
                      + Add Vacant
                    </button>
                  </form>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                    {vacantUnits.map((v) => (
                      <div
                        key={v.id}
                        className="rounded-xl border border-slate-200 p-3.5 space-y-2"
                      >
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="font-bold text-sm text-slate-900">
                              {v.plotName} — {v.unitNumber}
                            </p>
                            <p className="text-slate-600">
                              {v.unitType} • {formatKsh(v.monthlyRent)}/mo
                            </p>
                          </div>
                          <span className="rounded-full bg-sky-100 text-sky-800 px-2 py-0.5 text-[10px] font-bold">
                            {v.status}
                          </span>
                        </div>
                        {v.notes && <p className="text-slate-500">{v.notes}</p>}
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              openAddTenantModal({
                                plotId: v.plotId,
                                unitNumber: v.unitNumber,
                                unitType: v.unitType,
                                rent: v.monthlyRent,
                              })
                            }
                            className="rounded-lg bg-emerald-700 text-white px-2.5 py-1 font-semibold"
                          >
                            Assign Tenant
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const info = `Vacant House Available: ${v.plotName} - Unit ${v.unitNumber} (${v.unitType}), Rent ${formatKsh(v.monthlyRent)}/month, Water: ${v.waterType}, Power: ${v.powerType}. Contact ${agency.name} (${agency.phone}).`;
                              navigator.clipboard.writeText(info);
                              notify("ok", "Copied house info for WhatsApp house-hunters!");
                            }}
                            className="rounded-lg border border-slate-300 px-2.5 py-1 font-semibold text-slate-700"
                          >
                            Copy House Info
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TENANTS TAB */}
            {activeTab === "tenants" && (
              <div className="space-y-4">
                <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-slate-900">
                      Tenants &amp; Units ({filteredTenantsList.length})
                    </h2>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const paidItems = arrearsList
                            .filter((x) => x.status === "Paid" || x.status === "Overpaid")
                            .map((x) => {
                              const lastPay = approvedMonthPayments.find(
                                (p) => p.tenantId === x.tenant.id
                              );
                              return {
                                tenant: x.tenant,
                                text: buildFullPaymentMessage({
                                  agency,
                                  tenant: x.tenant,
                                  forMonth: monthFilter,
                                  totalPaid: x.paid,
                                  receiptCode: lastPay?.receiptCode || "ANR-RECEIPT",
                                  txnCode: lastPay?.txnCode || "MPESA",
                                }),
                              };
                            });
                          setBulkMessageModal({
                            title: `Full-Payment Confirmations (${paidItems.length} Cleared Tenants)`,
                            items: paidItems,
                          });
                        }}
                        className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800"
                      >
                        Full-Payment Messages
                      </button>
                      <button
                        type="button"
                        onClick={() => openAddTenantModal()}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 text-xs font-semibold"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Tenant
                      </button>
                    </div>
                  </div>

                  {/* Multi-Criteria Filter Strip */}
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
                    <input
                      value={tenantSearch}
                      onChange={(e) => setTenantSearch(e.target.value)}
                      placeholder="Search name, unit, phone..."
                      className="col-span-2 sm:col-span-1 rounded-lg border border-slate-300 px-2.5 py-1.5"
                    />
                    <select
                      value={unitTypeFilter}
                      onChange={(e) => setUnitTypeFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                    >
                      <option value="all">All Unit Types</option>
                      {UNIT_TYPES.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                    <select
                      value={waterFilter}
                      onChange={(e) => setWaterFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                    >
                      <option value="all">Water: All</option>
                      {WATER_TYPES.map((w) => (
                        <option key={w} value={w}>
                          Water: {w}
                        </option>
                      ))}
                    </select>
                    <select
                      value={powerFilter}
                      onChange={(e) => setPowerFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                    >
                      <option value="all">Power: All</option>
                      {POWER_TYPES.map((pw) => (
                        <option key={pw} value={pw}>
                          Power: {pw}
                        </option>
                      ))}
                    </select>
                    <select
                      value={caretakerRoomFilter}
                      onChange={(e) => setCaretakerRoomFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                    >
                      <option value="all">Caretaker Room: All</option>
                      <option value="yes">Caretaker Room: Yes</option>
                      <option value="no">Caretaker Room: No</option>
                    </select>
                    <select
                      value={rentStatusFilter}
                      onChange={(e) => setRentStatusFilter(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                    >
                      <option value="all">Status: All</option>
                      <option value="Paid">Paid</option>
                      <option value="Partial">Partial</option>
                      <option value="Unpaid">Unpaid</option>
                      <option value="Overpaid">Overpaid</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {filteredTenantsList.map(({ tenant: t, paid, totalDue, balance, status }) => {
                    const lastPay = approvedMonthPayments.find(
                      (p) => p.tenantId === t.id
                    );
                    const fullMsg = buildFullPaymentMessage({
                      agency,
                      tenant: t,
                      forMonth: monthFilter,
                      totalPaid: paid,
                      receiptCode: lastPay?.receiptCode || "ANR-RECEIPT",
                      txnCode: lastPay?.txnCode || "MPESA",
                    });
                    const reminderMsg = buildRentReminderMessage({
                      agency,
                      plot: plots.find((pl) => pl.id === t.plotId),
                      tenant: t,
                      forMonth: monthFilter,
                      balanceDue: balance,
                    });

                    return (
                      <div
                        key={t.id}
                        className="rounded-xl bg-white border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm text-slate-900">
                              {t.plotName} — {t.unitNumber}
                            </span>
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">
                              {t.unitType}
                            </span>
                            <span className="rounded-full bg-sky-50 text-sky-800 px-2 py-0.5 text-[10px] font-semibold">
                              Water: {t.waterType} • Power: {t.powerType}
                            </span>
                            {t.caretakerRoomAvailable && (
                              <span className="rounded-full bg-emerald-50 text-emerald-800 px-2 py-0.5 text-[10px] font-semibold">
                                Caretaker Room
                              </span>
                            )}
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                status === "Paid" || status === "Overpaid"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : status === "Partial"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-rose-100 text-rose-800"
                              }`}
                            >
                              {status}
                            </span>
                          </div>
                          <p className="font-semibold text-slate-800">
                            {t.fullName} • {t.phone} • Due day {t.rentDueDay}
                          </p>
                          <p className="text-slate-600 tabular-nums">
                            Rent {formatKsh(t.rentAmount)} + Water {formatKsh(t.waterBill)} +
                            Power {formatKsh(t.electricityBill)} + Penalty{" "}
                            {formatKsh(t.penaltyAmount)} = Total{" "}
                            <strong>{formatKsh(totalDue)}</strong> • Paid:{" "}
                            <strong className="text-emerald-700">{formatKsh(paid)}</strong> •
                            Bal: <strong className="text-rose-700">{formatKsh(balance)}</strong>
                          </p>
                          {t.vacateStatus !== "none" &&
                            t.vacateStatus !== "approved_vacated" && (
                              <p className="font-semibold text-amber-800">
                                Vacate Notice Logged — Due {formatReadableDate(t.vacateDate)}{" "}
                                by 2:00 PM
                                {t.landlordNoticeReceived
                                  ? " • ✓ Notice Received by Landlord"
                                  : ""}
                              </p>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <a
                            href={buildTelUrl(t.phone)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2 py-1 font-semibold text-slate-700"
                          >
                            <Phone className="h-3 w-3" />
                            Call
                          </a>
                          <a
                            href={buildWhatsAppUrl(t.phone, reminderMsg)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 font-semibold"
                          >
                            <MessageSquare className="h-3 w-3" />
                            WhatsApp
                          </a>
                          <a
                            href={buildSmsUrl(t.phone, reminderMsg)}
                            className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2 py-1 font-semibold text-slate-700"
                          >
                            SMS
                          </a>
                          {balance === 0 && totalDue > 0 ? (
                            <a
                              href={buildWhatsAppUrl(t.phone, fullMsg)}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-lg bg-emerald-100 text-emerald-900 px-2 py-1 font-bold"
                            >
                              Full-Paid Msg
                            </a>
                          ) : (
                            <a
                              href={buildWhatsAppUrl(t.phone, reminderMsg)}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-lg bg-amber-100 text-amber-900 px-2 py-1 font-bold"
                            >
                              Rent Reminder
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => setVacateTenant(t)}
                            className="rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-2 py-1 font-semibold"
                          >
                            Vacate
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditTenantModal(t)}
                            className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2 py-1 font-semibold"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTenant(t)}
                            className="rounded-lg border border-red-200 text-red-700 hover:bg-red-50 px-2 py-1 font-semibold"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* PAYMENTS TAB */}
            {activeTab === "payments" && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: "ledger", label: "Payment Ledger" },
                      {
                        id: "approvals",
                        label: `Caretaker Approvals (${pendingApprovalPayments.length})`,
                      },
                      { id: "sms_inbox", label: "SMS Inbox & Codes Register" },
                      { id: "money_collected", label: "Money Collected & Landlord Report" },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setPaymentSubTab(st.id)}
                      className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
                        paymentSubTab === st.id
                          ? "bg-slate-900 text-white"
                          : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>

                {paymentSubTab === "ledger" && (
                  <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="text-sm font-bold text-slate-900">
                        Payment Transactions Ledger ({monthPayments.length} in {monthFilter})
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setPTenantId(activeTenantsAll[0]?.id || "");
                          setPForMonth(monthFilter);
                          setPaymentModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Record Payment
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="px-4 py-2.5">Receipt</th>
                            <th className="px-4 py-2.5">Plot &amp; Tenant</th>
                            <th className="px-4 py-2.5">Txn Code</th>
                            <th className="px-4 py-2.5">Amount</th>
                            <th className="px-4 py-2.5">Status</th>
                            <th className="px-4 py-2.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {payments
                            .filter((p) => plotFilter === "all" || p.plotId === plotFilter)
                            .map((p) => (
                              <tr key={p.id}>
                                <td className="px-4 py-2.5 font-mono font-semibold">
                                  {p.receiptCode}
                                  <p className="text-[10px] text-slate-500">{p.paidAt}</p>
                                </td>
                                <td className="px-4 py-2.5">
                                  <p className="font-semibold">{p.tenantName}</p>
                                  <p className="text-slate-500">
                                    {p.plotName} — {p.houseNo}
                                  </p>
                                </td>
                                <td className="px-4 py-2.5 font-mono font-bold">{p.txnCode}</td>
                                <td className="px-4 py-2.5 tabular-nums font-bold text-emerald-700">
                                  {formatKsh(p.amount)}
                                </td>
                                <td className="px-4 py-2.5">
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                      p.status === "Approved"
                                        ? "bg-emerald-100 text-emerald-800"
                                        : p.status === "Not Approved"
                                        ? "bg-red-100 text-red-800"
                                        : "bg-amber-100 text-amber-800"
                                    }`}
                                  >
                                    {p.status}
                                  </span>
                                  {p.landlordSmsVerified && (
                                    <p className="text-[10px] text-emerald-700 font-semibold mt-0.5">
                                      ✓ Landlord SMS
                                    </p>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 text-right space-x-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setReceiptPayment(p)}
                                    className="rounded border border-slate-300 px-2 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                                  >
                                    Receipt
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeletePayment(p.id)}
                                    className="rounded border border-red-200 px-2 py-1 font-semibold text-red-700 hover:bg-red-50"
                                  >
                                    Delete
                                  </button>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {paymentSubTab === "approvals" && (
                  <div className="space-y-3">
                    {pendingApprovalPayments.length === 0 ? (
                      <div className="rounded-xl bg-white border border-slate-200 p-6 text-xs text-slate-500">
                        All Caretaker payment submissions have been reviewed!
                      </div>
                    ) : (
                      pendingApprovalPayments.map((p) => (
                        <div
                          key={p.id}
                          className="rounded-xl bg-white border border-amber-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                        >
                          <div className="space-y-1">
                            <p className="font-bold text-sm text-slate-900">
                              {p.plotName} — {p.houseNo} ({p.tenantName})
                            </p>
                            <p className="font-mono font-bold text-emerald-800">
                              Code: {p.txnCode} • {formatKsh(p.amount)} • Month: {p.forMonth}
                            </p>
                            <p className="text-slate-600">
                              Submitted by: {p.submittedByRole} • Phone: {p.phone}
                            </p>
                            {p.rawSms && (
                              <p className="bg-slate-50 border border-slate-200 rounded p-2 text-[11px]">
                                {p.rawSms}
                              </p>
                            )}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => handlePaymentApproval(p.id, "approve")}
                              className="rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 font-bold"
                            >
                              Approve Payment
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePaymentApproval(p.id, "reject")}
                              className="rounded-lg bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 font-bold"
                            >
                              Not Approved
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {paymentSubTab === "sms_inbox" && (
                  <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-4">
                    <h3 className="text-sm font-bold text-slate-900">
                      SMS Inbox, Codes Register &amp; Bulk Auto-Matcher
                    </h3>
                    <p className="text-xs text-slate-600">
                      Rent Paybill: <strong>{agency.paybillBusinessNo}</strong> • Account:{" "}
                      <strong>{agency.paybillAccountNo}</strong> ({agency.paybillAccountName}).
                      Paste forwarded M-Pesa / HFCB messages below to match against logged
                      codes or extract grouped sender details.
                    </p>
                    <textarea
                      rows={4}
                      value={inboxRawSms}
                      onChange={(e) => setInboxRawSms(e.target.value)}
                      placeholder="Paste one or multiple forwarded M-Pesa confirmation SMS messages..."
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleAutoMatchSmsFromAdmin}
                        className="rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-xs font-bold"
                      >
                        Auto-Match &amp; Confirm Logged Payments
                      </button>
                      <button
                        type="button"
                        onClick={handleAnalyzeInboxSms}
                        className="rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2 text-xs font-bold text-slate-800"
                      >
                        Group Codes by Plot &amp; Tenant
                      </button>
                    </div>
                    {bulkVerifySummary && (
                      <p className="text-xs font-bold text-emerald-800">{bulkVerifySummary}</p>
                    )}
                    {inboxMatches.length > 0 && (
                      <div className="space-y-2 pt-2">
                        {inboxMatches.map((m) => (
                          <div
                            key={m.txnCode}
                            className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div>
                              <p className="font-mono font-bold text-slate-900">
                                {m.txnCode} • {formatKsh(m.amount)}
                              </p>
                              <p className="text-slate-600">
                                {m.matchedTenant
                                  ? `${m.matchedTenant.plotName} — ${m.matchedTenant.unitNumber} (${m.matchedTenant.fullName})`
                                  : `Sender: ${m.senderName || "Unknown"} • ${m.phone || "No phone"}`}
                              </p>
                            </div>
                            {m.existingPayment ? (
                              <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 font-bold">
                                Logged ({m.existingPayment.receiptCode})
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setPTxnCode(m.txnCode);
                                  setPAmount(String(m.amount));
                                  setPTenantId(m.matchedTenant?.id || "");
                                  setPaymentModalOpen(true);
                                }}
                                className="rounded-lg bg-slate-900 text-white px-2.5 py-1 font-semibold"
                              >
                                Record Payment
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {paymentSubTab === "money_collected" && (
                  <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-4">
                    {(() => {
                      const activePlotObj = plots.find((p) => p.id === plotFilter);
                      const pct = activePlotObj?.commissionPct ?? agency.commissionPct ?? 10;
                      const fee = Math.round((collectedThisMonth * pct) / 100);
                      const net = collectedThisMonth - fee;
                      const payoutText = activePlotObj
                        ? `${activePlotObj.payoutBank} Paybill ${activePlotObj.payoutPaybill} Acc ${activePlotObj.payoutAccount} — ${activePlotObj.payoutAccountName}`
                        : `${agency.payoutBank} Paybill ${agency.payoutPaybill} Acc ${agency.payoutAccount} — ${agency.payoutAccountName} (Agency Commission Payout Account)`;

                      return (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <h3 className="text-base font-bold text-slate-900">
                                Money Collected Report —{" "}
                                {activePlotObj ? activePlotObj.name : "All Plots"} ({monthFilter})
                              </h3>
                              <p className="text-xs text-slate-600">{payoutText}</p>
                            </div>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={async () => {
                                  const bytes = await generateLandlordStatementPdfBytes({
                                    agency,
                                    plotName: activePlotObj?.name || "All Plots",
                                    forMonth: monthFilter,
                                    payments: monthPayments,
                                    commissionPct: pct,
                                    payoutDetails: payoutText,
                                  });
                                  const blob = new Blob([new Uint8Array(bytes)], {
                                    type: "application/pdf",
                                  });
                                  const url = URL.createObjectURL(blob);
                                  const a = document.createElement("a");
                                  a.href = url;
                                  a.download = `Money-Collected-${monthFilter}.pdf`;
                                  a.click();
                                  URL.revokeObjectURL(url);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 text-white px-3 py-1.5 text-xs font-semibold"
                              >
                                <Download className="h-3.5 w-3.5" />
                                Download Landlord Report (PDF)
                              </button>
                              <button
                                type="button"
                                onClick={() => window.print()}
                                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
                              >
                                Print Hard Copy
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                              <span className="text-slate-500">Approved Collections</span>
                              <p className="text-lg font-bold tabular-nums text-emerald-700">
                                {formatKsh(collectedThisMonth)}
                              </p>
                            </div>
                            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                              <span className="text-slate-500">Agent Fee ({pct}%)</span>
                              <p className="text-lg font-bold tabular-nums text-slate-900">
                                {formatKsh(fee)}
                              </p>
                            </div>
                            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3">
                              <span className="text-emerald-800 font-semibold">
                                Net Due to Landlord
                              </span>
                              <p className="text-lg font-extrabold tabular-nums text-emerald-900">
                                {formatKsh(net)}
                              </p>
                            </div>
                          </div>

                          <AgencyStamp
                            agency={agency}
                            refCode={`COL-${monthFilter}`}
                            approved={approvedMonthPayments.length > 0}
                            pendingLabel="AWAITING APPROVED PAYMENTS"
                          />
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}

            {/* AGREEMENTS TAB */}
            {activeTab === "agreements" && (
              <div className="space-y-4">
                <form
                  onSubmit={handleCreateAgreement}
                  className="rounded-xl bg-white border border-slate-200 p-4 flex flex-wrap items-end gap-3 text-xs"
                >
                  <div className="flex-1 min-w-52">
                    <label className="block font-bold text-slate-700 mb-1">
                      Generate Residential Tenancy Agreement for Tenant
                    </label>
                    <select
                      value={agTenantId}
                      onChange={(e) => setAgTenantId(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
                    >
                      <option value="">Select Tenant / Unit...</option>
                      {activeTenantsAll.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.plotName} — {t.unitNumber} ({t.fullName})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Signing Mode
                    </label>
                    <select
                      value={agSigningMode}
                      onChange={(e) =>
                        setAgSigningMode(e.target.value as "online" | "offline")
                      }
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2"
                    >
                      <option value="online">Online Sign-Only Link / Device</option>
                      <option value="offline">Offline Print &amp; Pen Scan</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-4 py-2"
                  >
                    + Create Tenancy Agreement
                  </button>
                </form>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {agreements.map((ag) => {
                    const link =
                      typeof window !== "undefined"
                        ? `${window.location.origin}/?agreement=${encodeURIComponent(ag.refCode)}`
                        : `?agreement=${ag.refCode}`;
                    return (
                      <div
                        key={ag.id}
                        className="rounded-xl bg-white border border-slate-200 p-4 space-y-3 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-mono font-bold text-emerald-800">
                              {ag.refCode}
                            </span>
                            <h4 className="text-sm font-bold text-slate-900">
                              {ag.plotName} — House {ag.unitNumber} ({ag.tenantName})
                            </h4>
                            <p className="text-slate-600">
                              Landlord: <strong>{ag.landlordName}</strong> • Agent:{" "}
                              <strong>{ag.agentName}</strong>
                            </p>
                          </div>
                          <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[10px] font-bold">
                            {ag.status}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => setOpenAgreementId(ag.id)}
                            className="rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 font-semibold"
                          >
                            Open / Stamp / A4 PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(link);
                              notify("ok", `Copied Tenant Sign-Only Link for ${ag.refCode}`);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 font-semibold"
                          >
                            <Copy className="h-3 w-3" />
                            Copy Link
                          </button>
                          <button
                            type="button"
                            onClick={() => setPhoneSignAgreement(ag)}
                            className="rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 px-2.5 py-1.5 font-semibold"
                          >
                            Sign on This Phone
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* HOUSE PHOTOS TAB */}
            {activeTab === "photos" && (
              <div className="space-y-4">
                <div className="rounded-xl bg-white border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Tamper-Proof House Condition Photos ({agreementPhotos.length})
                    </h2>
                    <p className="text-xs text-slate-600">
                      Every uploaded Move-In / Move-Out photo carries a non-removable
                      date/time stamp, SHA-256 fingerprint, and locks permanently against edits
                      or deletion once approved by the tenant.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewRole("caretaker")}
                    className="rounded-lg bg-slate-900 text-white px-3 py-1.5 text-xs font-semibold"
                  >
                    Open Caretaker Photo Upload View
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {agreementPhotos.map((ph) => (
                    <div
                      key={ph.id}
                      className="rounded-xl bg-white border border-slate-200 overflow-hidden text-xs"
                    >
                      <div className="relative">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={ph.imageData}
                          alt={ph.unitLabel}
                          className="w-full h-44 object-cover"
                        />
                        <div className="absolute bottom-0 inset-x-0 bg-slate-950/80 text-white px-3 py-1.5 text-[10px] font-mono">
                          {ph.unitLabel} • {ph.stage.toUpperCase()} •{" "}
                          {new Date(ph.uploadedAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="p-3 space-y-1.5">
                        <p className="font-mono text-[10px] text-slate-500 truncate">
                          SHA-256: {ph.sha256Hash}
                        </p>
                        {ph.lockedByTenant ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-bold">
                            <CheckCircle2 className="h-3 w-3" />
                            Approved by Tenant &amp; Locked
                          </span>
                        ) : (
                          <span className="inline-block rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                            Unlocked
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* VACATE NOTICES TAB */}
            {activeTab === "vacates" && (
              <div className="space-y-4">
                <div className="rounded-xl bg-white border border-slate-200 p-4">
                  <h2 className="text-base font-bold text-slate-900">
                    Active Vacate Notices ({activeVacateNotices.length})
                  </h2>
                  <p className="text-xs text-slate-600">
                    Mandatory cutoff is 2:00 PM on the expected vacate date; security deposit
                    refund processed within 30 days after vacating and move-out inspection.
                  </p>
                </div>

                {activeVacateNotices.length === 0 ? (
                  <div className="rounded-xl bg-white border border-slate-200 p-6 text-xs text-slate-500">
                    No active vacate notices right now. Click <strong>Vacate</strong> on any
                    tenant in the Tenants tab to log a vacate notice.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {activeVacateNotices.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-xl bg-white border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
                      >
                        <div className="space-y-1">
                          <p className="font-bold text-sm text-slate-900">
                            {t.plotName} — {t.unitNumber} ({t.fullName})
                          </p>
                          <p className="font-semibold text-amber-800">
                            Vacate Notice Logged — Due {formatReadableDate(t.vacateDate)} by
                            2:00 PM
                          </p>
                          <p className="text-slate-600">
                            Logged by: {t.vacateLoggedBy} via {t.vacateChannel}
                          </p>
                          {t.landlordNoticeReceived && (
                            <span className="inline-block rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 font-bold">
                              ✓ Notice Received by Landlord ({t.landlordNoticeReceivedBy})
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setVacateTenant(t)}
                            className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold"
                          >
                            WhatsApp Ack / PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCompleteVacateClearance(t)}
                            className="rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 font-bold"
                          >
                            Complete Final Vacate Clearance
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* BRANDING & STAMP TAB */}
            {activeTab === "branding" && (
              <form
                onSubmit={handleSaveBranding}
                className="rounded-xl bg-white border border-slate-200 p-5 space-y-5 text-xs"
              >
                <div className="border-b border-slate-200 pb-3">
                  <h2 className="text-base font-bold text-slate-900">
                    Per-Agency Custom Branding, Logo &amp; Universal Official Stamp
                  </h2>
                  <p className="text-slate-600">
                    Your agency name, logo, and digital stamp render automatically across all
                    tenancy agreements, receipts, vacate notices, statements, and A4 PDFs.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                    <p className="font-bold text-slate-800">Upload Agency Logo</p>
                    {brLogoData && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={brLogoData}
                        alt="Logo preview"
                        className="h-16 w-16 rounded-xl object-contain border border-slate-200 p-1"
                      />
                    )}
                    <label className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 text-white px-3 py-1.5 font-semibold cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      Upload Logo Image
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleImageUpload(e, setBrLogoData)}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                    <p className="font-bold text-slate-800">Upload Official Stamp</p>
                    {brStampData && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={brStampData}
                        alt="Stamp preview"
                        className="h-16 w-16 rounded-full object-contain border border-emerald-300 p-1"
                      />
                    )}
                    <label className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 text-white px-3 py-1.5 font-semibold cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      Upload Stamp Image
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleImageUpload(e, setBrStampData)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Agency Name</label>
                    <input
                      value={brName}
                      onChange={(e) => setBrName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Tagline</label>
                    <input
                      value={brTagline}
                      onChange={(e) => setBrTagline(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Location</label>
                    <input
                      value={brLocation}
                      onChange={(e) => setBrLocation(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Manager / Agent Name</label>
                    <input
                      value={brManager}
                      onChange={(e) => setBrManager(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Manager Phone</label>
                    <input
                      value={brPhone}
                      onChange={(e) => setBrPhone(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Agent Commission (%)</label>
                    <input
                      type="number"
                      value={brCommPct}
                      onChange={(e) => setBrCommPct(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Rent Paybill Business No</label>
                    <input
                      value={brPaybillBiz}
                      onChange={(e) => setBrPaybillBiz(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Paybill Account No</label>
                    <input
                      value={brPaybillAcc}
                      onChange={(e) => setBrPaybillAcc(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Paybill Account Name</label>
                    <input
                      value={brPaybillName}
                      onChange={(e) => setBrPaybillName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">
                      Commission Payout Bank / Paybill
                    </label>
                    <input
                      value={`${brPayoutBank} | ${brPayoutPaybill}`}
                      onChange={(e) => {
                        const [b, p] = e.target.value.split("|").map((s) => s.trim());
                        setBrPayoutBank(b || "");
                        setBrPayoutPaybill(p || "");
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">
                      Agency Commission Payout Account No
                    </label>
                    <input
                      value={brPayoutAcc}
                      onChange={(e) => setBrPayoutAcc(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Payout Account Holder</label>
                    <input
                      value={brPayoutName}
                      onChange={(e) => setBrPayoutName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <AgencyStamp
                    agency={{
                      name: brName || agency.name,
                      tagline: brTagline || agency.tagline,
                      location: brLocation || agency.location,
                      stampData: brStampData || agency.stampData,
                    }}
                    refCode="PREVIEW-2026"
                    approved
                  />
                </div>

                <button
                  type="submit"
                  className="rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-5 py-2.5 font-bold"
                >
                  Save Branding &amp; Official Stamp
                </button>
              </form>
            )}

            {/* SUBSCRIPTION TAB */}
            {activeTab === "subscription" && (
              <div className="space-y-4">
                <SubscriptionLockPanel
                  agency={agency}
                  onRenewed={loadWorkspace}
                  forceExpanded
                />
                <div className="rounded-xl bg-white border border-slate-200 p-4 text-xs text-slate-600">
                  <p className="font-bold text-slate-900">
                    Till {TILL_NUMBER} ({TILL_NAME}) Instant Verification
                  </p>
                  <p className="mt-1">
                    Active Units Used: <strong>{activeTenantsAll.length}</strong> /{" "}
                    <strong>
                      {(agency.billing?.maxUnits ?? 30) > 10000
                        ? "Unlimited"
                        : agency.billing?.maxUnits}
                    </strong>
                  </p>
                </div>
              </div>
            )}

            {/* SETTINGS & BACKUP TAB */}
            {activeTab === "settings" && (
              <div className="space-y-5 text-xs">
                <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
                  <h2 className="text-sm font-bold text-slate-900">
                    Shareable Role Links &amp; 4-Digit PINs
                  </h2>
                  <p className="text-slate-600">
                    Admin view is always password-free. Share isolated role links below with
                    your Caretakers and Landlord:
                  </p>
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 p-3">
                      <div>
                        <p className="font-bold">Landlord Portal Link (PIN: {agency.landlordPin})</p>
                        <code className="text-[11px] text-slate-600">
                          {typeof window !== "undefined" ? window.location.origin : ""}/?role=landlord
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const url = `${window.location.origin}/?role=landlord`;
                          navigator.clipboard.writeText(url);
                          notify("ok", "Copied Landlord shareable link!");
                        }}
                        className="rounded-lg bg-slate-900 text-white px-3 py-1.5 font-semibold"
                      >
                        Copy Shareable Link
                      </button>
                    </div>

                    {plots.map((p) => (
                      <div
                        key={p.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 p-3"
                      >
                        <div>
                          <p className="font-bold">
                            Caretaker: {p.name} (PIN: {p.caretakerPin})
                          </p>
                          <code className="text-[11px] text-slate-600">
                            {typeof window !== "undefined" ? window.location.origin : ""}
                            /?role=caretaker&amp;plot={p.slug}
                          </code>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const url = `${window.location.origin}/?role=caretaker&plot=${p.slug}`;
                            navigator.clipboard.writeText(url);
                            notify("ok", `Copied Caretaker link for ${p.name}!`);
                          }}
                          className="rounded-lg bg-emerald-700 text-white px-3 py-1.5 font-semibold"
                        >
                          Copy Shareable Link
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Android SMS Forwarder Webhook & WhatsApp Gateway */}
                <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">
                    Android SMS Forwarder Webhook &amp; WhatsApp Gateway
                  </h3>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1 font-mono text-[11px]">
                    <p>
                      Endpoint:{" "}
                      {typeof window !== "undefined" ? window.location.origin : ""}
                      /api/payments/sms-verify
                    </p>
                    <p>Header x-agency-key: {agency.smsWebhookKey}</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      value={brWaUrl}
                      onChange={(e) => setBrWaUrl(e.target.value)}
                      placeholder="Self-Hosted WhatsApp Gateway URL (optional)"
                      className="rounded-lg border border-slate-300 px-3 py-2"
                    />
                    <input
                      value={brWaKey}
                      onChange={(e) => setBrWaKey(e.target.value)}
                      placeholder="WhatsApp Gateway x-api-key"
                      className="rounded-lg border border-slate-300 px-3 py-2"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveBranding}
                    className="rounded-lg bg-slate-900 text-white px-4 py-2 font-semibold"
                  >
                    Save Gateway &amp; PIN Settings
                  </button>
                </div>

                {/* JSON Backup & CSV Exports */}
                <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">
                    Offline Backup, Restore &amp; CSV Spreadsheets
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleExportBackupJson}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 text-white px-3.5 py-2 font-semibold"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download JSON Backup
                    </button>
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-semibold cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      Restore from JSON
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={handleRestoreBackupJson}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => exportCsv("tenants")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-semibold"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      Export Tenants CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => exportCsv("payments")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-semibold"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      Export Payments CSV
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (
                          !window.confirm(
                            "Clear ALL plots, tenants, and payments in this workspace?"
                          )
                        ) {
                          return;
                        }
                        await safeFetchJson("/api/backup", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({ action: "reset" }),
                        });
                        await loadWorkspace();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 text-red-700 px-3.5 py-2 font-semibold"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Reset Workspace Data
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* ADD / EDIT TENANT MODAL (with isSubmitting duplicate prevention lock) */}
      {tenantModalOpen && (
        <div className="fixed inset-0 z-[9999] bg-slate-900/70 backdrop-blur-xs overflow-y-auto p-3 sm:p-6">
          <form
            id="tenantForm"
            onSubmit={handleSaveTenant}
            className="mx-auto max-w-2xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-4"
          >
            <div className="sticky top-0 z-20 bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                {editingTenant ? `Edit Tenant — ${editingTenant.fullName}` : "Add New Tenant"}
              </h3>
              <button
                type="button"
                onClick={() => setTenantModalOpen(false)}
                className="rounded-lg bg-slate-100 p-1.5 text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Plot / Building *</label>
                  <select
                    required
                    value={tPlotId}
                    onChange={(e) => setTPlotId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                  >
                    {plots.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">House / Unit No. *</label>
                  <input
                    required
                    value={tUnitNumber}
                    onChange={(e) => setTUnitNumber(e.target.value)}
                    placeholder="e.g. K13"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">Unit Type (Required) *</label>
                <div className="flex flex-wrap gap-3">
                  {UNIT_TYPES.map((u) => (
                    <label
                      key={u}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 cursor-pointer"
                    >
                      <input
                        type="radio"
                        name="tUnitType"
                        checked={tUnitType === u}
                        onChange={() => setTUnitType(u)}
                      />
                      {u}
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Tenant Full Name *</label>
                  <input
                    required
                    value={tFullName}
                    onChange={(e) => setTFullName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">National ID</label>
                  <input
                    value={tNationalId}
                    onChange={(e) => setTNationalId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Phone Number *</label>
                  <input
                    required
                    value={tPhone}
                    onChange={(e) => setTPhone(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Monthly Rent (KSh) *</label>
                  <input
                    required
                    type="number"
                    value={tRent}
                    onChange={(e) => setTRent(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Security Deposit (KSh)</label>
                  <input
                    type="number"
                    value={tDeposit}
                    onChange={(e) => setTDeposit(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Rent Due Day (1-28)</label>
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={tDueDay}
                    onChange={(e) => setTDueDay(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Water Type</label>
                  <select
                    value={tWaterType}
                    onChange={(e) => setTWaterType(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                  >
                    {WATER_TYPES.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Water Bill (KSh)</label>
                  <input
                    type="number"
                    value={tWaterBill}
                    onChange={(e) => setTWaterBill(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Water Meter No.</label>
                  <input
                    value={tWaterMeter}
                    onChange={(e) => setTWaterMeter(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Power Type</label>
                  <select
                    value={tPowerType}
                    onChange={(e) => setTPowerType(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                  >
                    {POWER_TYPES.map((pw) => (
                      <option key={pw} value={pw}>
                        {pw}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Electricity Bill (KSh)</label>
                  <input
                    type="number"
                    value={tElecBill}
                    onChange={(e) => setTElecBill(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Penalty (KSh)</label>
                  <input
                    type="number"
                    value={tPenalty}
                    onChange={(e) => setTPenalty(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                <label className="inline-flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={tCaretakerRoom}
                    onChange={(e) => setTCaretakerRoom(e.target.checked)}
                  />
                  Caretaker Room Available
                </label>

                <button
                  type="submit"
                  disabled={isSubmittingTenant}
                  className="rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white px-5 py-2.5 font-bold"
                >
                  {isSubmittingTenant
                    ? "Saving Tenant..."
                    : editingTenant
                    ? "Save Tenant Updates"
                    : "Save New Tenant"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* RECORD PAYMENT MODAL */}
      {paymentModalOpen && (
        <div className="fixed inset-0 z-[9999] bg-slate-900/70 backdrop-blur-xs overflow-y-auto p-3 sm:p-6">
          <form
            id="paymentForm"
            onSubmit={handleSavePayment}
            className="mx-auto max-w-xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-4"
          >
            <div className="sticky top-0 z-20 bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Record Rent Payment (Duplicate M-Pesa Guard)
              </h3>
              <button
                type="button"
                onClick={() => setPaymentModalOpen(false)}
                className="rounded-lg bg-slate-100 p-1.5 text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs">
              <div className="flex gap-2">
                <textarea
                  id="smsInput"
                  rows={2}
                  value={pSmsInput}
                  onChange={(e) => setPSmsInput(e.target.value)}
                  placeholder="Paste M-Pesa SMS to auto-fill code, amount & tenant..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2"
                />
                <button
                  id="parseSmsBtn"
                  type="button"
                  onClick={handleParseQuickSms}
                  className="rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-2 font-semibold"
                >
                  Parse SMS
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold mb-1">Tenant &amp; Unit *</label>
                  <select
                    required
                    value={pTenantId}
                    onChange={(e) => setPTenantId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                  >
                    <option value="">Select Tenant / Unit...</option>
                    {activeTenantsAll.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.plotName} — {t.unitNumber} ({t.fullName})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Amount Paid (KSh) *</label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={pAmount}
                    onChange={(e) => setPAmount(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">M-Pesa / Transaction Code *</label>
                  <input
                    required
                    value={pTxnCode}
                    onChange={(e) => setPTxnCode(e.target.value.toUpperCase())}
                    placeholder="e.g. UBJ4K9M2P1"
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2 font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">For Month *</label>
                  <input
                    required
                    type="month"
                    value={pForMonth}
                    onChange={(e) => setPForMonth(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Payment Channel</label>
                  <select
                    value={pChannel}
                    onChange={(e) => setPChannel(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                  >
                    <option value="M-Pesa Paybill">M-Pesa Paybill</option>
                    <option value="M-Pesa Till">M-Pesa Till</option>
                    <option value="M-Pesa Send Money">M-Pesa Send Money</option>
                    <option value="Bank">Bank</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Payment Date</label>
                  <input
                    type="date"
                    value={pPaidAt}
                    onChange={(e) => setPPaidAt(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Notes</label>
                  <input
                    value={pNotes}
                    onChange={(e) => setPNotes(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmittingPayment}
                className="w-full rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white py-2.5 font-bold"
              >
                {isSubmittingPayment ? "Saving Payment..." : "Save & Generate Official Receipt"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* BULK MESSAGE GENERATOR MODAL */}
      {bulkMessageModal && (
        <div className="fixed inset-0 z-[9999] bg-slate-900/70 backdrop-blur-xs overflow-y-auto p-3 sm:p-6">
          <div className="mx-auto max-w-2xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden my-4">
            <div className="sticky top-0 z-20 bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {bulkMessageModal.title}
              </h3>
              <button
                type="button"
                onClick={() => setBulkMessageModal(null)}
                className="rounded-lg bg-slate-100 p-1.5 text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {bulkMessageModal.items.length === 0 ? (
                <p className="text-slate-500">No matching tenants for this message group.</p>
              ) : (
                bulkMessageModal.items.map(({ tenant: t, text }) => (
                  <div
                    key={t.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2"
                  >
                    <p className="font-bold text-slate-900">
                      {t.fullName} — {t.plotName} ({t.unitNumber})
                    </p>
                    <p className="whitespace-pre-wrap text-slate-700 bg-white rounded border border-slate-200 p-2">
                      {text}
                    </p>
                    <div className="flex gap-2">
                      <a
                        href={buildWhatsAppUrl(t.phone, text)}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg bg-emerald-700 text-white px-3 py-1 font-semibold"
                      >
                        Send via WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={() => navigator.clipboard.writeText(text)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold"
                      >
                        Copy
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* RECEIPT MODAL */}
      {receiptPayment && (
        <ReceiptModal
          agency={agency}
          payment={receiptPayment}
          tenant={tenants.find((t) => t.id === receiptPayment.tenantId)}
          onClose={() => setReceiptPayment(null)}
        />
      )}

      {/* VACATE MODAL */}
      {vacateTenant && (
        <VacateModal
          agency={agency}
          tenant={vacateTenant}
          role={viewRole === "caretaker" ? "caretaker" : "admin"}
          onClose={() => setVacateTenant(null)}
          onSaved={loadWorkspace}
        />
      )}

      {/* AGREEMENT MODAL */}
      {openAgreement && (
        <AgreementModal
          agency={agency}
          agreement={openAgreement}
          photos={agreementPhotos}
          role={viewRole}
          onClose={() => setOpenAgreementId(null)}
          onUpdated={loadWorkspace}
          onOpenPhoneSignMode={(ag) => {
            setOpenAgreementId(null);
            setPhoneSignAgreement(ag);
          }}
        />
      )}

      {/* IN-PERSON SIGNING MODE ON THIS PHONE */}
      {phoneSignAgreement && (
        <SigningScreen
          agreement={phoneSignAgreement}
          photos={agreementPhotos.filter((p) => p.agreementId === phoneSignAgreement.id)}
          agencyBranding={{
            name: agency.name,
            tagline: agency.tagline,
            location: agency.location,
            phone: agency.phone,
            logoData: agency.logoData,
          }}
          isStandaloneLink={false}
          onClose={() => setPhoneSignAgreement(null)}
          onSigned={loadWorkspace}
        />
      )}
    </div>
  );
}
