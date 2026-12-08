"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck, Lock, LogIn, Sparkles } from "lucide-react";
import { TILL_NAME, TILL_NUMBER } from "@/lib/types";
import { safeFetchJson } from "@/lib/safe-fetch";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");

    const res = await safeFetchJson("/api/agencies/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });

    if (!res.ok) {
      setError(res.error || "Invalid email or password.");
      setSubmitting(false);
      return;
    }

    router.push("/");
    router.refresh();
  }

  async function handlePrimaryDirect() {
    if (submitting) return;
    setSubmitting(true);
    setError("");
    const res = await safeFetchJson("/api/agencies/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "primary-direct" }),
    });
    if (!res.ok) {
      setError(res.error || "Could not open primary workspace.");
      setSubmitting(false);
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg space-y-5">
        <div className="text-center">
          <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-700 text-white font-bold text-lg shadow-xs">
            A
          </div>
          <h1 className="mt-3 text-2xl font-bold text-slate-900">
            Agency Workspace Sign In
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Access your private property management portal
          </p>
        </div>

        {/* Strict Privacy & Data Isolation Notice */}
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-emerald-950">
            <p className="font-bold">100% Private &amp; Isolated Agency Workspace</p>
            <p className="mt-1 text-emerald-900">
              Strict Privacy &amp; Data Isolation: Your agency&apos;s plots, tenants, rent
              payments, agreements, and photos are completely private to your account. Even
              the platform developer cannot access or view your operational records.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleLogin}
          className="rounded-2xl bg-white p-6 border border-slate-200 shadow-xs space-y-4"
        >
          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-800">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Agency Email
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
              Password
            </label>
            <input
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-semibold py-2.5 px-4 text-sm transition"
          >
            <LogIn className="h-4 w-4" />
            {submitting ? "Signing In..." : "Sign In to Workspace"}
          </button>

          <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
            <button
              type="button"
              onClick={handlePrimaryDirect}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 font-medium py-2 px-3 text-xs transition"
            >
              <Lock className="h-3.5 w-3.5 text-emerald-700" />
              Platform Owner Direct Access (Ambua Nest Realty)
            </button>
          </div>
        </form>

        <div className="rounded-xl bg-white border border-slate-200 p-4 text-xs text-slate-600 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-800 inline-flex items-center gap-1">
              <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
              New Agency?
            </span>
            <Link href="/register" className="font-semibold text-emerald-700 hover:underline">
              Start 1-Month (30-Day) Free Trial →
            </Link>
          </div>
          <p>
            Subscription renewals: Pay via M-Pesa Buy Goods — Till Number:{" "}
            <strong className="text-slate-900">{TILL_NUMBER}</strong> (Till Name:{" "}
            <strong className="text-slate-900">{TILL_NAME}</strong>).
          </p>
        </div>
      </div>
    </div>
  );
}
