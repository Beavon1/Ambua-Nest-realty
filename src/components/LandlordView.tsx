"use client";

import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Download,
  FileText,
  MessageSquare,
  Phone,
  Printer,
  ShieldCheck,
} from "lucide-react";
import type {
  AgencyRecord,
  AgreementPhotoRecord,
  AgreementRecord,
  PaymentRecord,
  PlotRecord,
  TenantRecord,
  VacantUnitRecord,
} from "@/lib/types";
import { AgencyStamp } from "./AgencyStamp";
import { buildTelUrl, formatKsh, formatReadableDate } from "@/lib/messages";
import { generateLandlordStatementPdfBytes } from "@/lib/pdf-generator";
import { safeFetchJson } from "@/lib/safe-fetch";

interface LandlordViewProps {
  agency: AgencyRecord;
  plots: PlotRecord[];
  tenants: TenantRecord[];
  vacantUnits: VacantUnitRecord[];
  payments: PaymentRecord[];
  agreements: AgreementRecord[];
  agreementPhotos: AgreementPhotoRecord[];
  forMonth: string;
  onMonthChange: (m: string) => void;
  onRefresh: () => Promise<void>;
  onOpenAgreement: (ag: AgreementRecord) => void;
  onOpenReceipt: (p: PaymentRecord) => void;
}

