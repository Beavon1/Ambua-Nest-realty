"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck, Building2, CheckCircle2, Sparkles, ArrowRight } from "lucide-react";
import { SUBSCRIPTION_PLANS, TILL_NAME, TILL_NUMBER, type PlanKey } from "@/lib/types";
import { safeFetchJson } from "@/lib/safe-fetch";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [managerName, setManagerName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [location, setLocation] = useState("Eldoret");
  const [plan, setPlan] = useState<PlanKey>("starter");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");

    const res = await safeFetchJson("/api/agencies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        managerName,
        phone,
        email,
        location,
        plan,
        password,
      }),
    });

    if (!res.ok) {
      setError(res.error || "Could not create agency workspace.");
      setSubmitting(false);
      return;
    }

    router.push("/");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Trial Hero Banner */}
        <div className="rounded-2xl bg-slate-900 text-white p-6 md:p-8 shadow-sm border border-slate-800">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-3 py-1 text-xs font-semibold text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            White-Label Property Management SaaS
          </div>
          <h1 className="mt-3 text-2xl md:text-3xl font-bold tracking-tight">
            Start Your 1-Month (30-Day) Free Trial — No Upfront Payment Required
          </h1>
          <p className="mt-2 text-sm text-slate-300 max-w-2xl">
            Launch your own branded agency workspace with custom logos, official digital stamps,
            M-Pesa SMS auto-matching, Tenant Sign-Only links, Caretaker House Photos, Vacate
            Notices, and A4 PDF agreements.
          </p>

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(Object.keys(SUBSCRIPTION_PLANS) as PlanKey[]).map((key) => {
              const tier = SUBSCRIPTION_PLANS[key];
              const selected = plan === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPlan(key)}
                  className={`text-left rounded-xl p-3.5 border transition ${
                    selected
                      ? "bg-emerald-600/20 border-emerald-400 ring-1 ring-emerald-400"
                      : "bg-slate-800/70 border-slate-700 hover:border-slate-500"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-white">{tier.name}</span>
                    {selected && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}
                  </div>
                  <p className="mt-1 text-lg font-bold tabular-nums text-emerald-300">
                    KSh {tier.monthlyFee.toLocaleString()}
                    <span className="text-xs font-normal text-slate-300">/month</span>
                  </p>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {tier.maxUnits > 10000 ? "Unlimited active units" : `Up to ${tier.maxUnits} active units`}
                  </p>
                  <p className="text-[11px] text-emerald-200/90 mt-1">
                    First 30 days KSh 0 (Free)
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Strict Privacy & Data Isolation Notice */}
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
          <div className="text-sm text-emerald-950">
            <p className="font-bold">100% Private &amp; Isolated Agency Workspace</p>
            <p className="mt-1 text-emerald-900">
              Strict Privacy &amp; Data Isolation: Your agency&apos;s plots, tenants, rent
              payments, agreements, and photos are completely private to your account. Even
              the platform developer cannot access or view your operational records.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <form
            onSubmit={handleSubmit}
            className="md:col-span-2 rounded-2xl bg-white p-6 border border-slate-200 shadow-xs space-y-4"
          >
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Building2 className="h-5 w-5 text-emerald-700" />
              <h2 className="text-lg font-semibold text-slate-900">
                Create Your Agency Workspace
              </h2>
            </div>

            {error && (
              <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-800">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Agency / Company Name *
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Rift Valley Homes Ltd"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Manager / Owner Name *
                </label>
                <input
                  required
                  value={managerName}
                  onChange={(e) => setManagerName(e.target.value)}
                  placeholder="e.g. Jane Wanjiku"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Phone Number *
                </label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. 0712345678"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Town / Location *
                </label>
                <input
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Eldoret / Nakuru"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Work Email *
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="agent@youragency.co.ke"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Workspace Password (min 6 chars) *
                </label>
                <input
                  required
                  type="password"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a secure password"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold py-2.5 px-4 text-sm transition"
            >
              {submitting ? "Creating Isolated Workspace..." : "Start 30-Day Free Trial"}
              <ArrowRight className="h-4 w-4" />
            </button>

            <p className="text-center text-xs text-slate-600">
              Already registered?{" "}
              <Link href="/login" className="font-semibold text-emerald-700 hover:underline">
                Log in to your agency workspace
              </Link>
            </p>
          </form>

          <div className="rounded-2xl bg-white p-5 border border-slate-200 shadow-xs space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">
              Subscription Renewal Info (After 30-Day Trial)
            </h3>
            <p className="text-xs text-slate-600">
              After your 1-month free trial ends, renew seamlessly in seconds via Safaricom
              M-Pesa Buy Goods:
            </p>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1 text-xs">
              <p className="font-semibold text-slate-900">Safaricom M-Pesa Buy Goods</p>
              <p>
                Till Number: <span className="font-mono font-bold text-emerald-700">{TILL_NUMBER}</span>
              </p>
              <p>
                Till Name: <span className="font-semibold text-slate-900">{TILL_NAME}</span>
              </p>
              <p className="text-slate-600 pt-1">
                Paste your M-Pesa SMS inside your Subscription tab to auto-renew for 30 days.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
