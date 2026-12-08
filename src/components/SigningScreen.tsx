"use client";

import React, { useState } from "react";
import { CheckCircle2, Lock, ShieldCheck, X } from "lucide-react";
import type { AgreementPhotoRecord, AgreementRecord } from "@/lib/types";
import { SignaturePad } from "./SignaturePad";
import { formatKsh } from "@/lib/messages";
import { safeFetchJson } from "@/lib/safe-fetch";

interface SigningScreenProps {
  agreement: AgreementRecord;
  photos: AgreementPhotoRecord[];
  agencyBranding: {
    name: string;
    tagline: string;
    location: string;
    phone: string;
    logoData: string;
  };
  isStandaloneLink?: boolean;
  onClose?: () => void;
  onSigned: () => Promise<void>;
}

export function SigningScreen({
  agreement,
  photos,
  agencyBranding,
  isStandaloneLink = true,
  onClose,
  onSigned,
}: SigningScreenProps) {
  const [nationalId, setNationalId] = useState(agreement.tenantNationalId || "");
  const [signatureData, setSignatureData] = useState(agreement.tenantSignatureData || "");
  const [agreed, setAgreed] = useState(agreement.tenantAgreed);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError("");

    if (!agreed) {
      setError("Please check the mandatory agreement confirmation box.");
      return;
    }
    if (!nationalId.trim() && !signatureData.trim()) {
      setError("Please provide EITHER your National ID / Passport Number OR a drawn signature.");
      return;
    }

    setSubmitting(true);
    const res = await safeFetchJson("/api/agreements", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "tenant-sign",
        refCode: agreement.refCode,
        tenantNationalId: nationalId.trim(),
        tenantSignatureData: signatureData,
        tenantAgreed: agreed,
      }),
    });
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || "Could not submit your signature.");
      return;
    }

    setSuccess(true);
    await onSigned();
  }

  return (
    <div className="fixed inset-0 z-[9999] bg-slate-100 overflow-y-auto p-3 sm:p-6">
      <div className="mx-auto max-w-2xl rounded-2xl bg-white border border-slate-200 shadow-lg overflow-hidden">
        <div className="sticky top-0 z-20 bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider text-emerald-300 font-semibold">
              {isStandaloneLink ? "Tenant Sign-Only Mode" : "In-Person Device Signing Mode"} •{" "}
              {agreement.refCode}
            </p>
            <h1 className="text-sm sm:text-base font-bold truncate">
              {agencyBranding.name} — Tenancy Agreement
            </h1>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-slate-800 hover:bg-slate-700 px-2.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1"
            >
              <X className="h-4 w-4" />
              Close
            </button>
          )}
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {success || agreement.tenantAgreed ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-center space-y-2">
              <CheckCircle2 className="h-10 w-10 text-emerald-600 mx-auto" />
              <h2 className="text-base font-bold text-emerald-950">
                Tenancy Agreement Signed &amp; Submitted
              </h2>
              <p className="text-xs text-emerald-900">
                Thank you, {agreement.tenantName}. Your signature/National ID and Before
                Move-In condition photos are now permanently locked and forwarded to{" "}
                {agencyBranding.name} for Agency Stamping and Landlord Approval.
              </p>
            </div>
          ) : null}

          {/* Read-Only Agreement Summary */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:text-sm space-y-2">
            <p className="font-bold text-slate-900">
              REPUBLIC OF KENYA — STANDARD RESIDENTIAL LEASE FRAMEWORK
            </p>
            <p>
              <strong>Landlord:</strong> {agreement.landlordName}
            </p>
            <p>
              <strong>Tenant:</strong> {agreement.tenantName} ({agreement.tenantPhone})
            </p>
            <p>
              <strong>Property:</strong> {agreement.plotName} — House {agreement.unitNumber} (
              {agreement.unitType}) • {agreement.location}
            </p>
            <p>
              <strong>Monthly Rent:</strong> {formatKsh(agreement.monthlyRent)} (Due on/before
              5th; penalty after 10th; KSh 1,000 unlock fee on breach)
            </p>
            <p>
              <strong>Security Deposit:</strong> {formatKsh(agreement.depositAmount)} (Refundable
              within 30 days after vacating &amp; clearance)
            </p>
            <p>
              <strong>Utilities:</strong> Water ({agreement.waterType}) • Power (
              {agreement.powerType})
            </p>
            <p>
              <strong>Payment Account:</strong> {agreement.paybillDetails}
            </p>
          </div>

          {/* Condition Photos */}
          {photos.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-emerald-700" />
                Unit Condition Photos ({photos.length})
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {photos.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-slate-200 overflow-hidden bg-white"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.imageData}
                      alt={p.caption || p.unitLabel}
                      className="w-full h-36 object-cover"
                    />
                    <div className="p-2.5 text-[11px] space-y-0.5">
                      <p className="font-semibold text-slate-900">
                        {p.stage === "move_out" ? "Move-Out" : "Before Move-In"} •{" "}
                        {new Date(p.uploadedAt).toLocaleString()}
                      </p>
                      <p className="font-mono text-[10px] text-slate-500 truncate">
                        SHA-256: {p.sha256Hash}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!agreement.tenantAgreed && (
            <form onSubmit={handleSubmit} className="space-y-4 border-t border-slate-200 pt-4">
              {error && (
                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800">
                  {error}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  National ID / Passport Number (Required if not drawing signature)
                </label>
                <input
                  value={nationalId}
                  onChange={(e) => setNationalId(e.target.value)}
                  placeholder="e.g. 34109201"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:ring-2 focus:ring-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  Draw Signature (Optional if National ID is entered above)
                </label>
                <SignaturePad value={signatureData} onChange={setSignatureData} />
              </div>

              <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-emerald-700"
                />
                <span>
                  I have read and agree to all terms and condition photos of this agreement (
                  <ShieldCheck className="inline h-3.5 w-3.5 text-emerald-700" /> submitting will
                  lock Before Move-In photos permanently).
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-bold py-3 px-4 text-sm transition"
              >
                {submitting ? "Submitting Signature..." : "Sign & Submit Agreement"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