export function LandlordView({
  agency,
  plots,
  tenants,
  vacantUnits,
  payments,
  agreements,
  forMonth,
  onMonthChange,
  onRefresh,
  onOpenAgreement,
  onOpenReceipt,
}: LandlordViewProps) {
  const [selectedPlotId, setSelectedPlotId] = useState<string>("all");
  const [subTab, setSubTab] = useState<
    "overview" | "approved" | "money" | "vacates" | "sms"
  >("overview");
  const [busyId, setBusyId] = useState<string>("");
  const [noticeMsg, setNoticeMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  // Bulk SMS Auto-Match state
  const [rawSms, setRawSms] = useState("");
  const [smsResult, setSmsResult] = useState<{
    summary: string;
    matched: Array<{ txnCode: string; tenantName: string; amount: number }>;
    mismatches: Array<{
      txnCode: string;
      smsAmount: number;
      loggedAmount: number;
      tenantName: string;
    }>;
    unmatched: Array<{ txnCode: string; amount: number; phone: string }>;
  } | null>(null);

  const selectedPlot = useMemo(
    () => plots.find((p) => p.id === selectedPlotId) || null,
    [plots, selectedPlotId]
  );

  const scopedTenants = useMemo(
    () =>
      tenants.filter(
        (t) =>
          t.status === "active" &&
          (selectedPlotId === "all" || t.plotId === selectedPlotId)
      ),
    [tenants, selectedPlotId]
  );

  const scopedVacant = useMemo(
    () =>
      vacantUnits.filter(
        (v) => selectedPlotId === "all" || v.plotId === selectedPlotId
      ),
    [vacantUnits, selectedPlotId]
  );

  const scopedPayments = useMemo(
    () =>
      payments.filter(
        (p) =>
          p.forMonth === forMonth &&
          (selectedPlotId === "all" || p.plotId === selectedPlotId)
      ),
    [payments, forMonth, selectedPlotId]
  );

  const scopedAgreements = useMemo(
    () =>
      agreements.filter(
        (a) => selectedPlotId === "all" || a.plotId === selectedPlotId
      ),
    [agreements, selectedPlotId]
  );

  const approvedPayments = scopedPayments.filter((p) => p.status === "Approved");
  const pendingPayments = scopedPayments.filter((p) => p.status === "Pending");
  const totalCollectedApproved = approvedPayments.reduce((s, p) => s + p.amount, 0);
  const totalPendingAmount = pendingPayments.reduce((s, p) => s + p.amount, 0);
  const expectedRent = scopedTenants.reduce((s, t) => s + t.rentAmount, 0);
  const outstandingBalance = scopedTenants.reduce((sum, t) => {
    const paidForTenant = approvedPayments
      .filter((p) => p.tenantId === t.id)
      .reduce((a, b) => a + b.amount, 0);
    const totalDue =
      t.rentAmount + t.waterBill + t.electricityBill + t.penaltyAmount;
    return sum + Math.max(0, totalDue - paidForTenant);
  }, 0);

  const commissionPct = selectedPlot?.commissionPct ?? agency.commissionPct ?? 10;
  const agentCommissionAmt = Math.round(
    (totalCollectedApproved * commissionPct) / 100
  );
  const netToLandlord = totalCollectedApproved - agentCommissionAmt;
  const payoutDetails = selectedPlot
    ? `${selectedPlot.payoutBank} • Paybill ${selectedPlot.payoutPaybill} • Acc ${selectedPlot.payoutAccount} (${selectedPlot.payoutAccountName})`
    : `${agency.payoutBank} • Paybill ${agency.payoutPaybill} • Acc ${agency.payoutAccount} (${agency.payoutAccountName})`;

  const pendingAgreements = scopedAgreements.filter((a) => !a.landlordApproved);
  const activeVacates = scopedTenants.filter(
    (t) => t.vacateStatus !== "none" && t.vacateStatus !== "approved_vacated"
  );

  async function handleApproveAgreement(agId: string) {
    setBusyId(agId);
    setNoticeMsg("");
    setErrMsg("");
    const res = await safeFetchJson("/api/agreements", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: agId, action: "landlord-approve" }),
    });
    setBusyId("");
    if (!res.ok) {
      setErrMsg(res.error || "Could not approve agreement.");
      return;
    }
    setNoticeMsg("Agreement approved & marked Fully Approved & Executed.");
    await onRefresh();
  }

  async function handleNoticeReceived(t: TenantRecord) {
    setBusyId(t.id);
    setNoticeMsg("");
    setErrMsg("");
    const res = await safeFetchJson("/api/tenants", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: t.id,
        action: "landlord-notice-received",
        role: "landlord",
      }),
    });
    setBusyId("");
    if (!res.ok) {
      setErrMsg(res.error || "Could not acknowledge vacate notice.");
      return;
    }
    setNoticeMsg(
      `✓ Notice Received confirmed for ${t.plotName} — ${t.unitNumber} (${t.fullName}). Admin & Caretaker alerted.`
    );
    await onRefresh();
  }

  async function handleBulkSmsMatch(e: React.FormEvent) {
    e.preventDefault();
    if (!rawSms.trim()) return;
    setBusyId("sms");
    setErrMsg("");
    setNoticeMsg("");
    const res = await safeFetchJson<{
      summary: string;
      matched: Array<{ txnCode: string; tenantName: string; amount: number }>;
      mismatches: Array<{
        txnCode: string;
        smsAmount: number;
        loggedAmount: number;
        tenantName: string;
      }>;
      unmatched: Array<{ txnCode: string; amount: number; phone: string }>;
    }>("/api/payments", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "landlord-sms-match", rawSms }),
    });
    setBusyId("");
    if (!res.ok || !res.data) {
      setErrMsg(res.error || "Bulk SMS matching failed.");
      return;
    }
    setSmsResult(res.data);
    setNoticeMsg(res.data.summary);
    await onRefresh();
  }

  async function handleDownloadStatementPdf() {
    const bytes = await generateLandlordStatementPdfBytes({
      agency,
      plotName: selectedPlot ? selectedPlot.name : "All Plots",
      forMonth,
      payments: scopedPayments,
      commissionPct,
      payoutDetails,
    });
    const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Landlord-Statement-${selectedPlot?.slug || "all"}-${forMonth}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportStatementCsv() {
    const header = [
      "Plot",
      "House No",
      "Tenant",
      "Amount (KSh)",
      "Txn Code",
      "Receipt",
      "Status",
      "Paid Date",
    ];
    const rows = scopedPayments.map((p) => [
      p.plotName,
      p.houseNo,
      p.tenantName,
      p.amount,
      p.txnCode,
      p.receiptCode,
      p.status,
      p.paidAt,
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `landlord-collections-${forMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const landlordDisplay =
    selectedPlot?.landlordName ||
    (agency.isPrimary ? "Benedict Nyatangi" : agency.managerName);

  return (
    <div className="space-y-5">
      {/* Landlord Header & Plot Filter */}
      <div className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[11px] font-bold">
            <ShieldCheck className="h-3.5 w-3.5" />
            LANDLORD PORTAL (READ-ONLY + APPROVALS)
          </span>
          <h2 className="mt-1.5 text-lg font-bold text-slate-900">
            Welcome, {landlordDisplay}
          </h2>
          <p className="text-xs text-slate-600">
            Managed by {agency.name} ({agency.managerName} • {agency.phone})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={selectedPlotId}
            onChange={(e) => setSelectedPlotId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-medium"
          >
            <option value="all">All Owned Plots ({plots.length})</option>
            {plots.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <input
            type="month"
            value={forMonth}
            onChange={(e) => onMonthChange(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-medium"
          />
        </div>
      </div>

      {/* Landlord Sub-Tabs */}
      <div className="flex flex-wrap gap-2 print:hidden">
        {(
          [
            { id: "overview", label: "Units & Rent Status" },
            {
              id: "approved",
              label: `Approved (${pendingAgreements.length} Pending)`,
            },
            { id: "money", label: "Money Collected & Remittance" },
            { id: "vacates", label: `Vacate Notices (${activeVacates.length})` },
            { id: "sms", label: "Verify Payments from Phone SMS" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              subTab === tab.id
                ? "bg-slate-900 text-white shadow-xs"
                : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {noticeMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-medium text-emerald-900">
          {noticeMsg}
        </div>
      )}
      {errMsg && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-medium text-red-900">
          {errMsg}
        </div>
      )}

      {/* KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-white border border-slate-200 p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">
            Occupancy
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
            {scopedTenants.length} Occupied
          </p>
          <p className="text-xs text-slate-500">{scopedVacant.length} Vacant Units</p>
        </div>
        <div className="rounded-xl bg-white border border-slate-200 p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">
            Expected Monthly Rent
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
            {formatKsh(expectedRent)}
          </p>
          <p className="text-xs text-slate-500">Month: {forMonth}</p>
        </div>
        <div className="rounded-xl bg-white border border-slate-200 p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">
            Approved Collected
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums text-emerald-700">
            {formatKsh(totalCollectedApproved)}
          </p>
          <p className="text-xs text-amber-700">
            Pending: {formatKsh(totalPendingAmount)}
          </p>
        </div>
        <div className="rounded-xl bg-white border border-slate-200 p-4">
          <p className="text-[11px] font-semibold uppercase text-slate-500">
            Outstanding Balance
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums text-rose-700">
            {formatKsh(outstandingBalance)}
          </p>
          <p className="text-xs text-slate-500">
            Rate:{" "}
            {expectedRent > 0
              ? Math.round((totalCollectedApproved / expectedRent) * 100)
              : 0}
            %
          </p>
        </div>
      </div>

      {/* Dedicated APPROVED Tab */}
      {subTab === "approved" && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white border border-slate-200 p-4">
            <h3 className="text-sm font-bold text-slate-900">
              Tenancy Agreements — Landlord Approval Queue ({scopedAgreements.length})
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Tap <strong>✓ Tick to Approve Agreement</strong> on any pending agreement to
              execute it immediately, or open to view clauses &amp; download A4 PDF.
            </p>
          </div>

          {scopedAgreements.length === 0 ? (
            <div className="rounded-xl bg-white border border-slate-200 p-6 text-xs text-slate-500">
              No tenancy agreements created yet for this plot.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {scopedAgreements.map((ag) => (
                <div
                  key={ag.id}
                  className={`rounded-xl bg-white border p-4 space-y-3 ${
                    !ag.landlordApproved ? "border-emerald-400 ring-1 ring-emerald-200" : "border-slate-200"
                  }`}
                >
                  {!ag.landlordApproved && (
                    <button
                      type="button"
                      disabled={busyId === ag.id}
                      onClick={() => handleApproveAgreement(ag.id)}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white py-2.5 px-4 text-xs font-bold shadow-xs"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {busyId === ag.id
                        ? "Approving..."
                        : "✓ Tick to Approve Agreement"}
                    </button>
                  )}

                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs font-bold text-emerald-800">
                        {ag.refCode}
                      </span>
                      <h4 className="text-sm font-bold text-slate-900">
                        {ag.plotName} — House {ag.unitNumber} ({ag.unitType})
                      </h4>
                      <p className="text-xs text-slate-600">
                        Tenant: <strong>{ag.tenantName}</strong> • Tel: {ag.tenantPhone}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        ag.landlordApproved
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {ag.landlordApproved ? "APPROVED" : "PENDING"}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-[11px] bg-slate-50 rounded-lg p-2.5 border border-slate-200">
                    <div>
                      <span className="text-slate-500 block">Tenant</span>
                      <strong className={ag.tenantAgreed ? "text-emerald-700" : "text-amber-700"}>
                        {ag.tenantAgreed ? "Signed" : "Awaiting"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Agent Stamp</span>
                      <strong className={ag.agentApproved ? "text-emerald-700" : "text-amber-700"}>
                        {ag.agentApproved ? "Stamped" : "Awaiting"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Landlord</span>
                      <strong className={ag.landlordApproved ? "text-emerald-700" : "text-amber-700"}>
                        {ag.landlordApproved ? "Approved" : "Ready for Tick"}
                      </strong>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenAgreement(ag)}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 py-1.5 text-xs font-semibold text-slate-800"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Open Agreement &amp; Download A4 PDF
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Units & Rent Status (with Tenant Phone + ✓ Notice Received) */}
      {subTab === "overview" && (
        <div className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900">
              Unit-by-Unit Rent Status ({scopedTenants.length} Active Units)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">Plot &amp; Unit</th>
                  <th className="px-4 py-3 font-semibold">Tenant &amp; Phone</th>
                  <th className="px-4 py-3 font-semibold">Utilities</th>
                  <th className="px-4 py-3 font-semibold">Rent Due</th>
                  <th className="px-4 py-3 font-semibold">Paid ({forMonth})</th>
                  <th className="px-4 py-3 font-semibold">Status &amp; Notice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedTenants.map((t) => {
                  const tenantPays = approvedPayments.filter((p) => p.tenantId === t.id);
                  const paid = tenantPays.reduce((s, p) => s + p.amount, 0);
                  const totalDue =
                    t.rentAmount + t.waterBill + t.electricityBill + t.penaltyAmount;
                  const bal = Math.max(0, totalDue - paid);
                  const rentStatus =
                    paid >= totalDue && paid > totalDue
                      ? "Overpaid"
                      : bal === 0 && totalDue > 0
                      ? "Paid"
                      : paid > 0
                      ? "Partial"
                      : "Unpaid";

                  return (
                    <tr key={t.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">
                          {t.plotName} — {t.unitNumber}
                        </p>
                        <p className="text-[11px] text-slate-500">{t.unitType}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{t.fullName}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <a
                            href={buildTelUrl(t.phone)}
                            className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline"
                          >
                            <Phone className="h-3 w-3" />
                            {t.phone}
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(t.phone);
                              setNoticeMsg(`Copied ${t.fullName}'s phone: ${t.phone}`);
                            }}
                            className="text-slate-400 hover:text-slate-700"
                            title="Copy Phone"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-600">
                        <p>Water: {t.waterType}</p>
                        <p>Power: {t.powerType}</p>
                      </td>
                      <td className="px-4 py-3 tabular-nums font-semibold">
                        {formatKsh(totalDue)}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <p className="font-bold text-emerald-700">{formatKsh(paid)}</p>
                        {tenantPays[0] && (
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(tenantPays[0])}
                            className="text-[11px] font-mono text-slate-600 underline"
                          >
                            {tenantPays[0].txnCode}
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3 space-y-1.5">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            rentStatus === "Paid" || rentStatus === "Overpaid"
                              ? "bg-emerald-100 text-emerald-800"
                              : rentStatus === "Partial"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {rentStatus}
                        </span>
                        {t.landlordNoticeReceived ? (
                          <div className="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5">
                            ✓ Notice Received by Landlord
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === t.id}
                            onClick={() => handleNoticeReceived(t)}
                            className="block rounded-lg border border-amber-400 bg-amber-50 hover:bg-amber-100 text-amber-900 px-2 py-1 text-[11px] font-bold"
                          >
                            {busyId === t.id ? "Saving..." : "✓ Notice Received"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Money Collected & Printable/PDF Remittance Statement */}
      {subTab === "money" && (
        <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Money Collected &amp; Remittance Statement —{" "}
                {selectedPlot ? selectedPlot.name : "All Plots"} ({forMonth})
              </h3>
              <p className="text-xs text-slate-600">
                Payout Account: {payoutDetails}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 print:hidden">
              <button
                type="button"
                onClick={handleDownloadStatementPdf}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 text-xs font-semibold"
              >
                <Download className="h-3.5 w-3.5" />
                Download Landlord Report (PDF)
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 px-3 py-1.5 text-xs font-semibold"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Hard Copy
              </button>
              <button
                type="button"
                onClick={exportStatementCsv}
                className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 px-3 py-1.5 text-xs font-semibold"
              >
                Export CSV
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <span className="text-slate-500">Approved Collected</span>
              <p className="text-lg font-bold tabular-nums text-emerald-700">
                {formatKsh(totalCollectedApproved)}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <span className="text-slate-500">Pending Approval</span>
              <p className="text-lg font-bold tabular-nums text-amber-700">
                {formatKsh(totalPendingAmount)}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <span className="text-slate-500">Agent Fee ({commissionPct}%)</span>
              <p className="text-lg font-bold tabular-nums text-slate-900">
                {formatKsh(agentCommissionAmt)}
              </p>
            </div>
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3">
              <span className="text-emerald-800 font-semibold">Net Due to Landlord</span>
              <p className="text-lg font-extrabold tabular-nums text-emerald-900">
                {formatKsh(netToLandlord)}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Tenant</th>
                  <th className="px-3 py-2">House</th>
                  <th className="px-3 py-2">Amount</th>
                  <th className="px-3 py-2">M-Pesa Code</th>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Approval</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scopedPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-3 py-2 font-semibold">{p.tenantName}</td>
                    <td className="px-3 py-2">
                      {p.plotName} — {p.houseNo}
                    </td>
                    <td className="px-3 py-2 tabular-nums font-bold">
                      {formatKsh(p.amount)}
                    </td>
                    <td className="px-3 py-2 font-mono">{p.txnCode}</td>
                    <td className="px-3 py-2">{p.paidAt}</td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(p)}
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          p.status === "Approved"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {p.status}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <AgencyStamp
            agency={agency}
            refCode={`STMT-${forMonth}`}
            approved={approvedPayments.length > 0}
            pendingLabel="AWAITING APPROVED COLLECTIONS"
          />
        </div>
      )}

      {/* Vacate Notices View */}
      {subTab === "vacates" && (
        <div className="space-y-3">
          {activeVacates.length === 0 ? (
            <div className="rounded-xl bg-white border border-slate-200 p-6 text-xs text-slate-500">
              No active vacate notices right now. You can also click{" "}
              <strong>✓ Notice Received</strong> on any unit under Units &amp; Rent Status if a
              tenant contacted you directly.
            </div>
          ) : (
            activeVacates.map((t) => (
              <div
                key={t.id}
                className="rounded-xl bg-white border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 text-xs">
                  <p className="font-bold text-sm text-slate-900">
                    {t.plotName} — House {t.unitNumber} ({t.fullName})
                  </p>
                  <p className="text-amber-800 font-semibold">
                    Vacate Notice Logged — Due {formatReadableDate(t.vacateDate)} by 2:00 PM
                  </p>
                  <p className="text-slate-600">
                    Channel: {t.vacateChannel || "Direct"} • Logged by:{" "}
                    {t.vacateLoggedBy || "Admin"}
                  </p>
                  {t.landlordNoticeReceived ? (
                    <span className="inline-block rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[11px] font-bold">
                      ✓ Notice Received by Landlord ({t.landlordNoticeReceivedBy})
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-col items-start sm:items-end gap-2">
                  {!t.landlordNoticeReceived && (
                    <button
                      type="button"
                      disabled={busyId === t.id}
                      onClick={() => handleNoticeReceived(t)}
                      className="rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-xs font-bold"
                    >
                      ✓ Notice Received
                    </button>
                  )}
                  <AgencyStamp
                    agency={agency}
                    refCode={`VAC-${t.unitNumber}`}
                    timestamp={t.landlordNoticeReceivedAt || t.vacateLoggedAt}
                    approved
                    compact
                  />
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Bulk SMS Paste & Auto-Match */}
      {subTab === "sms" && (
        <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-emerald-700" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Verify Payments from Phone SMS (Bulk Auto-Match)
              </h3>
              <p className="text-xs text-slate-600">
                Paste one or multiple M-Pesa or HFC Bank Paybill 100400 SMS alerts from your
                phone to automatically verify matching transaction codes and amounts.
              </p>
            </div>
          </div>

          <form onSubmit={handleBulkSmsMatch} className="space-y-3">
            <textarea
              rows={5}
              value={rawSms}
              onChange={(e) => setRawSms(e.target.value)}
              placeholder={`Paste raw SMS messages here, e.g.:\nUBJ8N4P6Z2 Confirmed. Ksh6,000.00 sent to BENOM ENTERPRISES...`}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
            <button
              type="submit"
              disabled={busyId === "sms"}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-xs font-bold"
            >
              <CheckCircle2 className="h-4 w-4" />
              {busyId === "sms" ? "Matching SMS Codes..." : "Auto-Match & Confirm"}
            </button>
          </form>

          {smsResult && (
            <div className="space-y-3 pt-2 border-t border-slate-200 text-xs">
              <p className="font-bold text-slate-900">{smsResult.summary}</p>
              {smsResult.matched.length > 0 && (
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 space-y-1">
                  <p className="font-bold text-emerald-900">
                    ✓ Verified by Landlord SMS ({smsResult.matched.length})
                  </p>
                  {smsResult.matched.map((m) => (
                    <p key={m.txnCode} className="text-emerald-800">
                      {m.txnCode} — {m.tenantName} ({formatKsh(m.amount)})
                    </p>
                  ))}
                </div>
              )}
              {smsResult.mismatches.length > 0 && (
                <div className="rounded-lg bg-amber-50 border border-amber-300 p-3 space-y-1">
                  <p className="font-bold text-amber-900">
                    Amount Mismatches Flagged ({smsResult.mismatches.length})
                  </p>
                  {smsResult.mismatches.map((mm) => (
                    <p key={mm.txnCode} className="text-amber-800">
                      {mm.txnCode} ({mm.tenantName}): Code matched, but SMS shows{" "}
                      {formatKsh(mm.smsAmount)} vs logged {formatKsh(mm.loggedAmount)}
                    </p>
                  ))}
                </div>
              )}
              {smsResult.unmatched.length > 0 && (
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1">
                  <p className="font-bold text-slate-800">
                    Unmatched SMS Codes for Admin Review ({smsResult.unmatched.length})
                  </p>
                  {smsResult.unmatched.map((u) => (
                    <p key={u.txnCode} className="font-mono text-slate-600">
                      {u.txnCode} • {formatKsh(u.amount)} {u.phone ? `• ${u.phone}` : ""}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
