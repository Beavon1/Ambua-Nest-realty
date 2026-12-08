"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { POWERED_BY } from "@/lib/brand";

type AgencyRow = {
  id: number;
  name: string;
  code: string;
  billingEmail: string;
  billingPhone: string;
  state: "trial" | "active" | "expired" | "suspended";
  trialEndsAt: string;
  paidUntil: string | null;
  unitCount: number;
  monthlyFee: number;
  createdAt: string;
};
type PayRow = {
  id: number;
  channel: string;
  txCode: string;
  amount: number;
  payerName: string;
  payerPhone: string;
  smsDate: string;
  status: string;
  monthsCredited: number;
  agencyId: number | null;
  agencyName: string;
  createdAt: string;
};

const kes = (n: number) => "KES " + Math.round(n).toLocaleString("en-KE");
const d = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-KE") : "—");

const badge: Record<string, string> = {
  trial: "bg-amber-50 text-amber-800",
  active: "bg-emerald-50 text-emerald-800",
  expired: "bg-red-50 text-red-700",
  suspended: "bg-slate-200 text-slate-700",
  applied: "bg-emerald-50 text-emerald-800",
  partial: "bg-amber-50 text-amber-800",
  unmatched: "bg-red-50 text-red-700",
};

async function call<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? "Request failed");
  return data as T;
}

