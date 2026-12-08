"use client";

import React, { useState } from "react";
import { CheckCircle2, Smartphone, Sparkles } from "lucide-react";
import type { AgencyRecord } from "@/lib/types";
import { TILL_NAME, TILL_NUMBER } from "@/lib/types";
import { safeFetchJson } from "@/lib/safe-fetch";

interface SubscriptionLockPanelProps {
  agency: AgencyRecord & {
    billing?: {
      effectiveStatus: string;
      daysRemaining: number;
      isWriteLocked: boolean;
      maxUnits: number;
      planLabel: string;
    };
  };
  onRenewed: () => Promise<void>;
  forceExpanded?: boolean;
}

export function SubscriptionLockPanel({
  agency,
  onRenewed,
  forceExpanded = false,
}: SubscriptionLockPanelProps) {
  const [smsText, setSmsText] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const isLocked = Boolean(agency.billing?.isWriteLocked);
  const daysLeft = agency.billing?.daysRemaining ?? 30;
  const status = agency.billing?.effectiveStatus ?? "trial";

  async function handleVerifyAutoRenew(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setFeedback("");

    const res = await safeFetchJson<{ message?: string }>("/api/platform/renew-claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rawSms: smsText }),
    });
    setBusy(false);

    if (!res.ok) {
      setError(res.error || "Could not verify M-Pesa SMS.");
      return;
    }

    setFeedback(res.data?.message || "Subscription renewal submitted.");
    setSmsText("");
    await onRenewed();
  }

  async function handleStkPush() {
    setBusy(true);
    setError("");
    const res = await safeFetchJson<{ instructions?: string }>("/api/platform/stk-push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: agency.phone, amount: agency.monthlyFee }),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || "Payment prompt unavailable.");
      return;
    }
    setFeedback(
      res.data?.instructions ||
        `Pay via M-Pesa Buy Goods — Till Number: ${TILL_NUMBER} (Till Name: ${TILL_NAME}).`
    );
  }

  if (!isLocked && !forceExpanded) {
    if (agency.isPrimary) return null;
    if (status === "trial" || status === "grace") {
      return (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-sky-950">
            <Sparkles className="h-4 w-4 text-sky-600 shrink-0" />
            <span>
              <strong>1-Month Free Trial:</strong> {daysLeft} days remaining — Renew anytime
              via M-Pesa Buy Goods Till <strong>{TILL_NUMBER}</strong> ({TILL_NAME}).
            </span>
          </div>
        </div>
      );
    }
    return null;
  }

  return (
    <div
      className={`rounded-2xl border p-5 space-y-4 ${
        isLocked ? "border-red-300 bg-red-50/70" : "border-slate-200 bg-white"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span
            className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
              isLocked ? "bg-red-100 text-red-800" : "bg-emerald-100 text-emerald-800"
            }`}
          >
            {isLocked ? "Subscription Expired — Write Actions Locked" : `Plan: ${agency.plan.toUpperCase()} (${status})`}
          </span>
          <h3 className="mt-2 text-base font-bold text-slate-900">
            {isLocked
              ? "Renew Your Monthly Subscription to Unlock Edits"
              : "Agency Subscription & Auto-Renewal"}
          </h3>
          <p className="mt-1 text-xs sm:text-sm text-slate-700">
            Pay via <strong>M-Pesa Buy Goods — Till Number: {TILL_NUMBER}</strong> (Till
            Name: <strong>{TILL_NAME}</strong>), then send/paste your M-Pesa confirmation
            code below to activate/renew for 30 days.
          </p>
        </div>
        <div className="rounded-xl bg-white border border-slate-200 px-4 py-2.5 text-right shrink-0">
          <p className="text-[11px] text-slate-500">Monthly Fee ({agency.plan})</p>
          <p className="text-lg font-extrabold tabular-nums text-emerald-700">
            KSh {Number(agency.monthlyFee || 1500).toLocaleString()}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={handleStkPush}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800"
        >
          <Smartphone className="h-3.5 w-3.5 text-emerald-700" />
          View / Trigger M-Pesa Prompt
        </button>
      </div>

      {feedback && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-medium text-emerald-900">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-lg bg-red-100 border border-red-300 px-3 py-2 text-xs font-medium text-red-900">
          {error}
        </div>
      )}

      <form onSubmit={handleVerifyAutoRenew} className="space-y-2.5">
        <label className="block text-xs font-bold text-slate-800">
          Paste M-Pesa Confirmation SMS (Till {TILL_NUMBER} — {TILL_NAME})
        </label>
        <textarea
          rows={3}
          value={smsText}
          onChange={(e) => setSmsText(e.target.value)}
          placeholder={`e.g. UBJ8K2M9Q1 Confirmed. Ksh${agency.monthlyFee}.00 paid to BEAVON ATAMBO (9597373)...`}
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
        />
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white px-4 py-2 text-xs font-bold"
        >
          <CheckCircle2 className="h-4 w-4" />
          {busy ? "Verifying Code..." : "Verify & Auto-Renew"}
        </button>
      </form>
    </div>
  );
}
