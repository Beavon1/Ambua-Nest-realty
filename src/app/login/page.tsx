"use client";
import { useEffect, useState } from "react";
import { apiGet, apiPost, apiDelete } from "@/lib/safe-fetch";

export default function LoginPage() {
  const [f, setF] = useState({ email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [current, setCurrent] = useState<any>(null);

  useEffect(() => { (async () => { const r = await apiGet<any>("/api/settings"); if (r.ok && r.data?.agency) setCurrent(r.data.agency); })(); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMsg("");
    const r = await apiPost<any>("/api/agencies/auth", f);
    setBusy(false);
    if (r.ok) { window.location.href = "/"; return; }
    setMsg(r.data?.error || r.error || "Sign in failed");
  }
  async function exitWorkspace() { await apiDelete("/api/agencies/auth"); window.location.href = "/"; }

  return (
    <div className="min-h-screen bg-[#0F3D2E] flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-sm p-7 shadow-2xl">
        <div className="text-center"><div className="text-3xl">🏠</div><h1 className="font-extrabold text-lg text-[#0F3D2E] mt-2">Agency sign in</h1><p className="text-xs text-slate-500">Ambua Nest Realty SaaS</p></div>
        {/* Privacy & isolation notice */}
        <div className="mt-3 text-left bg-emerald-50 border-2 border-emerald-400 rounded-xl p-3">
          <div className="flex items-center gap-1.5">
            <span>🔒</span>
            <span className="font-extrabold text-emerald-900 text-[12px] uppercase tracking-wide">100% Private &amp; Isolated Agency Workspace</span>
          </div>
          <p className="text-[11px] leading-relaxed text-emerald-900 mt-1">
            <b>Strict Privacy &amp; Data Isolation:</b> Your agency&rsquo;s plots, tenants, rent payments, agreements, and photos are completely private to your account. Even the platform developer cannot access or view your operational records.
          </p>
        </div>
        {current && <div className="mt-3 text-[11px] bg-slate-50 border border-slate-200 rounded-xl p-2 text-center">Current workspace: <b>{current.name}</b><div className="text-slate-500">{current.planLabel} • {current.status} • {current.units}{current.unitLimit ? ` / ${current.unitLimit}` : ""} units</div></div>}
        <form onSubmit={submit} className="mt-4 space-y-3">
          <div><label className="text-xs font-bold text-slate-600">Email</label><input required type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3" /></div>
          <div><label className="text-xs font-bold text-slate-600">Password</label><input required type="password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3" /></div>
          {msg && <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl p-2">{msg}</div>}
          <button disabled={busy} className="w-full bg-[#0F3D2E] text-white font-extrabold py-3.5 rounded-xl disabled:opacity-60">{busy ? "Signing in…" : "Sign in to my agency"}</button>
        </form>
        {current && (
          <div className="mt-3 text-[11px] bg-emerald-50 border border-emerald-200 rounded-xl p-2 text-center text-emerald-900">
            <b>Subscription:</b> pay via M-Pesa Buy Goods — <b>Till 9597373</b> (Till Name: <b>Beavon Atambo</b>), then paste your M-Pesa confirmation code in the workspace renewal box to activate/renew.
          </div>
        )}
        <div className="text-[11px] text-slate-500 text-center mt-3"><a href="/register" className="underline font-bold">Create a new agency</a> · <button onClick={exitWorkspace} className="underline font-bold">Exit to main workspace</button></div>
        <p className="text-[10px] text-slate-400 text-center mt-2">The primary Ambua Nest Realty workspace opens without a password.</p>
      </div>
    </div>
  );
}