export default function PlatformClient() {
  const [agencies, setAgencies] = useState<AgencyRow[]>([]);
  const [payments, setPayments] = useState<PayRow[]>([]);
  const [msg, setMsg] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const lock = useRef(false);

  const load = useCallback(async () => {
    const [a, p] = await Promise.all([
      call<{ agencies: AgencyRow[] }>("/api/platform/agencies"),
      call<{ payments: PayRow[] }>("/api/platform/payments"),
    ]);
    setAgencies(a.agencies);
    setPayments(p.payments);
  }, []);

  useEffect(() => {
    void load().catch(() => {
      window.location.href = "/login";
    });
  }, [load]);

  async function act(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setIsSubmitting(true);
    setMsg("");
    try {
      await fn();
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      lock.current = false;
      setIsSubmitting(false);
    }
  }

  const patch = (id: number, action: string, days?: number) =>
    act(async () => {
      await call("/api/platform/agencies", { method: "PATCH", body: JSON.stringify({ id, action, days }) });
    });

  const assign = (paymentId: number, agencyId: number) =>
    act(async () => {
      const r = await call<{ monthsCredited: number; monthlyFee: number }>("/api/platform/payments", {
        method: "POST",
        body: JSON.stringify({ paymentId, agencyId }),
      });
      setMsg(
        r.monthsCredited
          ? `Credited ${r.monthsCredited} month(s).`
          : `Recorded, but below the monthly fee (${kes(r.monthlyFee)}). No days added.`,
      );
    });

  async function logout() {
    await call("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const totalUnits = agencies.reduce((s, a) => s + a.unitCount, 0);
  const mrr = agencies.filter((a) => a.state === "active").reduce((s, a) => s + a.monthlyFee, 0);
  const unmatched = payments.filter((p) => p.status === "unmatched");

  return (
    <div className="min-h-screen">
      <header className="flex h-12 items-center justify-between border-b border-slate-200 bg-white px-4">
        <h1 className="text-sm font-semibold">Ambua Nest Rent System · Platform</h1>
        <div className="flex items-center gap-4 text-sm font-medium text-slate-600">
          <a href="/" className="hover:text-slate-900">My agency workspace</a>
          <button onClick={logout} className="hover:text-slate-900">Sign out</button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ["Agencies", String(agencies.length)],
            ["Total units", String(totalUnits)],
            ["Active subscribers", String(agencies.filter((a) => a.state === "active").length)],
            ["Monthly recurring", kes(mrr)],
          ].map(([l, v]) => (
            <div key={l} className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="text-xs font-medium text-slate-500">{l}</div>
              <div className="mt-1 text-xl font-semibold">{v}</div>
            </div>
          ))}
        </div>

        {msg && <p className="rounded-lg bg-slate-900 px-4 py-2 text-sm text-white">{msg}</p>}

        <section>
          <h2 className="mb-2 text-base font-semibold">Agencies</h2>
          <p className="mb-2 text-xs text-slate-500">Subscription metadata and unit counts only. Agency operational data is isolated and never shown here.</p>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  {["Agency", "Code", "Billing contact", "Status", "Trial ends", "Paid until", "Units", "Fee/mo", ""].map((h) => (
                    <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {agencies.map((a) => (
                  <tr key={a.id}>
                    <td className="px-3 py-2 font-medium">{a.name}</td>
                    <td className="px-3 py-2 font-mono text-xs">{a.code}</td>
                    <td className="px-3 py-2 text-xs text-slate-500">{a.billingPhone}<br />{a.billingEmail}</td>
                    <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-xs capitalize ${badge[a.state]}`}>{a.state}</span></td>
                    <td className="whitespace-nowrap px-3 py-2">{d(a.trialEndsAt)}</td>
                    <td className="whitespace-nowrap px-3 py-2">{d(a.paidUntil)}</td>
                    <td className="px-3 py-2">{a.unitCount}</td>
                    <td className="whitespace-nowrap px-3 py-2">{kes(a.monthlyFee)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right text-xs">
                      <button disabled={isSubmitting} onClick={() => patch(a.id, "extend", 30)} className="mr-3 font-medium text-emerald-700 hover:underline disabled:opacity-50">+30 days</button>
                      {a.state === "suspended" ? (
                        <button disabled={isSubmitting} onClick={() => patch(a.id, "activate")} className="font-medium text-slate-700 hover:underline disabled:opacity-50">Unsuspend</button>
                      ) : (
                        <button disabled={isSubmitting} onClick={() => patch(a.id, "suspend")} className="font-medium text-red-600 hover:underline disabled:opacity-50">Suspend</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {agencies.length === 0 && <div className="p-6 text-center text-sm text-slate-500">No agencies yet.</div>}
          </div>
        </section>

        <section>
          <h2 className="mb-2 text-base font-semibold">
            Till / Paybill payments {unmatched.length > 0 && <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-700">{unmatched.length} unmatched</span>}
          </h2>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  {["Received", "Code", "Channel", "Payer", "Amount", "Status", "Agency"].map((h) => (
                    <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="whitespace-nowrap px-3 py-2">{d(p.createdAt)}</td>
                    <td className="px-3 py-2 font-mono text-xs">{p.txCode}</td>
                    <td className="px-3 py-2 capitalize">{p.channel}</td>
                    <td className="px-3 py-2 text-xs">{p.payerName}<br /><span className="text-slate-500">{p.payerPhone}</span></td>
                    <td className="whitespace-nowrap px-3 py-2">{kes(p.amount)}</td>
                    <td className="px-3 py-2"><span className={`rounded-full px-2 py-0.5 text-xs capitalize ${badge[p.status]}`}>{p.status}{p.status === "applied" ? ` · ${p.monthsCredited}mo` : ""}</span></td>
                    <td className="px-3 py-2">
                      {p.status === "unmatched" ? (
                        <select
                          disabled={isSubmitting}
                          defaultValue=""
                          onChange={(e) => e.target.value && assign(p.id, Number(e.target.value))}
                          className="rounded-md border border-slate-300 px-2 py-1 text-xs"
                        >
                          <option value="">Assign to…</option>
                          {agencies.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                        </select>
                      ) : (
                        p.agencyName || "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {payments.length === 0 && <div className="p-6 text-center text-sm text-slate-500">No SMS payments received yet.</div>}
          </div>
        </section>
        <footer className="border-t border-slate-200 pt-3 text-center text-[11px] text-slate-400">{POWERED_BY}</footer>
      </main>
    </div>
  );
}
