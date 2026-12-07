"use client";
import { useState } from "react";
import { apiPost } from "@/lib/safe-fetch";

const PLANS = [
  { key: "starter", label: "Starter", limit: "Up to 30 units", fee: "KSh 1,500 / month", blurb: "For a single plot or a small portfolio." },
  { key: "growth", label: "Growth", limit: "Up to 100 units", fee: "KSh 3,500 / month", blurb: "Several plots, multiple caretakers." },
  { key: "pro", label: "Pro — Unlimited", limit: "Unlimited units", fee: "KSh 6,500 / month", blurb: "Full white-label agency workspace." },
];

export default function RegisterPage() {
  const [f, setF] = useState({ name: "", ownerName: "", email: "", phone: "", password: "", plan: "starter" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [done, setDone] = useState<any>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg("");
    const r = await apiPost<any>("/api/agencies", f);
    setBusy(false);
    if (r.ok && r.data?.agency) { setDone(r.data.agency); }
    else setMsg(r.data?.error || r.error || "Registration failed");
  }
  /** Establish the new agency's own signed session, then open its workspace. */
  async function openWorkspace() {
    if (!done) return;
    const r = await apiPost("/api/agencies/auth", { email: done.email, password: f.password });
    if (r.ok) { window.location.href = "/"; return; }
    setMsg(r.data?.error || r.error || "Could not open your workspace — please sign in.");
    window.location.href = "/login";
  }

  return (
    <div className="min-h-screen bg-[#0F3D2E] py-10 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="text-center text-white mb-6">
          <div className="text-3xl">🏠</div>
          <h1 className="text-2xl font-extrabold mt-2">Start Your 1-Month (30-Day) Free Trial</h1>
          <p className="text-amber-300 font-extrabold text-sm mt-1">No Upfront Payment Required</p>
          <p className="text-emerald-200 text-xs mt-1">Ambua Nest Realty Property Management — multi-tenant SaaS. Full access to every feature in your chosen tier for 30 days, then the monthly subscription below applies.</p>

          {/* Privacy & isolation notice */}
          <div className="mt-4 text-left bg-emerald-950/50 border-2 border-emerald-400 rounded-2xl p-4">
            <div className="flex items-center gap-2">
              <span className="text-lg">🔒</span>
              <span className="font-extrabold text-emerald-100 text-sm uppercase tracking-wide">100% Private &amp; Isolated Agency Workspace</span>
            </div>
            <p className="text-[11.5px] leading-relaxed text-emerald-100 mt-1.5">
              <b>Strict Privacy &amp; Data Isolation:</b> Your agency&rsquo;s plots, tenants, rent payments, agreements, and photos are completely private to your account. Even the platform developer cannot access or view your operational records.
            </p>
            <div className="flex flex-wrap gap-1.5 mt-2 text-[10px] font-bold">
              <span className="bg-emerald-500/20 text-emerald-100 border border-emerald-400/40 px-2 py-0.5 rounded-full">🔐 Private by agency_id</span>
              <span className="bg-emerald-500/20 text-emerald-100 border border-emerald-400/40 px-2 py-0.5 rounded-full">🚫 No cross-agency access</span>
              <span className="bg-emerald-500/20 text-emerald-100 border border-emerald-400/40 px-2 py-0.5 rounded-full">👑 Developer sees billing only</span>
            </div>
          </div>
        </div>

        {done ? (
          <div className="bg-white rounded-3xl p-8 text-center">
            <div className="text-4xl">🎉</div>
            <h2 className="font-extrabold text-xl mt-2">Workspace created — {done.name}</h2>
            <p className="text-sm text-slate-600 mt-1">
              Your <b>1-month (30-day) free trial</b> ends{" "}
              {new Date(done.trialEndsAt).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric" })}.
            </p>
            <p className="text-sm text-slate-700 mt-1">Plan: <b>{done.planLabel || done.plan}</b> — after the trial, <b>KSh {Number(done.monthlyFeeKes || 0).toLocaleString("en-KE")} / month</b>. No upfront payment was required.</p>
            <p className="text-[11px] text-slate-500 mt-1">Renew anytime: pay via <b>M-Pesa Buy Goods — Till Number 9597373 (Till Name: Beavon Atambo)</b>, then send your M-Pesa confirmation code to activate/renew.</p>
            <button onClick={openWorkspace} className="mt-4 bg-[#0F3D2E] text-white font-extrabold px-6 py-3 rounded-xl">Open my workspace →</button>
          </div>
        ) : (
          <div className="grid lg:grid-cols-5 gap-4">
            <form onSubmit={submit} className="lg:col-span-3 bg-white rounded-3xl p-6 space-y-3 shadow-2xl">
              <h2 className="font-extrabold text-lg text-[#0F3D2E]">Agency details</h2>
              <div><label className="text-xs font-bold text-slate-600">Agency / company name *</label><input required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="e.g. Eldoret Homes Agency" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3" /></div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div><label className="text-xs font-bold text-slate-600">Your full name *</label><input required value={f.ownerName} onChange={e => setF({ ...f, ownerName: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3" /></div>
                <div><label className="text-xs font-bold text-slate-600">Phone</label><input value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} placeholder="07XX XXX XXX" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3" /></div>
              </div>
              <div><label className="text-xs font-bold text-slate-600">Email *</label><input required type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3" /></div>
              <div><label className="text-xs font-bold text-slate-600">Password * (min 6 characters)</label><input required type="password" minLength={6} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-3" /></div>
              <div>
                <label className="text-xs font-bold text-slate-600">Plan</label>
                <div className="grid sm:grid-cols-3 gap-2 mt-1">
                  {PLANS.map(p => <button type="button" key={p.key} onClick={() => setF({ ...f, plan: p.key })} className={`text-left px-3 py-2.5 rounded-xl border-2 ${f.plan === p.key ? "border-[#0F3D2E] bg-[#0F3D2E] text-white" : "border-slate-200"}`}><div className="font-extrabold text-sm">{p.label}</div><div className={`text-[10px] ${f.plan === p.key ? "text-emerald-200" : "text-slate-500"}`}>{p.limit} • {p.fee} after trial</div></button>)}
                </div>
              </div>
              {msg && <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl p-2">{msg}</div>}
              <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-2.5 text-[11px] text-emerald-900">
                🔒 <b>100% Private &amp; Isolated Agency Workspace</b> — Strict Privacy &amp; Data Isolation: your agency's plots, tenants, rent payments, agreements and photos are completely private to your account. Even the platform developer cannot access or view your operational records.
              </div>
              <button disabled={busy} className="w-full bg-amber-500 text-[#0F3D2E] font-extrabold py-3.5 rounded-xl disabled:opacity-60">{busy ? "Creating…" : "Start my 1-month free trial"}</button>
              <p className="text-[11px] text-slate-500 text-center">Already registered? <a href="/login" className="font-bold underline">Sign in</a> · Platform owner? <a href="/platform" className="font-bold underline">Billing dashboard</a></p>
            </form>
            <div className="lg:col-span-2 space-y-3">
              <div className="bg-amber-400 text-[#0F3D2E] rounded-2xl p-4 text-center">
                <div className="text-[11px] font-extrabold uppercase tracking-wider">Every plan starts with</div>
                <div className="text-xl font-extrabold mt-0.5">1 Month Free — 30 Days</div>
                <div className="text-[11px] font-bold mt-0.5">No upfront payment • full feature access</div>
              </div>
              {PLANS.map(p => <div key={p.key} className="bg-white/10 border border-white/20 rounded-2xl p-4 text-white"><div className="font-extrabold">{p.label}</div><div className="text-emerald-200 text-xs">{p.limit} • {p.fee} after the 30-day trial</div><p className="text-[11px] text-emerald-100/80 mt-1">{p.blurb}</p></div>)}
              <div className="bg-white/10 border border-white/20 rounded-2xl p-4 text-white text-[11px] space-y-1">
                <div className="font-extrabold">Every workspace includes</div>
                <div>• Plots, units, tenants & M-Pesa payments</div>
                <div>• Tenant Sign-Only agreement links</div>
                <div>• Landlord Approved tab & Notice Received</div>
                <div>• Caretaker House Photos (SHA-256 locked)</div>
                <div>• Vacate notices + 2:00 PM deadline</div>
                <div>• Your own logo, stamp & A4 PDFs</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
