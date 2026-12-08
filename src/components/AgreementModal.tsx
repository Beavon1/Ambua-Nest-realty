"use client";

import React, { useState } from "react";
import {
  Camera,
  CheckCircle2,
  Copy,
  Download,
  Lock,
  MessageSquare,
  Printer,
  ShieldCheck,
  Stamp,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type {
  AgencyRecord,
  AgreementPhotoRecord,
  AgreementRecord,
} from "@/lib/types";
import { UNIT_TYPES } from "@/lib/types";
import { AgencyStamp } from "./AgencyStamp";
import { SignaturePad } from "./SignaturePad";
import { buildWhatsAppUrl, formatKsh } from "@/lib/messages";
import { generateAgreementPdfBytes } from "@/lib/pdf-generator";
import { safeFetchJson } from "@/lib/safe-fetch";

interface AgreementModalProps {
  agency: AgencyRecord;
  agreement: AgreementRecord;
  photos: AgreementPhotoRecord[];
  role: "admin" | "landlord" | "caretaker";
  onClose: () => void;
  onUpdated: () => Promise<void>;
  onOpenPhoneSignMode: (ag: AgreementRecord) => void;
}

export function AgreementModal({
  agency,
  agreement,
  photos,
  role,
  onClose,
  onUpdated,
  onOpenPhoneSignMode,
}: AgreementModalProps) {
  const [activeTab, setActiveTab] = useState<"document" | "photos" | "offline">("document");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Admin edit tenant fields state
  const [editName, setEditName] = useState(agreement.tenantName);
  const [editId, setEditId] = useState(agreement.tenantNationalId);
  const [editPhone, setEditPhone] = useState(agreement.tenantPhone);
  const [editLandlord, setEditLandlord] = useState(agreement.landlordName);

  // Admin on-device tenant signing state
  const [onDeviceAgreed, setOnDeviceAgreed] = useState(agreement.tenantAgreed);
  const [onDeviceSig, setOnDeviceSig] = useState(agreement.tenantSignatureData);

  // Photo upload state
  const [photoStage, setPhotoStage] = useState<"move_in" | "move_out">("move_in");
  const [photoCaption, setPhotoCaption] = useState("");
  const [lockTenantName, setLockTenantName] = useState(agreement.tenantName);
  const [lockTenantId, setLockTenantId] = useState(agreement.tenantNationalId);

  const unitPhotos = photos.filter((p) => p.agreementId === agreement.id);
  const moveInPhotos = unitPhotos.filter((p) => p.stage === "move_in");
  const moveOutPhotos = unitPhotos.filter((p) => p.stage === "move_out");

  const signLink =
    typeof window !== "undefined"
      ? `${window.location.origin}/?agreement=${encodeURIComponent(agreement.refCode)}`
      : `?agreement=${agreement.refCode}`;

  async function runAgreementPatch(payload: Record<string, unknown>, successText: string) {
    setBusy(true);
    setErr("");
    setMsg("");
    const res = await safeFetchJson("/api/agreements", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: agreement.id, ...payload }),
    });
    setBusy(false);
    if (!res.ok) {
      setErr(res.error || "Action failed.");
      return;
    }
    setMsg(successText);
    await onUpdated();
  }

  async function handleDownloadPdf() {
    setBusy(true);
    try {
      const bytes = await generateAgreementPdfBytes(agency, agreement, unitPhotos);
      const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${agreement.refCode}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setBusy(false);
    }
  }

  async function handlePhotoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const imageData = String(reader.result || "");
      if (!imageData) return;
      setBusy(true);
      setErr("");
      const res = await safeFetchJson("/api/agreement-photos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agreementId: agreement.id,
          tenantId: agreement.tenantId,
          plotId: agreement.plotId,
          unitLabel: `${agreement.plotName} - ${agreement.unitNumber}`,
          stage: photoStage,
          imageData,
          caption: photoCaption,
          uploaderRole: role === "caretaker" ? "Caretaker" : "Agent",
          originalFileDate: file.lastModified
            ? new Date(file.lastModified).toISOString()
            : new Date().toISOString(),
        }),
      });
      setBusy(false);
      if (!res.ok) {
        setErr(res.error || "Failed to upload photo.");
        return;
      }
      setPhotoCaption("");
      setMsg("Tamper-proof timestamped condition photo appended with SHA-256 hash.");
      await onUpdated();
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  async function handleLockPhotos(stage: "move_in" | "move_out") {
    setBusy(true);
    setErr("");
    const res = await safeFetchJson("/api/agreement-photos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "tenant-approve-lock",
        agreementId: agreement.id,
        stage,
        tenantName: lockTenantName || agreement.tenantName,
        tenantNationalId: lockTenantId || agreement.tenantNationalId,
      }),
    });
    setBusy(false);
    if (!res.ok) {
      setErr(res.error || "Could not lock photos.");
      return;
    }
    setMsg(`All ${stage === "move_in" ? "Move-In" : "Move-Out"} photos permanently locked by tenant approval.`);
    await onUpdated();
  }

  async function handleDeletePhoto(photoId: string) {
    setBusy(true);
    setErr("");
    const res = await safeFetchJson(`/api/agreement-photos?id=${encodeURIComponent(photoId)}`, {
      method: "DELETE",
    });
    setBusy(false);
    if (!res.ok) {
      setErr(res.error || "Cannot delete locked photo.");
      return;
    }
    await onUpdated();
  }

  async function handleOfflineScanUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      await runAgreementPatch(
        {
          action: "offline-scan",
          offlineScanData: String(reader.result || ""),
          offlineScanName: file.name,
        },
        "Offline signed scan uploaded cleanly."
      );
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  }

  return (
    <div className="fixed inset-0 z-[9999] bg-slate-900/70 backdrop-blur-xs overflow-y-auto p-2 sm:p-6">
      <div className="mx-auto max-w-4xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden my-2">
        {/* Fixed / Sticky Modal Header with high z-index so nothing overlaps */}
        <div className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-0.5">
                {agreement.refCode}
              </span>
              <span className="text-xs font-semibold text-slate-600 truncate">
                {agreement.plotName} • House {agreement.unitNumber}
              </span>
            </div>
            <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate mt-0.5">
              Residential Tenancy Agreement — {agreement.tenantName}
            </h2>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" />
              Download A4 PDF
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
              onClick={onClose}
              aria-label="Close modal"
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1.5 text-xs font-semibold"
            >
              <X className="h-4 w-4" />
              Close
            </button>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div className="bg-slate-50 border-b border-slate-200 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-1.5">
            {(["document", "photos", "offline"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setActiveTab(t)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  activeTab === t
                    ? "bg-slate-900 text-white"
                    : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {t === "document"
                  ? "Agreement & 4 Approval Blocks"
                  : t === "photos"
                  ? `Condition Photos (${unitPhotos.length})`
                  : "Offline Print & Scan Upload"}
              </button>
            ))}
          </div>

          {role === "admin" && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(signLink);
                  setMsg(`Copied Tenant Sign-Only Link: ${signLink}`);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <Copy className="h-3 w-3" />
                Copy Agreement Link
              </button>
              <a
                href={buildWhatsAppUrl(
                  agreement.tenantPhone,
                  `Hello ${agreement.tenantName}, please open your ${agency.name} Residential Tenancy Agreement (${agreement.refCode}) for ${agreement.plotName} - House ${agreement.unitNumber} to review terms, condition photos, and sign here: ${signLink}`
                )}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white"
              >
                <MessageSquare className="h-3 w-3" />
                Send via WhatsApp
              </a>
              <button
                type="button"
                onClick={() => onOpenPhoneSignMode(agreement)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white"
              >
                Open Signing Mode on This Phone
              </button>
            </div>
          )}
        </div>

        <div className="p-4 sm:p-6 space-y-5">
          {msg && (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-900">
              {msg}
            </div>
          )}
          {err && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-medium text-red-900">
              {err}
            </div>
          )}

          {/* Prominent Landlord Approve Banner at top when viewed by Landlord */}
          {role === "landlord" && !agreement.landlordApproved && (
            <div className="rounded-xl border-2 border-emerald-600 bg-emerald-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-emerald-950">
                  Landlord Approval Required — {agreement.landlordName}
                </p>
                <p className="text-xs text-emerald-800">
                  Review the tenant details and status below, then tap to execute this lease.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runAgreementPatch(
                    { action: "landlord-approve" },
                    "Agreement Approved & Executed!"
                  )
                }
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2.5 text-sm font-bold shadow-xs"
              >
                <CheckCircle2 className="h-4 w-4" />
                ✓ Tick to Approve Agreement
              </button>
            </div>
          )}

          {activeTab === "document" && (
            <div className="space-y-5">
              {/* Admin On-Device Tenant Details Editor */}
              {role === "admin" && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 print:hidden">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-700">
                    Admin Quick Edit (Tenant &amp; Landlord Party Info on Your Device)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
                    <input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Tenant Full Name"
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                    />
                    <input
                      value={editId}
                      onChange={(e) => setEditId(e.target.value)}
                      placeholder="Tenant National ID"
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                    />
                    <input
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      placeholder="Tenant Phone"
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                    />
                    <input
                      value={editLandlord}
                      onChange={(e) => setEditLandlord(e.target.value)}
                      placeholder="Landlord Name"
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runAgreementPatch(
                        {
                          action: "admin-edit-tenant",
                          tenantName: editName,
                          tenantNationalId: editId,
                          tenantPhone: editPhone,
                          landlordName: editLandlord,
                        },
                        "Party details updated cleanly."
                      )
                    }
                    className="rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 text-xs font-semibold"
                  >
                    Save Party Details
                  </button>
                </div>
              )}

              {/* Exact Kenya Standard Residential Tenancy Agreement Frame */}
              <div className="rounded-2xl border border-slate-300 bg-white p-5 sm:p-8 space-y-5 text-sm leading-relaxed text-slate-800">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div className="flex items-center gap-3">
                    {agency.logoData && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={agency.logoData}
                        alt={agency.name}
                        className="h-12 w-12 rounded-xl object-contain border border-slate-200 p-1"
                      />
                    )}
                    <div>
                      <h3 className="text-lg font-extrabold uppercase tracking-tight text-emerald-900">
                        {agency.name}
                      </h3>
                      <p className="text-xs italic text-slate-600">
                        &ldquo;{agency.tagline || "Where every nest becomes a home"}&rdquo;
                      </p>
                      <p className="text-xs font-bold text-slate-900 mt-1">
                        RESIDENTIAL TENANCY AGREEMENT
                      </p>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        REPUBLIC OF KENYA - STANDARD RESIDENTIAL LEASE FRAMEWORK
                      </p>
                    </div>
                  </div>
                  <div className="text-left sm:text-right text-xs space-y-1">
                    <p className="font-mono font-bold text-emerald-800">
                      Ref: {agreement.refCode}
                    </p>
                    <span className="inline-block rounded-full bg-slate-100 border border-slate-300 px-2.5 py-0.5 text-[11px] font-semibold text-slate-800">
                      {agreement.status}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 text-xs sm:text-sm">
                  <p>
                    <strong>THIS AGREEMENT</strong> is made on{" "}
                    <strong>{agreement.agreementDate}</strong> between:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 rounded-xl p-3 border border-slate-200">
                    <div>
                      <p className="text-[11px] font-bold uppercase text-slate-500">
                        LANDLORD / LESSOR
                      </p>
                      <p className="font-bold text-slate-900">{agreement.landlordName}</p>
                      <p className="text-xs text-slate-600">
                        ID/Reg: {agreement.landlordIdNo || "On File"} • Tel:{" "}
                        {agreement.landlordPhone || "On File"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase text-slate-500">
                        TENANT / LESSEE
                      </p>
                      <p className="font-bold text-slate-900">{agreement.tenantName}</p>
                      <p className="text-xs text-slate-600">
                        National ID: {agreement.tenantNationalId || "To be entered"} • Tel:{" "}
                        {agreement.tenantPhone}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3 text-xs sm:text-sm">
                  <div>
                    <h4 className="font-bold text-emerald-900">1. THE PROPERTY</h4>
                    <p>
                      House / Unit No: <strong>{agreement.unitNumber}</strong> • Building /
                      Estate: <strong>{agreement.plotName}</strong> • Town / Location:{" "}
                      <strong>{agreement.location}</strong>
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-3">
                      {UNIT_TYPES.map((ut) => (
                        <span key={ut} className="inline-flex items-center gap-1 text-xs">
                          <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-slate-400 text-[10px] font-bold">
                            {agreement.unitType === ut ? "✓" : ""}
                          </span>
                          {ut}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <h4 className="font-bold text-emerald-900">2. DURATION OF LEASE</h4>
                    <p>
                      Commences on <strong>{agreement.startDate}</strong> and continues on a
                      month-to-month basis. Either party may terminate by giving one (1) calendar
                      month&apos;s written notice (latest by the 5th day of the month before 2:00
                      PM) or paying one month&apos;s rent in lieu of notice.
                    </p>
                  </div>

                  <div>
                    <h4 className="font-bold text-emerald-900">3. RENT &amp; PAYMENT TERMS</h4>
                    <p>
                      Monthly Rent: <strong>{formatKsh(agreement.monthlyRent)}</strong>, payable
                      in advance on or before the 5th day of every calendar month via{" "}
                      <strong>{agreement.paybillDetails}</strong>. Rent unpaid after the 10th day
                      of the month may attract a late payment penalty fee.
                    </p>
                  </div>

                  <div>
                    <h4 className="font-bold text-emerald-900">4. SECURITY DEPOSIT</h4>
                    <p>
                      Refundable Security Deposit of{" "}
                      <strong>{formatKsh(agreement.depositAmount)}</strong> upon signing,
                      refundable within 30 days after vacating the property, subject to
                      deductions for damages or outstanding financial obligations.
                    </p>
                  </div>

                  <div>
                    <h4 className="font-bold text-emerald-900">
                      5. UTILITIES (WATER &amp; ELECTRICITY)
                    </h4>
                    <p>
                      Water Supply Billing: <strong>{agreement.waterType}</strong> • Electricity
                      Billing: <strong>{agreement.powerType}</strong>. Tenant shall promptly
                      settle utility charges and keep meter seals intact.
                    </p>
                  </div>

                  <div>
                    <h4 className="font-bold text-emerald-900">6. TENANT OBLIGATIONS</h4>
                    <ol className="list-decimal pl-5 space-y-0.5 text-xs">
                      <li>Pay rent and utility charges on or before the 5th day of each month.</li>
                      <li>Keep unit interior, sinks, and sanitary fittings clean and intact.</li>
                      <li>No subletting or assigning possession without written agency consent.</li>
                      <li>No structural alterations without prior written approval.</li>
                      <li>Use unit strictly for lawful residential (or approved Shop) use.</li>
                      <li>Maintain peaceful enjoyment and avoid disturbance to neighbours.</li>
                      <li>Report leaks or electrical faults promptly to Caretaker or Agency.</li>
                      <li>Permit reasonable inspection and move-out condition verification.</li>
                      <li>Hand over keys latest by 2:00 PM on agreed vacating date.</li>
                    </ol>
                  </div>

                  <div>
                    <h4 className="font-bold text-emerald-900">7. LANDLORD OBLIGATIONS</h4>
                    <ol className="list-decimal pl-5 space-y-0.5 text-xs">
                      <li>Maintain main structural roof, walls, and common drainage lines.</li>
                      <li>Ensure peaceful, quiet enjoyment during lawful occupancy.</li>
                      <li>Refund security deposit within 30 days after vacating clearance.</li>
                    </ol>
                  </div>

                  <div>
                    <h4 className="font-bold text-emerald-900">
                      8. BREACH, DEFAULT &amp; LOCKOUT PENALTY
                    </h4>
                    <p className="text-xs">
                      Rent unpaid past the 10th day or breach of lease terms incurs a{" "}
                      <strong>KSh 1,000 unlock/administrative penalty</strong>. Failure to cure
                      default within 14 days entitles Landlord/Agency to terminate the lease and
                      require immediate surrender of the premises.
                    </p>
                  </div>
                </div>

                {/* FOUR SIGNATURE & ONE-TAP APPROVAL BLOCKS */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-200">
                  {/* Block 1: Tenant */}
                  <div className="rounded-xl border border-slate-300 p-3.5 space-y-2 bg-slate-50/50">
                    <p className="text-xs font-extrabold uppercase text-slate-900">
                      Block 1 — Tenant Signature Block
                    </p>
                    <p className="text-xs">
                      <strong>{agreement.tenantName}</strong> • ID:{" "}
                      {agreement.tenantNationalId || "Pending"} • {agreement.tenantPhone}
                    </p>
                    {agreement.tenantAgreed ? (
                      <div className="space-y-1">
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[11px] font-bold">
                          <CheckCircle2 className="h-3 w-3" />
                          SIGNED &amp; AGREED
                        </span>
                        <p className="text-[11px] text-slate-500">
                          {agreement.tenantSignedAt
                            ? new Date(agreement.tenantSignedAt).toLocaleString()
                            : ""}
                        </p>
                        {agreement.tenantSignatureData && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={agreement.tenantSignatureData}
                            alt="Tenant signature"
                            className="h-12 object-contain border border-slate-200 rounded bg-white p-1"
                          />
                        )}
                      </div>
                    ) : role === "admin" ? (
                      <div className="space-y-2 print:hidden">
                        <SignaturePad value={onDeviceSig} onChange={setOnDeviceSig} />
                        <label className="flex items-start gap-2 text-[11px] text-slate-700">
                          <input
                            type="checkbox"
                            checked={onDeviceAgreed}
                            onChange={(e) => setOnDeviceAgreed(e.target.checked)}
                            className="mt-0.5"
                          />
                          I have read and agree to all terms and condition photos of this agreement.
                        </label>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            runAgreementPatch(
                              {
                                action: "tenant-sign",
                                refCode: agreement.refCode,
                                tenantNationalId: editId,
                                tenantSignatureData: onDeviceSig,
                                tenantAgreed: onDeviceAgreed,
                              },
                              "Tenant execution saved & Move-In photos locked!"
                            )
                          }
                          className="w-full rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white py-1.5 text-xs font-semibold"
                        >
                          Complete Tenant Signing on This Device
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-amber-700 font-medium">
                        Awaiting Tenant signature or National ID confirmation
                      </p>
                    )}
                  </div>

                  {/* Block 2: Caretaker Witness */}
                  <div className="rounded-xl border border-slate-300 p-3.5 space-y-2 bg-slate-50/50">
                    <p className="text-xs font-extrabold uppercase text-slate-900">
                      Block 2 — Caretaker Witness Block (Optional)
                    </p>
                    <p className="text-xs">
                      Caretaker: <strong>{agreement.caretakerName || "Plot Caretaker"}</strong>
                    </p>
                    {!agreement.caretakerPresent ? (
                      <span className="inline-block rounded-full bg-slate-200 text-slate-700 px-2.5 py-0.5 text-[11px] font-bold">
                        Caretaker Not Present at Signing
                      </span>
                    ) : agreement.caretakerApproved ? (
                      <div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[11px] font-bold">
                          <CheckCircle2 className="h-3 w-3" />
                          APPROVED (WITNESSED)
                        </span>
                        <p className="text-[11px] text-slate-500 mt-1">
                          {agreement.caretakerApprovedAt
                            ? new Date(agreement.caretakerApprovedAt).toLocaleString()
                            : ""}
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500">Pending witness confirmation</p>
                    )}

                    {(role === "admin" || role === "caretaker") && (
                      <div className="flex flex-wrap gap-1.5 pt-1 print:hidden">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            runAgreementPatch(
                              {
                                action: "caretaker-witness",
                                caretakerPresent: true,
                                caretakerApproved: true,
                              },
                              "Caretaker witness APPROVED."
                            )
                          }
                          className="rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-2.5 py-1 text-[11px] font-semibold"
                        >
                          Approve / Confirm Witness
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            runAgreementPatch(
                              {
                                action: "caretaker-witness",
                                caretakerPresent: false,
                                caretakerApproved: false,
                              },
                              "Marked Caretaker Not Present."
                            )
                          }
                          className="rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 px-2.5 py-1 text-[11px] font-semibold"
                        >
                          Caretaker Not Present
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Block 3: Landlord Signature Block */}
                  <div className="rounded-xl border-2 border-slate-300 p-3.5 space-y-2 bg-slate-50/70">
                    <p className="text-xs font-extrabold uppercase text-slate-900">
                      Block 3 — Landlord Signature Block
                    </p>
                    <p className="text-xs">
                      Landlord: <strong>{agreement.landlordName}</strong> • ID:{" "}
                      {agreement.landlordIdNo || "On File"}
                    </p>
                    {agreement.landlordApproved ? (
                      <div>
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-0.5 text-[11px] font-bold">
                          <CheckCircle2 className="h-3 w-3" />
                          APPROVED BY LANDLORD
                        </span>
                        <p className="text-[11px] text-slate-500 mt-1">
                          {agreement.landlordApprovedAt
                            ? new Date(agreement.landlordApprovedAt).toLocaleString()
                            : ""}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-xs text-amber-700 font-semibold">
                          Awaiting Landlord Tick Approval
                        </p>
                        {(role === "landlord" || role === "admin") && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              runAgreementPatch(
                                { action: "landlord-approve" },
                                "Landlord Approved! Status updated to Fully Approved & Executed."
                              )
                            }
                            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white py-2 px-3 text-xs font-bold shadow-xs print:hidden"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            ✓ Tick to Approve Agreement
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Block 4: Agency / Agent & Official Stamp Block */}
                  <div className="rounded-xl border border-slate-300 p-3.5 space-y-2.5 bg-slate-50/50">
                    <p className="text-xs font-extrabold uppercase text-slate-900">
                      Block 4 — Agency / Agent &amp; Official Stamp Block
                    </p>
                    <p className="text-xs">
                      Agency: <strong>{agency.name}</strong> • Agent:{" "}
                      <strong>{agreement.agentName}</strong>
                    </p>
                    <AgencyStamp
                      agency={agency}
                      refCode={agreement.refCode}
                      timestamp={agreement.agentApprovedAt}
                      approved={agreement.agentApproved}
                      pendingLabel="AWAITING AGENT STAMP"
                      compact
                    />
                    {role === "admin" && !agreement.agentApproved && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          runAgreementPatch(
                            { action: "agent-stamp" },
                            "Official Agency Stamp applied & forwarded to Landlord!"
                          )
                        }
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white py-2 px-3 text-xs font-bold print:hidden"
                      >
                        <Stamp className="h-4 w-4" />
                        Approve &amp; Apply Official Stamp
                      </button>
                    )}
                    {role === "admin" && agreement.agentApproved && (
                      <a
                        href={buildWhatsAppUrl(
                          agreement.landlordPhone,
                          `Hello ${agreement.landlordName}, ${agency.name} has stamped Tenancy Agreement ${agreement.refCode} for ${agreement.plotName} - House ${agreement.unitNumber} (${agreement.tenantName}). Please tap Approved in your Landlord Portal.`
                        )}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white hover:bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 print:hidden"
                      >
                        <MessageSquare className="h-3 w-3" />
                        Notify Landlord via WhatsApp
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "photos" && (
            <div className="space-y-5">
              {(role === "admin" || role === "caretaker") && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Camera className="h-4 w-4 text-emerald-700" />
                    <h4 className="text-xs font-bold uppercase text-slate-900">
                      Upload Tamper-Proof Condition Photo (Append-Only + SHA-256)
                    </h4>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <select
                      value={photoStage}
                      onChange={(e) =>
                        setPhotoStage(e.target.value as "move_in" | "move_out")
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                    >
                      <option value="move_in">Before Move-In Condition</option>
                      <option value="move_out">Move-Out Condition</option>
                    </select>
                    <input
                      value={photoCaption}
                      onChange={(e) => setPhotoCaption(e.target.value)}
                      placeholder="Room / wall / meter note..."
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-2"
                    />
                    <label className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-2 font-semibold cursor-pointer">
                      <Upload className="h-3.5 w-3.5" />
                      Choose Photo
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoFile}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              )}

              {(["move_in", "move_out"] as const).map((stage) => {
                const list = stage === "move_in" ? moveInPhotos : moveOutPhotos;
                const hasUnlocked = list.some((p) => !p.lockedByTenant);
                return (
                  <div key={stage} className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                      <h4 className="text-sm font-bold text-slate-900">
                        {stage === "move_in" ? "Before Move-In Photos" : "Move-Out Photos"} (
                        {list.length})
                      </h4>
                      {hasUnlocked && role !== "landlord" && (
                        <div className="flex items-center gap-2 flex-wrap">
                          <input
                            value={lockTenantName}
                            onChange={(e) => setLockTenantName(e.target.value)}
                            placeholder="Tenant Name"
                            className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
                          />
                          <input
                            value={lockTenantId}
                            onChange={(e) => setLockTenantId(e.target.value)}
                            placeholder="Tenant National ID"
                            className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
                          />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleLockPhotos(stage)}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white px-3 py-1 text-xs font-semibold"
                          >
                            <Lock className="h-3 w-3" />
                            Tenant Condition Approval &amp; Hard Lock
                          </button>
                        </div>
                      )}
                    </div>

                    {list.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No {stage === "move_in" ? "Move-In" : "Move-Out"} photos logged yet.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {list.map((p) => (
                          <div
                            key={p.id}
                            className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs"
                          >
                            <div className="relative">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={p.imageData}
                                alt={p.caption || p.unitLabel}
                                className="w-full h-44 object-cover"
                              />
                              <div className="absolute bottom-0 inset-x-0 bg-slate-950/80 text-white px-2.5 py-1.5 text-[10px] font-mono">
                                <p className="font-bold truncate">
                                  {p.unitLabel} • {p.stage.toUpperCase()} • {p.uploaderRole}
                                </p>
                                <p className="truncate">
                                  {new Date(p.uploadedAt).toLocaleString()}
                                </p>
                              </div>
                            </div>
                            <div className="p-3 text-xs space-y-1.5">
                              <p className="font-mono text-[10px] text-slate-600 truncate">
                                SHA-256: {p.sha256Hash}
                              </p>
                              {p.caption && <p className="text-slate-700">{p.caption}</p>}
                              <div className="flex items-center justify-between pt-1">
                                {p.lockedByTenant ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-bold">
                                    <ShieldCheck className="h-3 w-3" />
                                    Approved by Tenant &amp; Locked
                                  </span>
                                ) : (
                                  <span className="inline-block rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                                    Unlocked (Pre-Approval)
                                  </span>
                                )}
                                {!p.lockedByTenant && role === "admin" && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeletePhoto(p.id)}
                                    className="inline-flex items-center gap-1 text-red-600 hover:underline text-[11px] font-semibold"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    Delete
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === "offline" && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-4">
              <h4 className="text-sm font-bold text-slate-900">
                Offline Print-and-Pen Signing &amp; Scan Upload
              </h4>
              <p className="text-xs text-slate-600">
                Print or download the A4 PDF for physical pen signing with the tenant, then
                upload the signed photo or PDF scan below to route it for Landlord and Agency
                stamping.
              </p>
              {role !== "landlord" && (
                <label className="inline-flex items-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 text-xs font-semibold cursor-pointer">
                  <Upload className="h-4 w-4" />
                  Upload Signed Photo / PDF Scan
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={handleOfflineScanUpload}
                    className="hidden"
                  />
                </label>
              )}
              {agreement.offlineScanData && (
                <div className="rounded-xl border border-emerald-200 bg-white p-3 space-y-2">
                  <p className="text-xs font-bold text-emerald-800">
                    Uploaded Scan: {agreement.offlineScanName}
                  </p>
                  {agreement.offlineScanData.startsWith("data:image/") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={agreement.offlineScanData}
                      alt="Offline signed scan"
                      className="max-h-72 rounded border border-slate-200 object-contain"
                    />
                  ) : (
                    <a
                      href={agreement.offlineScanData}
                      download={agreement.offlineScanName}
                      className="text-xs font-semibold text-emerald-700 underline"
                    >
                      Download Uploaded PDF Scan ({agreement.offlineScanName})
                    </a>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
