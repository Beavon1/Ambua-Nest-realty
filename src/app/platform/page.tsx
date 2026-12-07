"use client";
import { useEffect, useState } from "react";
import { apiGet, apiPut, apiPost } from "@/lib/safe-fetch";

type Row = { id: string; slug: string; name: string; ownerName: string; email: string; phone: string; plan: string; planLabel: string; unitLimit: number; units: number; overLimit: boolean; status: string; writable: boolean; daysLeft: number; currentPeriodEnd: string | null; trialEndsAt: string | null; graceDays: number; monthlyFeeKes: number; isPrimary: boolean; notes: string };
type Till = { tillNumber: string; tillName: string; webhookKey: string; webhookPath: string };
type Receipt = { id: string; mpesaCode: string; amount: number; payerName: string; payerPhone: string; source: string; status: string; redeemedAt: string | null; receivedAt: string };
type Claim = { id: string; agencyId: string; agencyName: string; mpesaCode: string; amount: number; months: number; status: string; note: string; createdAt: string };
type Data = { agencies: Row[]; plans: Record<string, { label: string; unitLimit: number; monthlyFeeKes: number }>; totals: { agencies: number; units: number; active: number; grace: number; expired: number; mrr: number }; till: Till; receipts: Receipt[]; claims: Claim[]; paymentTotals: { unused: number; redeemed: number; pending: number; value: number } };

const fmtDate = (d?: string | null) => d ? new Date(d).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" }) : "—";
const badge = (s: string) => s === "active" ? "bg-emerald-100 text-emerald-800" : s === "trial" ? "bg-sky-100 text-sky-800" : s === "grace" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-700";

