"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  KeyRound,
  RefreshCw,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { safeFetchJson } from "@/lib/safe-fetch";
import { TILL_NAME, TILL_NUMBER } from "@/lib/types";

interface PlatformAgencyRow {
  id: string;
  name: string;
  owner: string;
  email: string;
  phone: string;
  plan: string;
  status: string;
  isPrimary: boolean;
  trial_ends_at: string;
  current_period_end: string | null;
  fee: number;
  unit_count: number;
  effectiveBilling: {
    effectiveStatus: string;
    daysRemaining: number;
    maxUnits: number;
  };
}

interface RenewalClaimRow {
  id: string;
  agencyId: string;
  agencyName: string;
  txnCode: string;
  amount: number;
  plan: string;
  rawSms: string;
  status: string;
  createdAt: string;
}

interface TillReceiptRow {
  id: string;
  txnCode: string;
  amount: number;
  senderPhone: string;
  senderName: string;
  redeemed: boolean;
  receivedAt: string;
}

export default function PlatformOwnerPage() {
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [agencies, setAgencies] = useState<PlatformAgencyRow[]>([]);
  const [claims, setClaims] = useState<RenewalClaimRow[]>([]);
  const [receipts, setReceipts] = useState<TillReceiptRow[]>([]);
  const [webhookKey, setWebhookKey] = useState("");
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    const res = await safeFetchJson<{
      agencies: PlatformAgencyRow[];
      renewalClaims: RenewalClaimRow[];
      tillReceipts: TillReceiptRow[];
      platformWebhookKey: string;
    }>("/api/platform");

    if (res.status === 403 || res.status === 401) {
      setForbidden(true);
      setLoading(false);
      return;
    }

    if (!res.ok || !res.data) {
      setError(res.error || "Failed to load platform billing dashboard.");
      setLoading(false);
      return;
    }

    setAgencies(res.data.agencies || []);
    setClaims(res.data.renewalClaims || []);
    setReceipts(res.data.tillReceipts || []);
    setWebhookKey(res.data.platformWebhookKey || "");
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function runAction(payload: Record<string, unknown>) {
    setNotice("");
    setError("");
    const res = await safeFetchJson<{ message?: string; platformWebhookKey?: string }>(
      "/api/platform",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    );
    if (!res.ok) {
      setError(res.error || "Action failed.");
      return;
    }
    if (res.data?.platformWebhookKey) setWebhookKey(res.data.platformWebhookKey);
    if (res.data?.message) setNotice(res.data.message);
    await loadData();
  }

  function copySignupLink() {
    const url = `${window.location.origin}/register`;
    navigator.clipboard.writeText(url);
    setNotice(`Copied agent signup link: ${url}`);
  }

  function shareWhatsAppInvite() {
    const signupUrl = `${window.location.origin}/register`;
    const msg = `Manage your rental plots, tenants, M-Pesa rent receipts, digital tenancy agreements & caretaker photos in your own 100% private white-label workspace! Start your 1-month (30-day) free trial here: ${signupUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
  }

  if (forbidden) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-4">
          <ShieldAlert className="h-10 w-10 text-amber-600 mx-auto" />
          <h1 className="text-lg font-bold text-slate-900">
            Platform Owner Access Restricted
          </h1>
          <p className="text-sm text-slate-600">
            This billing console is strictly restricted to the primary Platform Owner.
            Subscribing agency data remains 100% private and isolated.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 text-white px-4 py-2 text-sm font-semibold hover:bg-emerald-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Return to Your Workspace
          </Link>
        </div>
      </div>
    );
  }

  const pendingClaims = claims.filter((c) => c.status === "pending");

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-12">
      <header className="sticky top-0 z-40 bg-white border-b border-slate-200 px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Ambua Workspace
          </Link>
          <div className="truncate">
            <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              Platform Owner Billing &amp; Subscriptions
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={copySignupLink}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800"
          >
            <Copy className="h-3.5 w-3.5" />
            Copy Agent Signup Link
          </button>
          <button
            type="button"
            onClick={shareWhatsAppInvite}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Share2 className="h-3.5 w-3.5" />
            Share via WhatsApp
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 py-6 space-y-6">
        {/* Strict Privacy Enforcement Banner */}
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-emerald-950">
            <p className="font-bold">Strict Privacy Boundary Active</p>
            <p className="mt-0.5 text-emerald-900">
              Platform Owner view displays ONLY subscription metadata and integer unit counts
              for plan enforcement. Cross-agency workspace switching is disabled, and
              external agencies&apos; plots, tenants, payments, photos, and keys cannot be
              accessed here.
            </p>
          </div>
        </div>

        {notice && (
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm text-emerald-900">
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-900">
            {error}
          </div>
        )}

        {/* Till 9597373 & Android SMS Forwarder Webhook Config */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Smartphone className="h-4 w-4 text-emerald-700" />
              <h2 className="text-sm font-bold text-slate-900">
                Safaricom M-Pesa Buy Goods Till Configuration
              </h2>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 rounded-lg p-3 border border-slate-200">
              <div>
                <span className="text-slate-500">Till Number</span>
                <p className="font-mono text-base font-bold text-emerald-700">{TILL_NUMBER}</p>
              </div>
              <div>
                <span className="text-slate-500">Till Name</span>
                <p className="text-base font-bold text-slate-900">{TILL_NAME}</p>
              </div>
            </div>
            <p className="text-xs text-slate-600">
              Connect an Android SMS Forwarder app on your Till notification phone to POST
              M-Pesa confirmation messages directly to your Platform Webhook URL for instant
              hands-free subscription renewals.
            </p>
          </div>

          <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-emerald-700" />
                <h2 className="text-sm font-bold text-slate-900">
                  Till SMS Forwarder Webhook URL &amp; Key
                </h2>
              </div>
              <button
                type="button"
                onClick={() => runAction({ action: "regenerate-webhook-key" })}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                <RefreshCw className="h-3 w-3" />
                Rotate Key
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                <code className="truncate font-mono text-slate-800">
                  {origin ? `${origin}/api/platform/till-sms` : "/api/platform/till-sms"}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(`${origin}/api/platform/till-sms`);
                    setNotice("Webhook URL copied.");
                  }}
                  className="text-emerald-700 font-semibold shrink-0"
                >
                  Copy
                </button>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                <code className="truncate font-mono text-slate-800">
                  x-platform-key: {webhookKey || "Loading..."}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(webhookKey);
                    setNotice("Platform Webhook Key copied.");
                  }}
                  className="text-emerald-700 font-semibold shrink-0"
                >
                  Copy Key
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Pending Renewal Claims */}
        <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Pending Subscription Renewal Claims ({pendingClaims.length})
            </h2>
          </div>
          {pendingClaims.length === 0 ? (
            <p className="text-xs text-slate-500">
              No pending manual renewal claims right now.
            </p>
          ) : (
            <div className="space-y-2">
              {pendingClaims.map((claim) => (
                <div
                  key={claim.id}
                  className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-slate-900">
                      {claim.agencyName} • Code:{" "}
                      <span className="font-mono text-emerald-800">{claim.txnCode}</span> • KSh{" "}
                      {claim.amount.toLocaleString()} ({claim.plan})
                    </p>
                    <p className="text-slate-600 line-clamp-2">{claim.rawSms}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        runAction({ action: "approve-claim", claimId: claim.id })
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 text-xs font-semibold"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Confirm &amp; Renew 30 Days
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        runAction({ action: "reject-claim", claimId: claim.id })
                      }
                      className="rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 px-2.5 py-1.5 text-xs font-semibold"
                    >
                      Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Registered Agencies Table (Billing & Unit Counts Only) */}
        <section className="rounded-xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Registered Agencies ({agencies.length})
            </h2>
            <button
              type="button"
              onClick={loadData}
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              Refresh
            </button>
          </div>
          {loading ? (
            <div className="p-6 text-sm text-slate-500">Loading billing data...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Agency</th>
                    <th className="px-4 py-3 font-semibold">Owner &amp; Contact</th>
                    <th className="px-4 py-3 font-semibold">Plan</th>
                    <th className="px-4 py-3 font-semibold">Units</th>
                    <th className="px-4 py-3 font-semibold">Fee</th>
                    <th className="px-4 py-3 font-semibold">Status &amp; Renewal</th>
                    <th className="px-4 py-3 font-semibold text-right">Billing Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {agencies.map((ag) => (
                    <tr key={ag.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {ag.name}
                        {ag.isPrimary && (
                          <span className="ml-2 rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-bold">
                            PRIMARY
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <p className="font-medium text-slate-800">{ag.owner}</p>
                        <p>{ag.phone} • {ag.email}</p>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={ag.plan}
                          disabled={ag.isPrimary}
                          onChange={(e) =>
                            runAction({
                              action: "update-plan",
                              agencyId: ag.id,
                              plan: e.target.value,
                            })
                          }
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                        >
                          <option value="starter">Starter (30)</option>
                          <option value="growth">Growth (100)</option>
                          <option value="pro">Pro (Unlimited)</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 tabular-nums font-semibold">
                        {ag.unit_count} / {ag.effectiveBilling.maxUnits > 10000 ? "∞" : ag.effectiveBilling.maxUnits}
                      </td>
                      <td className="px-4 py-3 tabular-nums font-semibold">
                        KSh {ag.fee.toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                            ag.effectiveBilling.effectiveStatus === "active"
                              ? "bg-emerald-100 text-emerald-800"
                              : ag.effectiveBilling.effectiveStatus === "trial"
                              ? "bg-sky-100 text-sky-800"
                              : ag.effectiveBilling.effectiveStatus === "grace"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-red-100 text-red-800"
                          }`}
                        >
                          {ag.effectiveBilling.effectiveStatus}
                        </span>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {ag.effectiveBilling.daysRemaining}d remaining
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {!ag.isPrimary && (
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                runAction({ action: "extend-trial-30", agencyId: ag.id })
                              }
                              className="rounded-md border border-slate-300 bg-white hover:bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700"
                            >
                              +30-day trial
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                runAction({ action: "renew-30-days", agencyId: ag.id })
                              }
                              className="rounded-md bg-emerald-700 hover:bg-emerald-800 px-2 py-1 text-[11px] font-semibold text-white"
                            >
                              Renew 30d
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                runAction({
                                  action: "set-status",
                                  agencyId: ag.id,
                                  status:
                                    ag.effectiveBilling.effectiveStatus === "expired"
                                      ? "active"
                                      : "expired",
                                })
                              }
                              className="rounded-md border border-slate-300 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              {ag.effectiveBilling.effectiveStatus === "expired"
                                ? "Activate"
                                : "Lock"}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Till 9597373 Received SMS Log */}
        <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">
            Recent Till {TILL_NUMBER} Receipts ({receipts.length})
          </h2>
          {receipts.length === 0 ? (
            <p className="text-xs text-slate-500">
              Till receipts forwarded from your Android SMS Forwarder app will appear here.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {receipts.map((r) => (
                <div
                  key={r.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-slate-900">{r.txnCode}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        r.redeemed
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {r.redeemed ? "REDEEMED" : "AVAILABLE"}
                    </span>
                  </div>
                  <p className="font-semibold text-emerald-700">
                    KSh {r.amount.toLocaleString()}
                  </p>
                  <p className="text-slate-500">
                    {r.senderName || r.senderPhone || "M-Pesa Till 9597373"}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
