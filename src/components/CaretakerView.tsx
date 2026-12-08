"use client";

import React, { useMemo, useState } from "react";
import {
  Camera,
  CheckCircle2,
  DoorOpen,
  FileText,
  MessageSquare,
  Plus,
  Upload,
  Wand2,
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
import { POWER_TYPES, UNIT_TYPES, WATER_TYPES } from "@/lib/types";
import { buildWhatsAppUrl, formatKsh, formatReadableDate } from "@/lib/messages";
import { parseSingleSms } from "@/lib/sms-parser";
import { safeFetchJson } from "@/lib/safe-fetch";

interface CaretakerViewProps {
  agency: AgencyRecord;
  plots: PlotRecord[];
  tenants: TenantRecord[];
  vacantUnits: VacantUnitRecord[];
  payments: PaymentRecord[];
  agreements: AgreementRecord[];
  agreementPhotos: AgreementPhotoRecord[];
  lockedPlotParam?: string | null;
  onRefresh: () => Promise<void>;
  onOpenVacate: (t: TenantRecord) => void;
  onOpenAgreement: (ag: AgreementRecord) => void;
}

export function CaretakerView({
  agency,
  plots,
  tenants,
  vacantUnits,
  payments,
  agreements,
  agreementPhotos,
  lockedPlotParam,
  onRefresh,
  onOpenVacate,
  onOpenAgreement,
}: CaretakerViewProps) {
  const lockedPlot = useMemo(() => {
    if (!lockedPlotParam) return null;
    const norm = lockedPlotParam.toLowerCase();
    return (
      plots.find(
        (p) =>
          p.id.toLowerCase() === norm ||
          p.slug.toLowerCase() === norm ||
          p.name.toLowerCase().includes(norm)
      ) || plots[0] || null
    );
  }, [plots, lockedPlotParam]);

  const [selectedPlotId, setSelectedPlotId] = useState<string>(
    lockedPlot?.id || plots[0]?.id || ""
  );
  const activePlot = useMemo(
    () =>
      lockedPlot ||
      plots.find((p) => p.id === selectedPlotId) ||
      plots[0] ||
      null,
    [lockedPlot, plots, selectedPlotId]
  );

  const [subTab, setSubTab] = useState<"operations" | "photos" | "agreements">(
    "operations"
  );
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Payment upload form (Pending Approval)
  const [payTenantId, setPayTenantId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [payTxnCode, setPayTxnCode] = useState("");
  const [payPhone, setPayPhone] = useState("");
  const [payDateTime, setPayDateTime] = useState(
    new Date().toISOString().slice(0, 16)
  );
  const [payRawSms, setPayRawSms] = useState("");

  // Caretaker Tenant Onboarding into vacant unit
  const [showOnboard, setShowOnboard] = useState(false);
  const [obUnitNumber, setObUnitNumber] = useState("");
  const [obUnitType, setObUnitType] = useState("Bed Sitter");
  const [obName, setObName] = useState("");
  const [obPhone, setObPhone] = useState("");
  const [obRent, setObRent] = useState("");

  // Scoped unit edit (ONLY Unit Type + Water/Power)
  const [editingUnit, setEditingUnit] = useState<TenantRecord | null>(null);
  const [scUnitType, setScUnitType] = useState("Bed Sitter");
  const [scWaterType, setScWaterType] = useState("Postpaid");
  const [scWaterMeter, setScWaterMeter] = useState("");
  const [scPowerType, setScPowerType] = useState("Prepaid");
  const [scPowerMeter, setScPowerMeter] = useState("");

  // Caretaker House Photos state
  const [photoTenantId, setPhotoTenantId] = useState("");
  const [photoStage, setPhotoStage] = useState<"move_in" | "move_out">("move_in");
  const [photoCaption, setPhotoCaption] = useState("");

  const plotTenants = useMemo(
    () =>
      tenants.filter(
        (t) => t.plotId === activePlot?.id && t.status === "active"
      ),
    [tenants, activePlot]
  );

  const plotVacant = useMemo(
    () => vacantUnits.filter((v) => v.plotId === activePlot?.id),
    [vacantUnits, activePlot]
  );

  const plotPayments = useMemo(
    () => payments.filter((p) => p.plotId === activePlot?.id).slice(0, 15),
    [payments, activePlot]
  );

  const plotAgreements = useMemo(
    () => agreements.filter((a) => a.plotId === activePlot?.id),
    [agreements, activePlot]
  );

  const plotPhotos = useMemo(
    () => agreementPhotos.filter((ph) => ph.plotId === activePlot?.id),
    [agreementPhotos, activePlot]
  );

  const activeVacateAlerts = plotTenants.filter(
    (t) => t.vacateStatus !== "none" && t.vacateStatus !== "approved_vacated"
  );

  function autoParseCaretakerSms() {
    const parsed = parseSingleSms(payRawSms);
    if (!parsed) {
      setError("Could not extract M-Pesa code from the pasted text.");
      return;
    }
    setError("");
    setPayTxnCode(parsed.txnCode);
    if (parsed.amount > 0) setPayAmount(String(parsed.amount));
    if (parsed.phone) setPayPhone(parsed.phone);
    setNotice(`Parsed code ${parsed.txnCode} cleanly.`);
  }

  async function handlePaymentUpload(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !activePlot) return;
    const t = plotTenants.find((x) => x.id === payTenantId);
    if (!t) {
      setError("Please select a tenant/unit.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");

    const res = await safeFetchJson("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        role: "caretaker",
        tenantId: t.id,
        plotId: activePlot.id,
        amount: Number(payAmount),
        txnCode: payTxnCode,
        phone: payPhone || t.phone,
        paidAt: payDateTime.slice(0, 10),
        forMonth: payDateTime.slice(0, 7) || new Date().toISOString().slice(0, 7),
        rawSms: payRawSms,
        notes: `Submitted by Caretaker (${payDateTime.replace("T", " ")})`,
      }),
    });
    setBusy(false);

    if (!res.ok) {
      setError(res.error || "Could not upload payment.");
      return;
    }

    setPayAmount("");
    setPayTxnCode("");
    setPayRawSms("");
    setNotice("Payment submitted as Pending for Admin review & approval.");
    await onRefresh();
  }

  async function handleOnboardSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !activePlot) return;
    setBusy(true);
    setError("");
    setNotice("");

    const res = await safeFetchJson("/api/tenants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        role: "caretaker",
        plotId: activePlot.id,
        unitNumber: obUnitNumber,
        unitType: obUnitType,
        fullName: obName,
        phone: obPhone,
        rentAmount: Number(obRent || 0),
        depositAmount: Number(obRent || 0),
      }),
    });
    setBusy(false);

    if (!res.ok) {
      setError(res.error || "Could not onboard tenant.");
      return;
    }

    setObUnitNumber("");
    setObName("");
    setObPhone("");
    setObRent("");
    setShowOnboard(false);
    setNotice("New tenant onboarded cleanly into unit!");
    await onRefresh();
  }

  async function handleSaveScopedEdit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !editingUnit) return;
    setBusy(true);
    setError("");
    const res = await safeFetchJson("/api/tenants", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: editingUnit.id,
        action: "caretaker-unit-edit",
        role: "caretaker",
        unitType: scUnitType,
        waterType: scWaterType,
        waterMeterNo: scWaterMeter,
        powerType: scPowerType,
        powerMeterNo: scPowerMeter,
      }),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || "Could not save unit details.");
      return;
    }
    setEditingUnit(null);
    setNotice("Unit Type & Water/Power settings updated.");
    await onRefresh();
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activePlot) return;
    const t = plotTenants.find((x) => x.id === photoTenantId) || plotTenants[0];
    const unitLabel = t
      ? `${activePlot.name} - ${t.unitNumber}`
      : `${activePlot.name} - General`;

    const reader = new FileReader();
    reader.onload = async () => {
      const imageData = String(reader.result || "");
      if (!imageData) return;
      setBusy(true);
      setError("");
      const res = await safeFetchJson("/api/agreement-photos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plotId: activePlot.id,
          tenantId: t?.id || null,
          unitLabel,
          stage: photoStage,
          imageData,
          caption: photoCaption,
          uploaderRole: "Caretaker",
          originalFileDate: file.lastModified
            ? new Date(file.lastModified).toISOString()
            : new Date().toISOString(),
        }),
      });
      setBusy(false);
      if (!res.ok) {
        setError(res.error || "Photo upload failed.");
        return;
      }
      setPhotoCaption("");
      setNotice("Timestamped House Photo saved with SHA-256 fingerprint.");
      await onRefresh();
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  if (!activePlot) {
    return (
      <div className="rounded-xl bg-white border border-slate-200 p-6 text-sm text-slate-500">
        No plots found in this agency yet.
      </div>
    );
  }

  const plotSummaryWa = [
    `*CARETAKER PLOT UPDATE — ${activePlot.name}*`,
    `Caretaker: ${activePlot.caretakerName}`,
    `Active Units: ${plotTenants.length} | Vacant: ${plotVacant.length}`,
    `Recent Payments (${plotPayments.slice(0, 5).length}):`,
    ...plotPayments
      .slice(0, 5)
      .map(
        (p) =>
          `• ${p.houseNo} (${p.tenantName}): ${formatKsh(p.amount)} [${p.txnCode}] - ${p.status}`
      ),
  ].join("\n");

  return (
    <div className="space-y-5">
      {/* Plot Tabs (Hidden when locked via ?role=caretaker&plot=...) */}
      {!lockedPlot && plots.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {plots.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedPlotId(p.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                activePlot.id === p.id
                  ? "bg-emerald-700 text-white"
                  : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
              }`}
            >
              Caretaker: {p.name}
            </button>
          ))}
        </div>
      )}

      {/* Plot Header */}
      <div className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-block rounded-full bg-slate-900 text-white px-2.5 py-0.5 text-[10px] font-bold uppercase">
            ISOLATED CARETAKER VIEW
          </span>
          <h2 className="mt-1.5 text-lg font-bold text-slate-900">
            Caretaker: {activePlot.name}
          </h2>
          <p className="text-xs text-slate-600">
            {activePlot.location} • Caretaker Room:{" "}
            {activePlot.caretakerRoomAvailable ? "Available" : "None"} •{" "}
            {plotTenants.length} Occupied / {plotVacant.length} Vacant
          </p>
        </div>

        <a
          href={buildWhatsAppUrl(agency.phone, plotSummaryWa)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-2 text-xs font-bold"
        >
          <MessageSquare className="h-4 w-4" />
          Send Plot Update via WhatsApp ({agency.phone})
        </a>
      </div>

      {/* Caretaker Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubTab("operations")}
          className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
            subTab === "operations"
              ? "bg-slate-900 text-white"
              : "bg-white border border-slate-200 text-slate-700"
          }`}
        >
          Payments, Units &amp; Onboarding
        </button>
        <button
          type="button"
          onClick={() => setSubTab("photos")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${
            subTab === "photos"
              ? "bg-slate-900 text-white"
              : "bg-white border border-slate-200 text-slate-700"
          }`}
        >
          <Camera className="h-3.5 w-3.5" />
          House Photos ({plotPhotos.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab("agreements")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${
            subTab === "agreements"
              ? "bg-slate-900 text-white"
              : "bg-white border border-slate-200 text-slate-700"
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          Agreements ({plotAgreements.length})
        </button>
      </div>

      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-medium text-emerald-900">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-medium text-red-900">
          {error}
        </div>
      )}

      {subTab === "operations" && (
        <div className="space-y-5">
          {/* Submit Payment for Admin Approval */}
          <form
            onSubmit={handlePaymentUpload}
            className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Submit M-Pesa Payment for Admin Approval
              </h3>
              <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                STARTS AS PENDING
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex flex-col sm:flex-row gap-2">
                <textarea
                  rows={2}
                  value={payRawSms}
                  onChange={(e) => setPayRawSms(e.target.value)}
                  placeholder="Paste full M-Pesa confirmation SMS text here to auto-fill code & amount..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2"
                />
                <button
                  type="button"
                  onClick={autoParseCaretakerSms}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 px-3 py-2 font-semibold text-slate-800 shrink-0"
                >
                  <Wand2 className="h-3.5 w-3.5 text-emerald-700" />
                  Auto-Parse SMS
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                <select
                  required
                  value={payTenantId}
                  onChange={(e) => {
                    const tid = e.target.value;
                    setPayTenantId(tid);
                    const found = plotTenants.find((x) => x.id === tid);
                    if (found) {
                      setPayPhone(found.phone);
                      if (!payAmount) setPayAmount(String(found.rentAmount));
                    }
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                >
                  <option value="">Select Tenant / Unit...</option>
                  {plotTenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.unitNumber} — {t.fullName}
                    </option>
                  ))}
                </select>
                <input
                  required
                  type="number"
                  min={1}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="Amount Paid (KSh)"
                  className="rounded-lg border border-slate-300 px-2.5 py-2"
                />
                <input
                  required
                  value={payTxnCode}
                  onChange={(e) => setPayTxnCode(e.target.value.toUpperCase())}
                  placeholder="M-Pesa Code (e.g. UBJ8N4P6Z2)"
                  className="rounded-lg border border-slate-300 px-2.5 py-2 font-mono uppercase"
                />
                <input
                  value={payPhone}
                  onChange={(e) => setPayPhone(e.target.value)}
                  placeholder="M-Pesa Phone Used"
                  className="rounded-lg border border-slate-300 px-2.5 py-2"
                />
                <input
                  type="datetime-local"
                  value={payDateTime}
                  onChange={(e) => setPayDateTime(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-2"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold px-3 py-2"
                >
                  {busy ? "Submitting..." : "Submit for Admin Approval"}
                </button>
              </div>
            </div>
          </form>

          {/* Caretaker Tenant Onboarding into Available / Vacant Unit */}
          <div className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Units in {activePlot.name} ({plotTenants.length} Occupied •{" "}
                  {plotVacant.length} Vacant)
                </h3>
                <p className="text-xs text-slate-500">
                  Caretaker can onboard into vacant units, edit Unit Type / Water &amp; Power,
                  or log Vacate Notices. Unit deletion requires Admin clearance.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowOnboard(!showOnboard)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 text-xs font-semibold"
              >
                <Plus className="h-3.5 w-3.5" />
                Onboard New Tenant
              </button>
            </div>

            {showOnboard && (
              <form
                onSubmit={handleOnboardSubmit}
                className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5 text-xs"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    required
                    list="vacant-unit-suggestions"
                    value={obUnitNumber}
                    onChange={(e) => {
                      const val = e.target.value;
                      setObUnitNumber(val);
                      const matched = plotVacant.find(
                        (v) => v.unitNumber.toLowerCase() === val.toLowerCase()
                      );
                      if (matched) {
                        setObUnitType(matched.unitType);
                        setObRent(String(matched.monthlyRent));
                      }
                    }}
                    placeholder="Vacant House / Unit No."
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                  />
                  <datalist id="vacant-unit-suggestions">
                    {plotVacant.map((v) => (
                      <option key={v.id} value={v.unitNumber} />
                    ))}
                  </datalist>
                  <select
                    value={obUnitType}
                    onChange={(e) => setObUnitType(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                  >
                    {UNIT_TYPES.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                  <input
                    required
                    value={obName}
                    onChange={(e) => setObName(e.target.value)}
                    placeholder="Tenant Full Name"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                  />
                  <input
                    required
                    value={obPhone}
                    onChange={(e) => setObPhone(e.target.value)}
                    placeholder="Phone Number"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                  />
                  <input
                    required
                    type="number"
                    value={obRent}
                    onChange={(e) => setObRent(e.target.value)}
                    placeholder="Monthly Rent (KSh)"
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-3 py-2"
                  >
                    {busy ? "Saving..." : "Save Tenant"}
                  </button>
                </div>
              </form>
            )}

            {/* Scoped Unit Edit Modal inline */}
            {editingUnit && (
              <form
                onSubmit={handleSaveScopedEdit}
                className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3.5 space-y-2.5 text-xs"
              >
                <p className="font-bold text-emerald-950">
                  Scoped Unit Edit — {editingUnit.unitNumber} ({editingUnit.fullName})
                </p>
                <div className="flex flex-wrap gap-3">
                  {UNIT_TYPES.map((u) => (
                    <label key={u} className="inline-flex items-center gap-1.5 font-medium">
                      <input
                        type="checkbox"
                        checked={scUnitType === u}
                        onChange={() => setScUnitType(u)}
                      />
                      {u}
                    </label>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <select
                    value={scWaterType}
                    onChange={(e) => setScWaterType(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                  >
                    {WATER_TYPES.map((w) => (
                      <option key={w} value={w}>
                        Water: {w}
                      </option>
                    ))}
                  </select>
                  <input
                    value={scWaterMeter}
                    onChange={(e) => setScWaterMeter(e.target.value)}
                    placeholder="Water Meter No."
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                  />
                  <select
                    value={scPowerType}
                    onChange={(e) => setScPowerType(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                  >
                    {POWER_TYPES.map((pw) => (
                      <option key={pw} value={pw}>
                        Power: {pw}
                      </option>
                    ))}
                  </select>
                  <input
                    value={scPowerMeter}
                    onChange={(e) => setScPowerMeter(e.target.value)}
                    placeholder="Power Meter No."
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-emerald-700 text-white px-3 py-1.5 font-bold"
                  >
                    Save Type &amp; Utilities
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingUnit(null)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {plotTenants.map((t) => (
                <div
                  key={t.id}
                  className="rounded-xl border border-slate-200 p-3.5 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm text-slate-900">
                        House {t.unitNumber} — {t.fullName}
                      </p>
                      <p className="text-slate-600">
                        {t.unitType} • {t.phone}
                      </p>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold">
                      Water: {t.waterType} • Power: {t.powerType}
                    </span>
                  </div>

                  {t.vacateStatus !== "none" && t.vacateStatus !== "approved_vacated" && (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900">
                      Vacate Notice Logged — Due {formatReadableDate(t.vacateDate)} by 2:00 PM
                      {t.landlordNoticeReceived ? " • ✓ Notice Received by Landlord" : ""}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingUnit(t);
                        setScUnitType(t.unitType);
                        setScWaterType(t.waterType);
                        setScWaterMeter(t.waterMeterNo);
                        setScPowerType(t.powerType);
                        setScPowerMeter(t.powerMeterNo);
                      }}
                      className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1 font-semibold text-slate-800"
                    >
                      Edit Type / Utilities
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenVacate(t)}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1 font-semibold"
                    >
                      <DoorOpen className="h-3 w-3" />
                      Vacate / Give Notice
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Plot Payment Entries */}
          <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-2">
            <h3 className="text-sm font-bold text-slate-900">
              Recent Entries for {activePlot.name} ({plotPayments.length})
            </h3>
            <div className="divide-y divide-slate-100 text-xs">
              {plotPayments.map((p) => (
                <div key={p.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {p.houseNo} — {p.tenantName}
                    </p>
                    <p className="text-slate-500 font-mono">
                      {p.txnCode} • {p.paidAt}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold tabular-nums text-emerald-700">
                      {formatKsh(p.amount)}
                    </p>
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        p.status === "Approved"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {p.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Caretaker HOUSE PHOTOS Tab */}
      {subTab === "photos" && (
        <div className="space-y-4">
          {activeVacateAlerts.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 space-y-1">
              <p className="font-bold">Move-Out Photo Reminders:</p>
              {activeVacateAlerts.map((v) => (
                <p key={v.id}>
                  • House {v.unitNumber} ({v.fullName}): Capture Move-Out condition photos
                  on <strong>{formatReadableDate(v.vacateDate)}</strong> before{" "}
                  <strong>2:00 PM</strong>.
                </p>
              ))}
            </div>
          )}

          <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">
              Upload Move-In / Move-Out House Photo (Timestamp + SHA-256 Locked)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <select
                value={photoTenantId}
                onChange={(e) => setPhotoTenantId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
              >
                <option value="">Select Unit...</option>
                {plotTenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.unitNumber} — {t.fullName}
                  </option>
                ))}
              </select>
              <select
                value={photoStage}
                onChange={(e) =>
                  setPhotoStage(e.target.value as "move_in" | "move_out")
                }
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
              >
                <option value="move_in">Before Move-In</option>
                <option value="move_out">Move-Out</option>
              </select>
              <input
                value={photoCaption}
                onChange={(e) => setPhotoCaption(e.target.value)}
                placeholder="Notes (walls, sink, meter)..."
                className="rounded-lg border border-slate-300 px-2.5 py-2"
              />
              <label className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-2 font-bold cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                Capture / Upload Photo
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {plotPhotos.map((ph) => (
              <div
                key={ph.id}
                className="rounded-xl border border-slate-200 bg-white overflow-hidden"
              >
                <div className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={ph.imageData}
                    alt={ph.unitLabel}
                    className="w-full h-40 object-cover"
                  />
                  <div className="absolute bottom-0 inset-x-0 bg-slate-950/80 text-white px-2.5 py-1 text-[10px] font-mono">
                    {ph.unitLabel} • {ph.stage.toUpperCase()} •{" "}
                    {new Date(ph.uploadedAt).toLocaleString()}
                  </div>
                </div>
                <div className="p-2.5 text-[11px] space-y-1">
                  <p className="font-mono text-[10px] text-slate-500 truncate">
                    SHA-256: {ph.sha256Hash}
                  </p>
                  {ph.lockedByTenant && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-bold">
                      <CheckCircle2 className="h-3 w-3" />
                      Approved by Tenant &amp; Locked
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Caretaker Agreements View */}
      {subTab === "agreements" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {plotAgreements.map((ag) => (
            <div
              key={ag.id}
              className="rounded-xl bg-white border border-slate-200 p-4 flex items-center justify-between gap-3"
            >
              <div className="text-xs">
                <p className="font-mono font-bold text-emerald-800">{ag.refCode}</p>
                <p className="font-bold text-slate-900">
                  House {ag.unitNumber} — {ag.tenantName}
                </p>
                <p className="text-slate-500">{ag.status}</p>
              </div>
              <button
                type="button"
                onClick={() => onOpenAgreement(ag)}
                className="rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 text-xs font-semibold shrink-0"
              >
                Open / Witness / PDF
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
