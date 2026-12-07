"use client";
import { useEffect, useState } from "react";
import { apiGet, apiPut, apiPost } from "@/lib/safe-fetch";

type Row = { id: string; slug: string; name: string; ownerName: string; email: string; phone: string; plan: string; planLabel: string; unitLimit: number; units: number; overLimit: boolean; status: string; writable: boolean; daysLeft: number; currentPeriodEnd: string | null; trialEndsAt: string | null; graceDays: number; monthlyFeeKes: number; isPrimary: boolean; notes: string };
type Data = { agencies: Row[]; plans: Record<string, { label: string; unitLimit: number; monthlyFeeKes: number }>; totals: { agencies: number; units: number; active: number; grace: number; expired: number; mrr: number } };

const fmtDate = (d?: string | null) => d ? new Date(d).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" }) : "—";
const badge = (s: string) => s === "active" ? "bg-emerald-100 text-emerald-800" : s === "trial" ? "bg-sky-100 text-sky-800" : s === "grace" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-700";

export default function PlatformPage() {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(""), 3500); };

  async function load() {
    const r = await apiGet<Data>("/api/agencies");
    if (r.ok && r.data) setData(r.data); else setErr((r.data as any)?.error || r.error || "Could not load agencies");
  }
  useEffect(() => { load(); }, []);

  async function act(row: Row, action: string, extra: any = {}) {
    setBusy(row.id + action);
    const r = await apiPut<any>("/api/platform", { id: row.id, action, ...extra });
    setBusy("");
    if (r.ok) { say(`✓ ${row.name}: ${action} applied`); load(); } else say(`❌ ${r.data?.error || r.error}`);
  }
  async function openWorkspace(row: Row) {
    const r = await apiPost<any>("/api/agencies/switch", { slug: row.slug });
    if (r.ok) window.location.href = "/"; else say(`❌ ${r.data?.error || r.error}`);
  }

  return (
    <div className="min-h-screen bg-slate-100">
      {toast && <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[10000] bg-slate-900 text-white px-5 py-3 rounded-xl shadow-2xl text-sm">{toast}</div>}
      <header className="bg-[#0F3D2E] text-white">
        <div className="max-w-7xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <div><div className="text-[11px] uppercase tracking-wider text-amber-300 font-bold">Platform Owner</div><h1 className="text-xl font-extrabold">Agency Billing & Subscriptions</h1><p className="text-xs text-emerald-200">Ambua Nest Realty SaaS — every workspace is isolated by agency_id. New agencies start with a 1-month (30-day) free trial.</p></div>
          <div className="flex gap-2"><a href="/" className="bg-white text-[#0F3D2E] font-bold px-4 py-2.5 rounded-xl text-sm">← Main workspace</a><button onClick={load} className="bg-white/10 border border-white/20 font-bold px-4 py-2.5 rounded-xl text-sm">↻ Refresh</button></div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-5 space-y-4">
        {err && <div className="bg-red-50 border border-red-200 text-red-700 rounded-2xl p-4 text-sm">{err} <a href="/login" className="underline font-bold">Sign in</a></div>}
        {data && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
              {[["Agencies", data.totals.agencies, ""], ["Total units", data.totals.units, ""], ["Active/Trial", data.totals.active, "text-emerald-700"], ["Grace", data.totals.grace, "text-amber-700"], ["Expired", data.totals.expired, "text-red-700"], ["MRR", `KSh ${data.totals.mrr.toLocaleString("en-KE")}`, "text-emerald-800"]].map(([l, v, c]: any) => (
                <div key={l} className="bg-white rounded-2xl border border-slate-200 p-4"><div className="text-[10px] font-bold uppercase text-slate-400">{l}</div><div className={`text-xl font-extrabold ${c || "text-slate-900"}`}>{v}</div></div>
              ))}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[1000px]">
                  <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase"><tr><th className="text-left px-4 py-3">Agency</th><th className="text-center px-3 py-3">Plan</th><th className="text-center px-3 py-3">Units</th><th className="text-center px-3 py-3">Status</th><th className="text-center px-3 py-3">Renews / Trial ends</th><th className="text-center px-3 py-3">Billing actions</th></tr></thead>
                  <tbody>
                    {data.agencies.map(a => (
                      <tr key={a.id} className="border-t border-slate-100 align-top">
                        <td className="px-4 py-3"><div className="font-extrabold">{a.name}{a.isPrimary && <span className="ml-2 text-[9px] font-extrabold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded-full">PLATFORM OWNER</span>}</div><div className="text-[11px] text-slate-500">{a.ownerName} • {a.email || "no email"} • {a.phone || "no phone"}</div><div className="text-[10px] text-slate-400 font-mono">/{a.slug}</div></td>
                        <td className="px-3 py-3 text-center"><span className="text-[11px] font-bold bg-slate-100 px-2 py-1 rounded-full">{a.planLabel}</span><div className="text-[10px] text-slate-500 mt-0.5">KSh {a.monthlyFeeKes.toLocaleString("en-KE")}/mo</div></td>
                        <td className="px-3 py-3 text-center"><div className={`font-extrabold ${a.overLimit ? "text-red-600" : "text-slate-900"}`}>{a.units}{a.unitLimit ? ` / ${a.unitLimit}` : ""}</div>{a.overLimit && <div className="text-[9px] font-extrabold text-red-600">OVER LIMIT</div>}</td>
                        <td className="px-3 py-3 text-center"><span className={`text-[10px] font-extrabold px-2 py-1 rounded-full ${badge(a.status)}`}>{a.status.toUpperCase()}</span>{a.writable ? <div className="text-[9px] text-emerald-700 mt-0.5">writes enabled</div> : <div className="text-[9px] text-red-600 mt-0.5">writes locked</div>}</td>
                        <td className="px-3 py-3 text-center text-[11px]">{a.status === "trial" ? `Trial ends ${fmtDate(a.trialEndsAt)}` : `Renews ${fmtDate(a.currentPeriodEnd)}`}<div className="text-[10px] text-slate-400">{a.daysLeft > 0 ? `${a.daysLeft} day(s) left` : "lapsed"}</div></td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap gap-1.5 justify-center">
                            <button disabled={busy === a.id + "renew"} onClick={() => act(a, "renew", { months: 1 })} className="text-[10px] font-extrabold bg-emerald-600 text-white px-2 py-1.5 rounded-lg">✓ Renew 1 mo</button>
                            <button onClick={() => act(a, "renew", { months: 3 })} className="text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-1.5 rounded-lg">+3 mo</button>
                            <select value={a.plan} onChange={e => act(a, "plan", { plan: e.target.value })} className="text-[10px] font-bold border border-slate-300 rounded-lg px-1.5 py-1.5">
                              {Object.entries(data.plans).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
                            </select>
                            <button onClick={() => act(a, "trial", { days: 30 })} className="text-[10px] font-extrabold bg-sky-50 text-sky-800 border border-sky-200 px-2 py-1.5 rounded-lg" title="Grant an extra 30-day (1-month) free trial — stacks onto any remaining trial time">+30-day trial</button>
                            {a.status === "suspended" ? <button onClick={() => act(a, "resume")} className="text-[10px] font-bold bg-white border border-slate-300 px-2 py-1.5 rounded-lg">Resume</button> : <button onClick={() => act(a, "suspend")} className="text-[10px] font-bold bg-red-50 text-red-700 border border-red-200 px-2 py-1.5 rounded-lg">Suspend</button>}
                            <button onClick={() => openWorkspace(a)} className="text-[10px] font-bold bg-slate-900 text-white px-2 py-1.5 rounded-lg">Open →</button>
                          </div>
                          <div className="text-[9px] text-slate-400 mt-1 text-center">Grace {a.graceDays} days after expiry</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <h3 className="font-extrabold text-slate-900">💳 Renewal instructions (M-Pesa / Daraja)</h3>
              <div className="grid sm:grid-cols-2 gap-3 mt-2 text-sm">
                <div className="bg-slate-50 rounded-xl p-3"><div className="text-[10px] font-extrabold uppercase text-slate-500">Paybill</div><div className="font-extrabold">M-PESA Paybill 247247</div><div>Account: <b>AMBUA-NEST</b></div><div className="text-[11px] text-slate-500">Then press <b>Renew 1 mo</b> on the agency row.</div></div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3"><div className="text-[10px] font-extrabold uppercase text-emerald-600">Daraja STK Push hook</div><div className="font-mono text-[11px]">POST /api/platform/stk-push</div><div className="text-[11px] text-slate-500">Wire your Daraja credentials there to trigger the customer prompt automatically.</div></div>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
