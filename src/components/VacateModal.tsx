"use client";

import React, { useState } from "react";
import { CheckCircle2, Copy, Download, MessageSquare, X } from "lucide-react";
import type { AgencyRecord, TenantRecord } from "@/lib/types";
import { AgencyStamp } from "./AgencyStamp";
import {
  buildVacateAckMessage,
  buildWhatsAppUrl,
  formatReadableDate,
  getDefaultNextMonthFifth,
} from "@/lib/messages";
import { generateVacatePdfBytes } from "@/lib/pdf-generator";
import { safeFetchJson } from "@/lib/safe-fetch";

interface VacateModalProps {
  agency: AgencyRecord;
  tenant: TenantRecord;
  role: "admin" | "caretaker";
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function VacateModal({
  agency,
  tenant,
  role,
  onClose,
  onSaved,
}: VacateModalProps) {
  const [channel, setChannel] = useState(
    tenant.vacateChannel || "Message (WhatsApp/SMS)"
  );
  const [vacateDate, setVacateDate] = useState(
    tenant.vacateDate || getDefaultNextMonthFifth()
  );
  const [notes, setNotes] = useState(tenant.vacateNotes || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [savedTenant, setSavedTenant] = useState<TenantRecord | null>(
    tenant.vacateStatus !== "none" ? tenant : null
  );

  const ackMsg = buildVacateAckMessage({
    agency,
    tenant: savedTenant || tenant,
    vacateDateFormatted: formatReadableDate(vacateDate),
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const res = await safeFetchJson<{ tenant: TenantRecord }>("/api/tenants", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: tenant.id,
        action: "log-vacate-notice",
        role,
        vacateChannel: channel,
        vacateDate,
        vacateNotes: notes,
      }),
    });
    setBusy(false);
    if (!res.ok || !res.data?.tenant) {
      setError(res.error || "Could not log vacate notice.");
      return;
    }
    setSavedTenant(res.data.tenant);
    await onSaved();
  }

  async function handleDownloadPdf() {
    const target = savedTenant || {
      ...tenant,
      vacateDate,
      vacateChannel: channel,
      vacateLoggedBy: role === "caretaker" ? "Caretaker" : "Admin",
      vacateNotes: notes,
      vacateStatus: "notice_logged",
    };
    const bytes = await generateVacatePdfBytes(agency, target);
    const blob = new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `VACATE-${tenant.unitNumber}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="fixed inset-0 z-[9999] bg-slate-900/70 backdrop-blur-xs overflow-y-auto p-3 sm:p-6">
      <div className="mx-auto max-w-xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden my-4">
        <div className="sticky top-0 z-20 bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              Vacate / Give Notice — {tenant.plotName} ({tenant.unitNumber})
            </h3>
            <p className="text-xs text-slate-500">
              Tenant: {tenant.fullName} • Logged By: {role === "caretaker" ? "Caretaker" : "Admin"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-100 hover:bg-slate-200 p-1.5 text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Notice Received Via
                </label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2 bg-white"
                >
                  <option value="Message (WhatsApp/SMS)">Message (WhatsApp/SMS)</option>
                  <option value="Phone Call">Phone Call</option>
                  <option value="In-Person">In-Person</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Expected Vacate Date (Latest by 2:00 PM)
                </label>
                <input
                  type="date"
                  required
                  value={vacateDate}
                  onChange={(e) => setVacateDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-2"
                />
              </div>
            </div>

            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-amber-900">
              <strong>Mandatory Cutoff Rule:</strong> Keys &amp; move-out inspection latest by{" "}
              <strong>2:00 PM (14:00 EAT)</strong> on {formatReadableDate(vacateDate)}.
              Security deposit (KSh {tenant.depositAmount.toLocaleString()}) processed within
              30 days after vacating &amp; clearance.
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Optional Notes (Key handover / Move-Out photo reminder)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Tenant called directly; Caretaker scheduled Move-Out photos before 2:00 PM"
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white py-2.5 px-4 font-bold text-xs"
            >
              <CheckCircle2 className="h-4 w-4" />
              {busy
                ? "Saving Vacate Notice..."
                : savedTenant
                ? "Update Vacate Notice Record"
                : "Save Vacate Notice & Generate Acknowledgment"}
            </button>
          </form>

          {/* Auto-generated official WhatsApp / Copy acknowledgment message */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
            <p className="text-xs font-bold text-emerald-950">
              Official Vacate Acknowledgment Message (Ready to Send)
            </p>
            <p className="text-xs text-slate-800 bg-white rounded-lg border border-emerald-200 p-3 leading-relaxed">
              {ackMsg}
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href={buildWhatsAppUrl(tenant.phone, ackMsg)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 text-xs font-semibold"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Send Notice Confirmation via WhatsApp
              </a>
              <button
                type="button"
                onClick={() => navigator.clipboard.writeText(ackMsg)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy Message
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Vacate PDF
              </button>
            </div>
          </div>

          {savedTenant && (
            <AgencyStamp
              agency={agency}
              refCode={`VAC-${tenant.unitNumber}`}
              timestamp={savedTenant.vacateLoggedAt}
              approved
              compact
            />
          )}
        </div>
      </div>
    </div>
  );
}