export default function PlatformPage() {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(""), 3500); };

  /** Full public signup URL for a new agency (uses the live origin; SSR-safe). */
  const signupUrl = () => (typeof window !== "undefined" ? `${window.location.origin}/register` : "/register");

  /** WhatsApp invite copy — mentions the 30-day free trial and the monthly prices. */
  const inviteMessage = () => {
    const url = signupUrl();
    const plans = data?.plans
      ? Object.values(data.plans).map(p => `• ${p.label} — ${p.unitLimit ? `up to ${p.unitLimit} units` : "unlimited units"} — KSh ${p.monthlyFeeKes.toLocaleString("en-KE")}/month`).join("\n")
      : "• Starter — up to 30 units — KSh 1,500/month\n• Growth — up to 100 units — KSh 3,500/month\n• Pro — unlimited units — KSh 6,500/month";
    return [
      "🏠 *Ambua Nest Realty — Property Management Platform*",
      "Manage your plots, units, tenants, M-Pesa payments and landlords in one place.",
      "",
      "✅ Start your *1-Month (30-Day) Free Trial* — no upfront payment required.",
      "",
      "*Plans after the free trial:*",
      plans,
      "",
      "What you get:",
      "• Plots, units & tenant records with M-Pesa payment tracking",
      "• Tenant Sign-Only tenancy agreements (signature or National ID) + A4 PDFs",
      "• Landlord Approved tab & Caretaker House Photos (tamper-proof, SHA-256)",
      "• Vacate notices, receipts, statements and your own branding & official stamp",
      "",
      `Create your agency workspace here 👉 ${url}`,
      "",
      "Ambua Nest Realty (Eldoret) • Where every nest becomes a home",
    ].join("\n");
  };

  async function copySignupLink() {
    if (typeof window === "undefined") return;
    const url = signupUrl();
    try {
      await navigator.clipboard.writeText(url);
      say("✓ Agent signup link copied — " + url);
    } catch {
      // Clipboard can be blocked in some browsers/webviews
      try {
        const ta = document.createElement("textarea");
        ta.value = url; ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.select(); document.execCommand("copy"); document.body.removeChild(ta);
        say("✓ Agent signup link copied — " + url);
      } catch { say("Copy failed — the link is: " + url); }
    }
  }

  function shareViaWhatsApp() {
    if (typeof window === "undefined") return;
    const text = inviteMessage();
    // wa.me works on desktop & mobile; the agent picks the recipient.
    const target = `https://wa.me/?text=${encodeURIComponent(text)}`;
    const win = window.open(target, "_blank", "noopener,noreferrer");
    if (!win) {
      // popup blocked → fall back to copying the invite
      navigator.clipboard.writeText(text).then(
        () => say("Popup blocked — invite message copied to clipboard"),
        () => say("Allow popups to open WhatsApp"),
      );
    } else {
      say("📲 WhatsApp invite opened — pick the agent to send to");
    }
  }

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
  function webhookUrl() {
    if (!data) return "";
    return (typeof window !== "undefined" ? window.location.origin : "") + data.till.webhookPath;
  }
  async function copyText(t: string, label: string) {
    try { await navigator.clipboard.writeText(t); say(`✓ ${label} copied`); }
    catch { say(`${label}: ${t}`); }
  }
  async function decideClaim(c: Claim, action: "confirm" | "reject") {
    setBusy(c.id + action);
    const r = await apiPost<any>("/api/platform/claims", { id: c.id, action });
    setBusy("");
    if (r.ok) { say(action === "confirm" ? `✅ ${c.agencyName} renewed ${r.data?.months || c.months} month(s)` : `Claim ${c.mpesaCode} rejected`); load(); }
    else say(`❌ ${r.data?.error || r.error}`);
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
          <div><div className="text-[11px] uppercase tracking-wider text-amber-300 font-bold">Platform Owner</div><h1 className="text-xl font-extrabold">Agency Billing & Subscriptions</h1><p className="text-xs text-emerald-200">Ambua Nest Realty SaaS — every workspace is isolated by agency_id. New agencies start with a 1-month (30-day) free trial.</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="font-bold text-emerald-300">Agent signup link:</span>
              <code className="bg-white/10 border border-white/20 rounded-lg px-2 py-0.5 font-mono text-white">{signupUrl()}</code>
              <button onClick={copySignupLink} className="font-extrabold text-amber-300 underline">Copy</button>
              <a href="/register" target="_blank" rel="noreferrer" className="font-extrabold text-emerald-200 underline">Preview →</a>
            </div></div>
          <div className="flex flex-wrap gap-2">
            <button onClick={copySignupLink} title={`Copy ${signupUrl()}`} className="bg-amber-500 hover:bg-amber-400 text-[#0F3D2E] font-extrabold px-4 py-2.5 rounded-xl text-sm">🔗 Copy Agent Signup Link</button>
            <button onClick={shareViaWhatsApp} className="bg-green-500 hover:bg-green-400 text-white font-extrabold px-4 py-2.5 rounded-xl text-sm">💬 Share via WhatsApp</button>
            <a href="/" className="bg-white text-[#0F3D2E] font-bold px-4 py-2.5 rounded-xl text-sm">← Main workspace</a>
            <button onClick={load} className="bg-white/10 border border-white/20 font-bold px-4 py-2.5 rounded-xl text-sm">↻ Refresh</button>
          </div>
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

            {/* Till + Till-SMS webhook */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <h3 className="font-extrabold text-slate-900">💳 Subscription collection — M-Pesa Buy Goods (Till)</h3>
              <div className="grid sm:grid-cols-2 gap-3 mt-2 text-sm">
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  <div className="text-[10px] font-extrabold uppercase text-emerald-600">Payment method</div>
                  <div className="font-extrabold">Safaricom M-Pesa • Buy Goods (Till)</div>
                  <div className="mt-1">Till Number: <b className="text-lg">{data.till.tillNumber}</b></div>
                  <div>Till Name: <b>{data.till.tillName}</b></div>
                  <div className="text-[11px] text-slate-500 mt-1">Pay via M-Pesa Buy Goods — Till Number: {data.till.tillNumber} (Till Name: {data.till.tillName}), then send your M-Pesa confirmation code to activate/renew.</div>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div className="text-[10px] font-extrabold uppercase text-slate-500">Android SMS forwarder (optional)</div>
                  <div className="text-[11px] text-slate-600">Forward Till confirmation SMS from your Till phone here to record receipts & auto-approve agent renewals.</div>
                  <div className="mt-1 text-[11px]"><span className="font-bold">POST</span> <code className="bg-white border border-slate-200 rounded px-1 font-mono break-all">{webhookUrl()}</code></div>
                  <div className="text-[11px] mt-1">Header <code className="bg-white border border-slate-200 rounded px-1 font-mono">x-till-key</code>
                    : {showSecret ? <code className="bg-amber-50 border border-amber-200 rounded px-1 font-mono">{data.till.webhookKey}</code> : <code className="bg-white border border-slate-200 rounded px-1 font-mono">••••••••••••</code>}
                    <button onClick={() => setShowSecret(v => !v)} className="ml-1 underline font-bold">{showSecret ? "hide" : "show"}</button>
                  </div>
                  <div className="flex gap-1.5 mt-2 flex-wrap">
                    <button onClick={() => copyText(webhookUrl(), "Webhook URL")} className="text-[10px] font-extrabold bg-slate-900 text-white px-2 py-1.5 rounded-lg">📋 Copy URL</button>
                    <button onClick={() => copyText(data.till.webhookKey, "Webhook key")} className="text-[10px] font-extrabold bg-amber-500 text-[#0F3D2E] px-2 py-1.5 rounded-lg">🔑 Copy Key</button>
                    <button onClick={() => copyText(`Till ${data.till.tillNumber} (${data.till.tillName})`, "Till details")} className="text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-1.5 rounded-lg">📋 Copy Till Details</button>
                  </div>
                </div>
              </div>
              <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="bg-slate-50 rounded-xl p-2"><div className="text-[10px] font-bold uppercase text-slate-400">Receipts</div><div className="font-extrabold">{data.receipts.length}</div></div>
                <div className="bg-amber-50 rounded-xl p-2"><div className="text-[10px] font-bold uppercase text-amber-600">Pending claims</div><div className="font-extrabold text-amber-800">{data.claims.filter(c => c.status === "pending").length}</div></div>
                <div className="bg-emerald-50 rounded-xl p-2"><div className="text-[10px] font-bold uppercase text-emerald-600">Redeemed</div><div className="font-extrabold text-emerald-800">{data.paymentTotals.redeemed}</div></div>
                <div className="bg-slate-900 text-white rounded-xl p-2"><div className="text-[10px] font-bold uppercase text-slate-400">Collected</div><div className="font-extrabold">KSh {data.paymentTotals.value.toLocaleString("en-KE")}</div></div>
              </div>
              <div className="text-[10px] text-slate-500 mt-2">Daraja STK Push stays optional — set <code>DARAJA_*</code> env vars to enable it at <code>/api/platform/stk-push</code>.</div>
            </div>

            {/* Pending renewal claims */}
            <div className="bg-white rounded-2xl border border-amber-300 overflow-hidden">
              <div className="p-4 border-b border-amber-100 bg-amber-50 flex flex-wrap items-center justify-between gap-2">
                <div><h3 className="font-extrabold text-slate-900">📨 Pending renewal claims</h3><p className="text-xs text-amber-800">Agents pasted these M-Pesa codes — confirm to renew 30 days, or reject. They auto-approve if the Till SMS arrives via the webhook.</p></div>
                <span className="text-[10px] font-extrabold bg-white border border-amber-300 px-2 py-1 rounded-full">{data.claims.filter(c => c.status === "pending").length} pending</span>
              </div>
              <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {data.claims.filter(c => c.status === "pending").map(c => (
                  <div key={c.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div className="min-w-0">
                      <div className="font-extrabold">{c.agencyName} <span className="font-mono text-xs bg-slate-900 text-white px-1.5 py-0.5 rounded ml-1">{c.mpesaCode}</span></div>
                      <div className="text-[11px] text-slate-600">KSh {Number(c.amount).toLocaleString("en-KE")} • {c.months} month(s) • claimed {new Date(c.createdAt).toLocaleString("en-KE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
                      <div className="text-[10px] text-slate-400">{c.note}</div>
                    </div>
                    <div className="flex gap-1.5 shrink-0">
                      <button disabled={busy === c.id + "confirm"} onClick={() => decideClaim(c, "confirm")} className="text-[10px] font-extrabold bg-emerald-600 text-white px-2.5 py-1.5 rounded-lg">✓ Confirm & Renew {c.months * 30} Days</button>
                      <button onClick={() => decideClaim(c, "reject")} className="text-[10px] font-bold bg-red-50 text-red-700 border border-red-200 px-2.5 py-1.5 rounded-lg">Reject</button>
                    </div>
                  </div>
                ))}
                {data.claims.filter(c => c.status === "pending").length === 0 && <div className="p-6 text-center text-sm text-slate-400">No pending claims — every payment is matched to a Till receipt.</div>}
              </div>
            </div>

            {/* Till receipts */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-100"><h3 className="font-extrabold text-slate-900">🧾 Till receipts (from the SMS forwarder & claims)</h3></div>
              <div className="overflow-x-auto max-h-72">
                <table className="w-full text-sm min-w-[700px]">
                  <thead className="bg-slate-50 text-slate-500 text-[10px] uppercase"><tr><th className="text-left px-4 py-2">M-Pesa code</th><th className="text-right px-3 py-2">Amount</th><th className="text-left px-3 py-2">Payer</th><th className="text-center px-3 py-2">Source</th><th className="text-center px-3 py-2">Status</th><th className="text-left px-3 py-2">Received</th></tr></thead>
                  <tbody>
                    {data.receipts.map(r => (
                      <tr key={r.id} className="border-t border-slate-100">
                        <td className="px-4 py-2 font-mono font-bold text-xs">{r.mpesaCode}</td>
                        <td className="text-right px-3 py-2 font-bold">KSh {Number(r.amount).toLocaleString("en-KE")}</td>
                        <td className="px-3 py-2 text-xs">{r.payerName || "—"}<div className="text-slate-400">{r.payerPhone}</div></td>
                        <td className="text-center px-3 py-2 text-[10px]">{r.source === "webhook" ? "📲 Till SMS" : "✍️ Agent claim"}</td>
                        <td className="text-center px-3 py-2"><span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-full ${r.status === "redeemed" ? "bg-emerald-100 text-emerald-800" : r.status === "pending-claim" ? "bg-amber-100 text-amber-800" : r.status === "rejected" ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-600"}`}>{r.status}</span></td>
                        <td className="px-3 py-2 text-[11px]">{new Date(r.receivedAt).toLocaleString("en-KE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</td>
                      </tr>
                    ))}
                    {data.receipts.length === 0 && <tr><td colSpan={6} className="text-center py-6 text-slate-400">No Till receipts yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
