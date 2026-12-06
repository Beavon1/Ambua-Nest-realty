"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { apiGet, apiPost, apiPut, apiDelete } from "@/lib/safe-fetch";
import { UNIT_TYPE_OPTIONS, ksh, fmtDateTime } from "@/lib/agreement-text";
import AgreementDocument, { type DocAgreement } from "./AgreementDocument";
import SignaturePad from "./SignaturePad";
import ConditionPhotos, { type ConditionPhoto, type Approvals } from "./ConditionPhotos";

type Role = "admin" | "caretaker" | "landlord";
type TenantLite = { id: string; fullName: string; phone: string; plotName: string; houseNo: string; status: string; unitType?: string; nationalId?: string; monthlyRent: number; securityDeposit: number; waterType?: string; powerType?: string };
export type AgreementRow = DocAgreement & { id: string; tenantId: string | null; createdAt: string; offlineScanUploadedAt?: string | null; caretakerApprovedAt?: string | null; landlordApprovedAt?: string | null; tenantSignedVia?: string | null; tenantToken?: string; landlordToken?: string; hasTenantSignature?: boolean; hasLandlordSignature?: boolean; hasCaretakerSignature?: boolean; hasAgentSignature?: boolean; hasOfflineScan?: boolean; agentStampedAt?: any; tenantIdVerified?: boolean };

const STATUS_CLS: Record<string, string> = {
  "Awaiting Tenant": "bg-amber-100 text-amber-800",
  "Signed by Tenant — Awaiting Agent Stamp & Caretaker Witness": "bg-sky-100 text-sky-800",
  "Stamped by Agent — Awaiting Landlord Approval": "bg-violet-100 text-violet-800",
  "Fully Approved & Executed": "bg-emerald-100 text-emerald-800",
  Completed: "bg-emerald-100 text-emerald-800", Voided: "bg-red-100 text-red-700", Draft: "bg-slate-100 text-slate-700",
};
const stageOf = (a: AgreementRow): "Awaiting Tenant" | "Awaiting Agent Stamp" | "Ready for Landlord Tick Approval" | "Fully Approved" | "Voided" => {
  if (a.status === "Voided") return "Voided";
  if ((a.landlordApprovedAt || a.landlordSignature) && a.agentStampedAt) return "Fully Approved";
  if (a.agentStampedAt) return "Ready for Landlord Tick Approval";
  if (a.tenantSignedAt || a.tenantSignature || a.tenantIdVerified || a.offlineScanData) return "Awaiting Agent Stamp";
  return "Awaiting Tenant";
};
const STAGE_CLS: Record<string, string> = { "Awaiting Tenant": "bg-amber-100 text-amber-800 border-amber-300", "Awaiting Agent Stamp": "bg-sky-100 text-sky-800 border-sky-300", "Ready for Landlord Tick Approval": "bg-violet-100 text-violet-800 border-violet-400", "Fully Approved": "bg-emerald-100 text-emerald-800 border-emerald-300", Voided: "bg-red-100 text-red-700 border-red-300" };
const statusText = (st: string) => st === "Fully Approved & Executed" || st === "Completed" ? "Fully Approved" : st === "Stamped by Agent — Awaiting Landlord Approval" ? "Awaiting Landlord" : st === "Signed by Tenant — Awaiting Agent Stamp & Caretaker Witness" ? "Awaiting Agent Stamp" : st;

export default function AgreementPanel({ role, plotScope, tenants, settings, logoSrc, stampSrc, showToast, waLink, gatewayConfigured, sendViaGateway, photosOnly, approvedOnly }: {
  role: Role; plotScope: string | null; tenants: TenantLite[]; settings: { agencyName: string; managerName: string; phone: string };
  logoSrc: string; stampSrc: string; showToast: (m: string) => void; waLink: (phone: string, text: string) => string;
  gatewayConfigured?: boolean; sendViaGateway?: (phone: string, message: string, category: "house_hunting" | "rent_management", clientName?: string, plotOrArea?: string) => Promise<boolean>;
  photosOnly?: boolean; approvedOnly?: boolean;
}) {
  const [list, setList] = useState<AgreementRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<AgreementRow | null>(null);
  const [tab, setTab] = useState<"document" | "sign" | "edit" | "photos" | "approved">(role === "landlord" ? "approved" : "document");
  const [docPhotos, setDocPhotos] = useState<ConditionPhoto[]>([]);
  const [docApprovals, setDocApprovals] = useState<Approvals | null>(null);
  const [createTenantId, setCreateTenantId] = useState("");
  const [sig, setSig] = useState("");
  const [agree, setAgree] = useState(false);
  const [caretakerNotPresent, setCaretakerNotPresent] = useState(false);
  const [caretakerName, setCaretakerName] = useState("");
  const [edit, setEdit] = useState<any>({});
  const [scanParties, setScanParties] = useState<string[]>(["tenant", "landlord"]);
  const [busy2, setBusy2] = useState(false);
  const [tickApprove, setTickApprove] = useState(false);
  const [officeId, setOfficeId] = useState("");
  const [photoAgreementId, setPhotoAgreementId] = useState("");
  const [filter, setFilter] = useState(approvedOnly ? "landlordPending" : "all");
  const scanRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    setLoading(true);
    const r = await apiGet<AgreementRow[]>(`/api/agreements${plotScope ? `?plot=${encodeURIComponent(plotScope)}` : ""}`);
    if (r.ok && Array.isArray(r.data)) setList(r.data); else if (!r.networkError) showToast(`❌ ${r.error}`);
    setLoading(false);
  };
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [plotScope]);

  const loadPhotos = async (id: string) => {
    const r = await apiGet<{ photos: ConditionPhoto[]; approvals: Approvals }>(`/api/agreements/photos?agreementId=${id}`);
    if (r.ok && r.data) { setDocPhotos(r.data.photos || []); setDocApprovals(r.data.approvals); }
  };
  const openFull = async (id: string, t?: "document" | "sign" | "edit" | "photos" | "approved") => {
    if (!t) t = approvedOnly || role === "landlord" ? "approved" : "document";
    const r = await apiGet<AgreementRow>(`/api/agreements?id=${id}`);
    if (r.ok && r.data) { setOpen(r.data); setTab(t); setSig(""); setAgree(false); setCaretakerNotPresent(!!r.data.caretakerNotPresent); setCaretakerName(r.data.caretakerName || ""); setEdit({ ...r.data }); setDocPhotos([]); setDocApprovals(null); setTickApprove(false); loadPhotos(id); }
    else showToast(`❌ ${r.error}`);
  };
  const refreshOpen = async (row?: AgreementRow) => { if (row) { setOpen(row); setEdit({ ...row }); } await load(); };

  const eligibleTenants = useMemo(() => tenants.filter(t => (!plotScope || t.plotName === plotScope) && (t.status === "Active" || t.status === "Notice Given")).sort((a, b) => a.plotName.localeCompare(b.plotName) || a.houseNo.localeCompare(b.houseNo, undefined, { numeric: true })), [tenants, plotScope]);
  const visible = useMemo(() => list.filter(a => filter === "all" ? true
    : filter === "landlordPending" ? (!!a.agentStampedAt && !a.landlordApprovedAt && !a.landlordSignature && a.status !== "Voided")
    : filter === "landlordApproved" ? (!!(a.landlordApprovedAt || a.landlordSignature) && a.status !== "Voided")
    : filter === "pending" ? (a.status !== "Fully Approved & Executed" && a.status !== "Completed" && a.status !== "Voided")
    : a.status === filter), [list, filter]);

  async function createAgreement() {
    if (!createTenantId) { showToast("Select a tenant to draft the agreement for"); return; }
    const r = await apiPost<AgreementRow>("/api/agreements", { tenantId: createTenantId });
    if (r.ok && r.data) { showToast(`📝 Agreement ${r.data.refNo} drafted — check details, then send for signing`); setCreateTenantId(""); await load(); openFull(r.data.id, role === "admin" ? "edit" : "document"); }
    else showToast(`❌ ${r.error}`);
  }
  async function saveEdit() {
    if (!open) return;
    const r = await apiPut<AgreementRow>("/api/agreements", { id: open.id, ...edit, monthlyRent: Number(edit.monthlyRent) || 0, deposit: Number(edit.deposit) || 0 });
    if (r.ok && r.data) { showToast("✓ Agreement details saved"); refreshOpen(r.data); setTab("document"); } else showToast(`❌ ${r.error}`);
  }
  async function sign(party: "caretaker" | "landlord" | "agent" | "tenant", extra: any = {}) {
    if (!open) return;
    const r = await apiPost<AgreementRow>("/api/agreements/sign", { id: open.id, party, signature: sig || undefined, ...extra });
    if (r.ok && r.data) { showToast(party === "agent" ? "✅ Stamped — agreement completed" : party === "caretaker" && extra.notPresent ? "Recorded: caretaker not present" : `✍️ ${party} signature saved`); setSig(""); setAgree(false); refreshOpen(r.data); setTab("document"); }
    else showToast(`❌ ${r.error}`);
  }
  async function uploadScan(f: File) {
    if (!open) return;
    if (f.size > 5 * 1024 * 1024) { showToast("File too large — keep under 5 MB"); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      const r = await apiPost<AgreementRow>("/api/agreements/sign", { id: open.id, party: "offline", scanData: reader.result, scanName: f.name, signedParties: scanParties });
      if (r.ok && r.data) { showToast("📎 Signed scan uploaded — routed to Landlord & Admin"); refreshOpen(r.data); } else showToast(`❌ ${r.error}`);
    };
    reader.readAsDataURL(f);
  }
  /** One-tap approvals: caretaker witness, agent stamp, landlord approval, or in-office tenant execution. */
  async function oneTap(party: "tenant" | "caretaker" | "agent" | "landlord" | "approve", extra: any = {}) {
    if (!open) return;
    setBusy2(true);
    const r = await apiPost<AgreementRow>("/api/agreements/sign", { id: open.id, party, ...extra });
    setBusy2(false);
    if (r.ok && r.data) {
      setSig(""); setOfficeId("");
      const msg = party === "agent" || party === "approve" ? "✅ Approved & auto-stamped — forwarded to the Landlord"
        : party === "landlord" ? "✅ Landlord approved — Fully Approved & Executed"
        : party === "caretaker" ? (extra.notPresent ? "Recorded: Caretaker not present" : "✓ Caretaker witness APPROVED")
        : "✓ Tenant execution recorded";
      showToast(msg); refreshOpen(r.data); await loadPhotos(open!.id);
    } else showToast(`❌ ${r.error}`);
  }
  const agreementLink = (a: AgreementRow) => `${window.location.origin}/agreement?agreement=${encodeURIComponent(a.refNo)}`;
  const agreementMessage = (a: AgreementRow) => `Hello ${a.tenantName}, your Residential Tenancy Agreement ${a.refNo} for House ${a.houseNo}, ${a.plotName} is ready.\n\nOpen this link on your phone to review and execute it:\n${agreementLink(a)}\n\nYou can sign with a drawn signature and/or enter your National ID. The terms, rent, utilities and Move-In/Move-Out condition photos are all shown.\n\n— ${settings.agencyName} • ${settings.managerName} ${settings.phone}`;
  const landlordRouteMessage = (a: AgreementRow) => `Hello ${a.landlordName || "Landlord"}, agreement ${a.refNo} for House ${a.houseNo}, ${a.plotName} (tenant ${a.tenantName}) has been officially STAMPED by ${settings.agencyName} and is awaiting your one-tap approval.\n\nOpen: ${agreementLink(a)}&party=landlord\n\n— ${settings.managerName} ${settings.phone}`;
  const signUrl = (a: AgreementRow, party: "tenant" | "landlord") => `${window.location.origin}/sign/${party === "tenant" ? a.tenantToken : a.landlordToken}`;
  const linkMessage = (a: AgreementRow, party: "tenant" | "landlord") => party === "tenant"
    ? `Hello ${a.tenantName}, your Residential Tenancy Agreement (${a.refNo}) for House ${a.houseNo}, ${a.plotName} is ready to sign.\n\n1) Open: ${signUrl(a, "tenant")}\n2) Enter your National ID to verify\n3) Tick "I agree" and sign on screen\n\nYou can also download the A4 PDF from the same page. — ${settings.agencyName} • ${settings.managerName} ${settings.phone}`
    : `Hello ${a.landlordName || "Landlord"}, tenancy agreement ${a.refNo} for House ${a.houseNo}, ${a.plotName} (tenant ${a.tenantName}) has been signed by the tenant and awaits your signature.\n\nSign here: ${signUrl(a, "landlord")}\n\n— ${settings.agencyName} • ${settings.managerName} ${settings.phone}`;
  const copy = (txt: string, msg: string) => { navigator.clipboard.writeText(txt); showToast(msg); };
  const pdfUrl = (a: AgreementRow, inline = false) => `/api/agreements/${a.id}/pdf${inline ? "?download=0" : ""}`;
  const printDoc = () => { setTab("document"); setTimeout(() => window.print(), 150); };

  const canCreate = role !== "landlord";
  // Tenant details may be edited on the Agency device (Admin) or, before the tenant executes, by the on-site Caretaker.
  // The Landlord is always read-only.
  const canEdit = role === "admin" || (role === "caretaker" && !!open && !open.tenantSignedAt && !open.tenantSignature);
  // Landlord-facing approval queue
  const awaitingLandlord = list.filter(a => a.agentStampedAt && !a.landlordApprovedAt && !a.landlordSignature && a.status !== "Voided");
  const landlordApprovedList = list.filter(a => (a.landlordApprovedAt || a.landlordSignature) && a.status !== "Voided");
  const canUploadScan = role !== "landlord";

  return (
    <div className="space-y-4">
      {/* Header + create */}
      <div className={`bg-white rounded-2xl border border-slate-200 p-5 shadow-sm ${photosOnly ? "hidden" : ""}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-extrabold text-slate-900 text-lg">📝 Residential Tenancy Agreements{plotScope ? ` — ${plotScope}` : ""}</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {role === "landlord"
                ? <>AMBUA NEST REALTY — Republic of Kenya standard residential lease. Read-only. Stamped agreements awaiting your approval appear in the <b className="text-emerald-700">Approved</b> tab — one tap executes them.</>
                : <>AMBUA NEST REALTY — Republic of Kenya standard residential lease. Tenant → Caretaker witness (optional) → Agent stamp (automatic) → Landlord one-tap approval. Tenant details are editable on the agency device; the tenant link is sign-only.</>}
            </p>
            {role === "landlord" && awaitingLandlord.length > 0 && <div className="mt-2 inline-flex items-center gap-2 bg-emerald-50 border-2 border-emerald-500 text-emerald-900 rounded-xl px-3 py-2 text-xs font-extrabold">🔔 {awaitingLandlord.length} agreement{awaitingLandlord.length > 1 ? "s" : ""} awaiting your approval <button onClick={() => openFull(awaitingLandlord[0].id, "approved")} className="bg-emerald-600 text-white px-2.5 py-1 rounded-lg">Review &amp; Approved</button></div>}
          </div>
          {canCreate && (
            <div className="flex gap-2">
              <select value={createTenantId} onChange={e => setCreateTenantId(e.target.value)} className="border border-slate-300 rounded-xl px-3 py-2.5 text-sm outline-none min-w-[240px]">
                <option value="">Draft new agreement for tenant…</option>
                {eligibleTenants.map(t => <option key={t.id} value={t.id}>{plotScope ? "" : `${t.plotName} • `}H{t.houseNo} — {t.fullName}</option>)}
              </select>
              <button onClick={createAgreement} className="bg-[#0F3D2E] text-white font-bold px-4 py-2.5 rounded-xl text-sm">+ Draft</button>
            </div>
          )}
        </div>
        <div className="flex gap-1.5 mt-3 flex-wrap">
          {[["all", "All"], ["landlordPending", "✅ Awaiting my approval"], ["landlordApproved", "✅ I approved"], ["pending", "In progress"], ["Awaiting Tenant", "Awaiting Tenant"], ["Signed by Tenant — Awaiting Agent Stamp & Caretaker Witness", "Awaiting Stamp"], ["Stamped by Agent — Awaiting Landlord Approval", "Awaiting Landlord"], ["Fully Approved & Executed", "Fully Approved"]].map(([v, l]) => <button key={v} onClick={() => setFilter(v)} className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${filter === v ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white text-slate-600 border-slate-200"}`}>{l} ({v === "all" ? list.length : v === "pending" ? list.filter(a => a.status !== "Completed" && a.status !== "Voided").length : list.filter(a => a.status === v).length})</button>)}
          <button onClick={load} className="ml-auto text-[11px] font-bold bg-slate-100 px-2.5 py-1 rounded-lg">↻ Refresh</button>
        </div>
      </div>

      {/* List */}
      <div className={`bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden ${photosOnly ? "hidden" : ""}`}>
        <table className="w-full text-sm min-w-[760px]">
          <thead className="bg-slate-50 text-slate-500 text-xs uppercase"><tr><th className="text-left px-4 py-3">Ref</th><th className="text-left px-3 py-3">Tenant / Unit</th><th className="text-left px-3 py-3">Terms</th><th className="text-center px-3 py-3">Signatures</th><th className="text-center px-3 py-3">Status</th><th className="text-center px-3 py-3">Actions</th></tr></thead>
          <tbody>
            {visible.map(a => (
              <tr key={a.id} className="border-t border-slate-100 hover:bg-slate-50">
                <td className="px-4 py-3 font-mono text-xs font-bold">{a.refNo}<div className="text-[10px] text-slate-400 font-sans">{new Date(a.createdAt).toLocaleDateString("en-KE")}</div></td>
                <td className="px-3 py-3"><div className="font-semibold">{a.tenantName}</div><div className="text-xs text-slate-500">H{a.houseNo} • {a.plotName} • {a.unitType}{role !== "caretaker" && a.tenantPhone ? ` • ${a.tenantPhone}` : ""}</div></td>
                <td className="px-3 py-3 text-xs">{ksh(a.monthlyRent)}/mo • dep {ksh(a.deposit)}<div className="text-slate-500">💧{a.waterType} ⚡{a.powerType} • from {a.startDate}</div></td>
                <td className="px-3 py-3 text-center text-xs whitespace-nowrap">
                  <span title="Tenant" className={a.hasTenantSignature || a.tenantSignature ? "text-emerald-600" : "text-slate-300"}>👤✓</span> <span title="Caretaker" className={a.hasCaretakerSignature || a.caretakerSignature ? "text-emerald-600" : a.caretakerNotPresent ? "text-slate-400 line-through" : "text-slate-300"}>🧑‍🔧✓</span> <span title="Landlord" className={a.hasLandlordSignature || a.landlordSignature ? "text-emerald-600" : "text-slate-300"}>🏠✓</span> <span title="Stamp" className={a.agentStampedAt ? "text-emerald-600" : "text-slate-300"}>🔏✓</span>{(a.hasOfflineScan || a.offlineScanData) && <span className="ml-1" title="Signed scan uploaded">📎</span>}
                </td>
                <td className="px-3 py-3 text-center">
                    <span className={`inline-block text-[10px] font-extrabold px-2 py-1 rounded-full border ${STATUS_CLS[a.status] || "bg-slate-100"}`} title={a.status}>{statusText(a.status)}</span>
                    {(role === "landlord" || role === "admin") && <div className={`mt-1 inline-block text-[9.5px] font-extrabold px-1.5 py-0.5 rounded-full border ${STAGE_CLS[stageOf(a)]}`}>{stageOf(a) === "Ready for Landlord Tick Approval" ? "🔔 READY FOR YOUR TICK" : stageOf(a)}</div>}
                  </td>
                <td className="px-3 py-3 text-center whitespace-nowrap">
                  {(role === "landlord" || role === "admin") && stageOf(a) === "Ready for Landlord Tick Approval" && (
                    <button disabled={busy2} onClick={async () => { setBusy2(true); const r = await apiPost<AgreementRow>("/api/agreements/sign", { id: a.id, party: "landlord", approved: true }); setBusy2(false); if (r.ok && r.data) { showToast("✅ Approved — Fully Approved & Executed"); load(); } else showToast(`❌ ${r.error}`); }} className="text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 rounded-lg mr-1 shadow">✓ Tick to Approve</button>
                  )}
                  <button onClick={() => openFull(a.id)} className={`text-xs font-bold px-2.5 py-1.5 rounded-lg mr-1 ${role === "landlord" && stageOf(a) === "Ready for Landlord Tick Approval" ? "bg-slate-900 text-white" : "bg-slate-900 text-white"}`}>Open</button>
                  <a href={pdfUrl(a)} className="text-xs font-bold bg-emerald-600 text-white px-2.5 py-1.5 rounded-lg mr-1">⬇ PDF</a>
                  {role === "admin" && !a.tenantSignature && !a.hasTenantSignature && a.status !== "Voided" && <button onClick={async () => { if (!confirm(`Delete draft ${a.refNo}?`)) return; const r = await apiDelete(`/api/agreements?id=${a.id}`); if (r.ok) { showToast("Draft deleted"); load(); } else showToast(`❌ ${r.error}`); }} className="text-xs font-bold bg-red-50 text-red-700 border border-red-200 px-2.5 py-1.5 rounded-lg">Delete</button>}
                </td>
              </tr>
            ))}
            {visible.length === 0 && <tr><td colSpan={6} className="text-center py-10 text-slate-400">{loading ? "Loading…" : canCreate ? "No agreements yet — draft one for a tenant above" : "No agreements for your plots yet"}</td></tr>}
          </tbody>
        </table>
      </div>

      {/* Viewer / signing modal */}
      {/* Caretaker / Admin: House Photos quick launcher (pick an agreement → photos tab) */}
      {(role === "caretaker" || role === "admin") && (
        <div className="bg-white rounded-2xl border-2 border-amber-300 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="font-extrabold text-slate-900">📷 House Photos — Move-In / Move-Out</div>
            <div className="text-xs text-slate-600">Upload timestamped, tamper-proof condition photos. They lock automatically once the tenant approves at signing.</div>
          </div>
          <div className="flex gap-2 flex-wrap">
            <select value={photoAgreementId} onChange={e => setPhotoAgreementId(e.target.value)} className="border border-slate-300 rounded-xl px-3 py-2.5 text-xs outline-none min-w-[220px]">
              <option value="">Choose agreement / house…</option>
              {list.filter(a => a.status !== "Voided").map(a => <option key={a.id} value={a.id}>{a.refNo} • H{a.houseNo}{role === "admin" ? ` • ${a.plotName}` : ""}</option>)}
            </select>
            <button disabled={!photoAgreementId} onClick={() => photoAgreementId && openFull(photoAgreementId, "photos")} className="bg-amber-500 text-[#0F3D2E] font-extrabold px-4 py-2.5 rounded-xl text-xs disabled:opacity-50">Open House Photos</button>
          </div>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 bg-black/70 z-[9999] flex items-start justify-center p-2 sm:p-4 overflow-y-auto no-print-overlay" onClick={() => setOpen(null)}>
          <div className="bg-slate-50 rounded-2xl w-full max-w-5xl shadow-2xl my-4 sm:my-6" onClick={e => e.stopPropagation()}>
            {(role === "landlord" || role === "admin") && stageOf(open) === "Ready for Landlord Tick Approval" && (
              <div className="no-print bg-emerald-600 text-white px-4 py-3 rounded-t-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="flex items-start gap-3 cursor-pointer select-none">
                  <input type="checkbox" checked={tickApprove} onChange={e => setTickApprove(e.target.checked)} className="mt-0.5 w-6 h-6 accent-white shrink-0" />
                  <span className="font-extrabold text-sm sm:text-base leading-tight">✓ Tick to Approve Agreement — {open.landlordName || "Landlord"}<span className="block text-[11px] font-semibold text-emerald-100">Tap the box, then press Approve. Ref {open.refNo} • H{open.houseNo} • {open.plotName}</span></span>
                </label>
                <button disabled={busy2 || !tickApprove} onClick={() => oneTap("landlord", { approved: true })} className="shrink-0 bg-white text-emerald-800 font-extrabold px-5 py-3 rounded-xl text-sm disabled:opacity-50">✓ Approve Agreement</button>
              </div>
            )}
            <div className="p-3 sm:p-4 border-b border-slate-200 bg-white rounded-t-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print sticky top-0 z-20 shadow-sm">
              <div>
                <div className="font-extrabold text-slate-900">{open.refNo} <span className={`ml-2 text-[10px] font-extrabold px-2 py-1 rounded-full ${STATUS_CLS[open.status] || "bg-slate-100"}`} title={open.status}>{statusText(open.status)}</span></div>
                <div className="text-xs text-slate-500">{open.tenantName} • House {open.houseNo} • {open.plotName} • {open.unitType}</div>
              </div>
              <div className="flex gap-1.5 flex-wrap">
                {role === "admin" && <span className="text-[10px] font-extrabold bg-amber-100 text-amber-800 px-2 py-2 rounded-lg" title="You are on the agency device">📱 AGENCY DEVICE — editable &amp; sign here</span>}
                {role === "landlord" && <span className="text-[10px] font-extrabold bg-emerald-100 text-emerald-800 px-2 py-2 rounded-lg">👑 LANDLORD — read-only + Approved tab</span>}
                <button onClick={() => setTab("document")} className={`text-xs font-bold px-3 py-2 rounded-lg ${tab === "document" ? "bg-[#0F3D2E] text-white" : "bg-slate-100"}`}>📄 Document</button>
                {role !== "landlord" || !open.landlordSignature ? <button onClick={() => setTab("sign")} className={`text-xs font-bold px-3 py-2 rounded-lg ${tab === "sign" ? "bg-[#0F3D2E] text-white" : "bg-slate-100"}`}>✍️ Sign / Send</button> : null}
                <button onClick={() => setTab("photos")} className={`text-xs font-bold px-3 py-2 rounded-lg ${tab === "photos" ? "bg-[#0F3D2E] text-white" : "bg-slate-100"}`}>📷 Condition Photos{docPhotos.length ? ` (${docPhotos.length})` : ""}</button>
                {(role === "landlord" || role === "admin") && <button onClick={() => setTab("approved")} className={`text-xs font-bold px-3 py-2 rounded-lg ${tab === "approved" ? "bg-emerald-600 text-white" : "bg-emerald-50 text-emerald-800"}`}>✅ Approved{!open.landlordApprovedAt && !open.landlordSignature ? " (action needed)" : ""}</button>}
                {canEdit && open.status !== "Fully Approved & Executed" && open.status !== "Completed" && <button onClick={() => setTab("edit")} className={`text-xs font-bold px-3 py-2 rounded-lg ${tab === "edit" ? "bg-[#0F3D2E] text-white" : "bg-slate-100"}`}>✏️ Details</button>}
                <a href={pdfUrl(open)} className="text-xs font-bold bg-emerald-600 text-white px-3 py-2 rounded-lg">⬇ Download PDF (A4)</a>
                <button onClick={printDoc} className="text-xs font-bold bg-slate-900 text-white px-3 py-2 rounded-lg">🖨 Print Hard Copy</button>
                <button onClick={() => setOpen(null)} className="w-8 h-8 rounded-full bg-slate-100 font-bold">×</button>
              </div>
            </div>

            <div className="p-3 sm:p-5">
              {tab === "document" && <div id="agreement-print"><AgreementDocument a={open} logoSrc={logoSrc} stampSrc={stampSrc} agentPhone={settings.phone} photos={docPhotos} approvals={docApprovals} /></div>}
              {tab === "photos" && <ConditionPhotos agreementId={open.id} role={role} houseNo={open.houseNo} plotName={open.plotName} tenantName={open.tenantName} uploaderName={settings.managerName} showToast={showToast} onChanged={() => loadPhotos(open.id)} />}

              {tab === "edit" && canEdit && (
                <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <h4 className="font-extrabold">Agreement details {role === "caretaker" && <span className="text-xs font-semibold text-amber-700">(caretaker may edit tenant ID / phone / caretaker name before the tenant signs)</span>}</h4>
                  <div className="grid sm:grid-cols-3 gap-3 text-sm">
                    {role === "admin" && <>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Agreement date</span><input type="date" value={edit.agreementDate || ""} onChange={e => setEdit({ ...edit, agreementDate: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Lease start date</span><input type="date" value={edit.startDate || ""} onChange={e => setEdit({ ...edit, startDate: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Unit Type</span><select value={edit.unitType} onChange={e => setEdit({ ...edit, unitType: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2">{UNIT_TYPE_OPTIONS.map(u => <option key={u}>{u}</option>)}</select></label>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Building / Estate</span><input value={edit.building || ""} onChange={e => setEdit({ ...edit, building: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Town / Location</span><input value={edit.town || ""} onChange={e => setEdit({ ...edit, town: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Monthly rent (KSh)</span><input type="number" value={edit.monthlyRent ?? ""} onChange={e => setEdit({ ...edit, monthlyRent: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Security deposit (KSh)</span><input type="number" value={edit.deposit ?? ""} onChange={e => setEdit({ ...edit, deposit: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Water billing</span><select value={edit.waterType} onChange={e => setEdit({ ...edit, waterType: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2">{["Prepaid", "Postpaid", "Metered", "Fixed", "Included"].map(u => <option key={u}>{u}</option>)}</select></label>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Electricity billing</span><select value={edit.powerType} onChange={e => setEdit({ ...edit, powerType: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2">{["Prepaid", "Postpaid", "Metered", "Fixed", "Included"].map(u => <option key={u}>{u}</option>)}</select></label>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Landlord full name</span><input value={edit.landlordName || ""} onChange={e => setEdit({ ...edit, landlordName: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Landlord ID / Reg No.</span><input value={edit.landlordIdNo || ""} onChange={e => setEdit({ ...edit, landlordIdNo: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Landlord phone</span><input value={edit.landlordPhone || ""} onChange={e => setEdit({ ...edit, landlordPhone: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Pay bank</span><input value={edit.payBank || ""} onChange={e => setEdit({ ...edit, payBank: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Paybill / Till / Account No.</span><input value={edit.payNumber || ""} onChange={e => setEdit({ ...edit, payNumber: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Account / Account name</span><input value={`${edit.payAccount || ""}`} onChange={e => setEdit({ ...edit, payAccount: e.target.value })} placeholder="Account" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /><input value={edit.payAccountName || ""} onChange={e => setEdit({ ...edit, payAccountName: e.target.value })} placeholder="Account name" className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Tenant full name</span><input value={edit.tenantName || ""} onChange={e => setEdit({ ...edit, tenantName: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                      <label className="block"><span className="text-xs font-bold text-slate-600">Agent name</span><input value={edit.agentName || ""} onChange={e => setEdit({ ...edit, agentName: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                    </>}
                    <label className="block"><span className="text-xs font-bold text-slate-600">Tenant National ID</span><input value={edit.tenantIdNo || ""} onChange={e => setEdit({ ...edit, tenantIdNo: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                    <label className="block"><span className="text-xs font-bold text-slate-600">Tenant phone</span><input value={edit.tenantPhone || ""} onChange={e => setEdit({ ...edit, tenantPhone: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                    <label className="block"><span className="text-xs font-bold text-slate-600">Caretaker name (witness)</span><input value={edit.caretakerName || ""} onChange={e => setEdit({ ...edit, caretakerName: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                    <label className="block sm:col-span-3"><span className="text-xs font-bold text-slate-600">Notes</span><input value={edit.notes || ""} onChange={e => setEdit({ ...edit, notes: e.target.value })} className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2" /></label>
                  </div>
                  <div className="flex gap-2"><button onClick={saveEdit} className="bg-[#0F3D2E] text-white font-bold px-5 py-2.5 rounded-xl text-sm">Save details</button>{role === "admin" && open.status !== "Voided" && <button onClick={async () => { const reason = prompt("Reason for voiding this agreement:"); if (reason === null) return; const r = await apiPut<AgreementRow>("/api/agreements", { id: open.id, action: "void", reason }); if (r.ok && r.data) { showToast("Agreement voided"); refreshOpen(r.data); } else showToast(`❌ ${r.error}`); }} className="bg-red-50 text-red-700 border border-red-200 font-bold px-4 py-2.5 rounded-xl text-sm">Void agreement</button>}</div>
                </div>
              )}

              {tab === "approved" && (
                <div className="bg-white rounded-2xl border-2 border-emerald-300 p-5 space-y-4">
                  <div>
                    <h4 className="font-extrabold text-lg text-emerald-900">✅ Approved — Landlord sign-off</h4>
                    <p className="text-xs text-slate-600 mt-1">Agreements stamped by Ambua Nest Realty are routed here. Tap <b>Approved</b> once to execute — your name and the date/time are recorded and the status becomes <b>Fully Approved &amp; Executed</b> in every view and in the A4 PDF.</p>
                  </div>
                  {open.landlordApprovedAt || open.landlordSignature ? (
                    <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-4">
                      <div className="text-3xl">🔏</div>
                      <div className="font-extrabold text-emerald-900 mt-1">APPROVED — {open.landlordName || "Landlord"}</div>
                      <div className="text-xs text-emerald-800 mt-0.5">{fmtDateTime(open.landlordApprovedAt || open.landlordSignedAt)} • Ref {open.refNo}</div>
                      <div className="text-xs font-extrabold text-emerald-700 mt-2">FULLY APPROVED &amp; EXECUTED</div>
                      <div className="flex gap-2 flex-wrap mt-3">
                        <a href={pdfUrl(open)} className="text-xs font-bold bg-emerald-700 text-white px-3 py-2 rounded-lg">⬇ Download executed PDF</a>
                        <button onClick={printDoc} className="text-xs font-bold bg-slate-900 text-white px-3 py-2 rounded-lg">🖨 Print hard copy</button>
                      </div>
                    </div>
                  ) : open.agentStampedAt ? (
                    <div className="bg-amber-50 border border-amber-300 rounded-xl p-4">
                      <div className="font-extrabold text-amber-900">⏳ Awaiting your approval</div>
                      <div className="text-xs text-slate-600 mt-1">Tenant {open.tenantName} has executed and Ambua Nest Realty applied the official stamp on {fmtDateTime(open.agentStampedAt)} (Ref {open.refNo}).</div>
                      <label className="mt-3 flex items-start gap-3 cursor-pointer select-none bg-white border-2 border-emerald-500 rounded-xl p-3">
                        <input type="checkbox" checked={tickApprove} onChange={e => setTickApprove(e.target.checked)} className="mt-0.5 w-6 h-6 accent-emerald-600 shrink-0" />
                        <span className="text-sm font-extrabold text-emerald-900 leading-tight">✓ Tick to Approve Agreement
                          <span className="block text-[11px] font-semibold text-slate-600">I, {open.landlordName || "Landlord"}, approve the tenancy agreement for House {open.houseNo}, {open.plotName} (tenant {open.tenantName}). Ref {open.refNo}.</span>
                        </span>
                      </label>
                      <button disabled={busy2 || !tickApprove} onClick={() => oneTap("landlord", { approved: true })} className="mt-2 w-full bg-emerald-600 text-white font-extrabold py-4 rounded-xl text-base disabled:opacity-50">✓ Approved — Approve Agreement</button>
                      {!tickApprove && <p className="text-[11px] text-slate-500 mt-1 text-center">Tick the box above to enable the Approve button.</p>}
                      <p className="text-[11px] text-slate-500 mt-2">One tick + one tap. Your approval is timestamped against Ref {open.refNo}.</p>
                    </div>
                  ) : (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-600">Not yet routed to you — the agreement is awaiting the official Ambua Nest Realty stamp. You can review the terms and condition photos in the other tabs meanwhile.</div>
                  )}
                </div>
              )}

              {tab === "sign" && (
                <div className="grid lg:grid-cols-2 gap-4">
                  {/* Online links */}
                  {role !== "landlord" && (
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                      <h4 className="font-extrabold">🔗 Standalone agreement link</h4>
                      <p className="text-xs text-slate-500">One link for this agreement — opens the signing screen with no account or password. Works on the tenant's phone or yours.</p>
                      <div className="bg-[#0F3D2E] text-white rounded-xl p-3">
                        <div className="text-[11px] font-mono break-all text-emerald-200">{agreementLink(open)}</div>
                        <div className="flex gap-1.5 flex-wrap mt-2">
                          <button onClick={() => copy(agreementLink(open), "Agreement link copied")} className="text-[11px] font-bold bg-white text-[#0F3D2E] px-2.5 py-1.5 rounded-lg">📋 Copy Agreement Link</button>
                          {open.tenantPhone && <a href={waLink(open.tenantPhone, agreementMessage(open))} target="_blank" rel="noreferrer" className="text-[11px] font-bold bg-green-500 text-white px-2.5 py-1.5 rounded-lg">💬 Send Agreement Link via WhatsApp</a>}
                          {gatewayConfigured && open.tenantPhone && sendViaGateway && <button onClick={() => sendViaGateway(open.tenantPhone!, agreementMessage(open), "rent_management", open.tenantName, open.plotName)} className="text-[11px] font-bold bg-amber-500 text-[#0F3D2E] px-2.5 py-1.5 rounded-lg">📡 Auto-send via WhatsApp API</button>}
                          <a href={agreementLink(open)} target="_blank" rel="noreferrer" className="text-[11px] font-extrabold bg-amber-400 text-[#0F3D2E] px-2.5 py-1.5 rounded-lg">📱 Open Signing Mode on This Phone</a>
                        </div>
                        <div className="text-[10px] text-emerald-300/90 mt-1">Hand your phone to the tenant in person — they sign and submit straight back to the dashboard.</div>
                      </div>
                      <h4 className="font-extrabold mt-3">Per-party links</h4>
                      <p className="text-xs text-slate-500">Tenant executes first; the Landlord link becomes active after Ambua Nest Realty stamps &amp; routes the agreement.</p>
                      {(["tenant", "landlord"] as const).map(party => {
                        const phone = party === "tenant" ? open.tenantPhone : open.landlordPhone;
                        const done = party === "tenant" ? !!open.tenantSignature : !!open.landlordSignature;
                        return (
                          <div key={party} className={`border rounded-xl p-3 ${done ? "border-emerald-200 bg-emerald-50" : "border-slate-200"}`}>
                            <div className="flex justify-between items-center"><div className="font-bold text-sm">{party === "tenant" ? "👤 Tenant" : "🏠 Landlord"} — {party === "tenant" ? open.tenantName : open.landlordName || "name not set"}</div>{done && <span className="text-[10px] font-extrabold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">✓ signed {fmtDateTime(party === "tenant" ? open.tenantSignedAt : open.landlordSignedAt)}</span>}</div>
                            {!done && <>
                              <div className="font-mono text-[11px] text-slate-500 break-all mt-1">{signUrl(open, party)}</div>
                              <div className="flex gap-1.5 flex-wrap mt-2">
                                <button onClick={() => copy(signUrl(open, party), "Link copied")} className="text-xs font-bold bg-slate-100 px-3 py-1.5 rounded-lg">📋 Copy link</button>
                                {phone && <a href={waLink(phone, linkMessage(open, party))} target="_blank" rel="noreferrer" className="text-xs font-bold bg-green-500 text-white px-3 py-1.5 rounded-lg">💬 Send on WhatsApp</a>}
                                {gatewayConfigured && phone && sendViaGateway && <button onClick={() => sendViaGateway(phone!, linkMessage(open, party), "rent_management", party === "tenant" ? open.tenantName : open.landlordName || "", open.plotName)} className="text-xs font-bold bg-[#0F3D2E] text-white px-3 py-1.5 rounded-lg">📡 Auto-send via WhatsApp API</button>}
                                {!phone && <span className="text-[11px] text-amber-700">Add a phone number in Details to send.</span>}
                              </div>
                            </>}
                          </div>
                        );
                      })}
                      {role === "admin" && <button onClick={async () => { if (!confirm("Regenerate both links? Old links stop working.")) return; const r = await apiPut<AgreementRow>("/api/agreements", { id: open.id, action: "regenerate-links" }); if (r.ok && r.data) { showToast("Links regenerated"); refreshOpen(r.data); } }} className="text-[11px] font-bold text-slate-500 underline">Regenerate links</button>}
                    </div>
                  )}

                  {/* Offline: print + upload */}
                  {canUploadScan && (
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                      <h4 className="font-extrabold">🖨 Offline signing (print, pen-sign, upload)</h4>
                      <p className="text-xs text-slate-500">Print the agreement (blank or pre-filled), have the parties sign with a pen, then upload a clear photo or PDF scan. It routes to the Landlord and to Admin for the final stamp.</p>
                      <div className="flex gap-2 flex-wrap"><button onClick={printDoc} className="text-xs font-bold bg-slate-900 text-white px-3 py-2 rounded-lg">🖨 Print for pen signing</button><a href={pdfUrl(open)} className="text-xs font-bold bg-emerald-600 text-white px-3 py-2 rounded-lg">⬇ PDF to print</a></div>
                      <div className="text-xs font-bold text-slate-600">Who signed on the paper copy?</div>
                      <div className="flex gap-3 text-xs">{[["tenant", "Tenant"], ["caretaker", "Caretaker witness"], ["landlord", "Landlord"]].map(([v, l]) => <label key={v} className="flex items-center gap-1"><input type="checkbox" checked={scanParties.includes(v)} onChange={e => setScanParties(p => e.target.checked ? [...p, v] : p.filter(x => x !== v))} className="accent-emerald-600" /> {l}</label>)}</div>
                      <button onClick={() => scanRef.current?.click()} className="w-full bg-amber-500 text-[#0F3D2E] font-extrabold py-3 rounded-xl text-sm">📎 Upload signed photo / PDF</button>
                      <input ref={scanRef} type="file" accept="image/*,application/pdf" capture="environment" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) uploadScan(f); e.currentTarget.value = ""; }} />
                      {open.offlineScanData && <div className="text-[11px] text-emerald-700 font-bold">✓ Scan on file: {open.offlineScanName} ({fmtDateTime(open.offlineScanUploadedAt as any)})</div>}
                    </div>
                  )}

                  {/* In-app signature blocks for this role */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 lg:col-span-2">
                    <h4 className="font-extrabold">✍️ Sign in this view</h4>
                    {/* 2. Caretaker witness — ONE TAP */}
                    {(role === "caretaker" || role === "admin") && (
                      <div className="border border-slate-200 rounded-xl p-3">
                        <div className="flex justify-between items-center flex-wrap gap-2">
                          <div className="font-bold text-sm">2. Caretaker Witness {open.caretakerNotPresent && <span className="text-[10px] font-extrabold bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full ml-1">CARETAKER NOT PRESENT</span>}</div>
                          {open.caretakerApprovedAt || open.caretakerSignature ? <span className="text-[10px] font-extrabold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">✓ APPROVED {fmtDateTime(open.caretakerApprovedAt || open.caretakerSignedAt)}</span> : null}
                        </div>
                        <input value={caretakerName} onChange={e => setCaretakerName(e.target.value)} placeholder="Caretaker name" className="mt-2 w-full border border-slate-300 rounded-xl px-3 py-2 text-sm" />
                        <div className="flex flex-wrap gap-2 mt-2">
                          <button disabled={busy2} onClick={() => oneTap("caretaker", { approved: true, caretakerName })} className="bg-emerald-600 text-white font-extrabold px-4 py-2.5 rounded-xl text-sm disabled:opacity-50">✓ APPROVE — Confirm Witness</button>
                          <button onClick={() => oneTap("caretaker", { notPresent: true, caretakerName })} className="bg-slate-100 text-slate-700 font-bold px-3 py-2.5 rounded-xl text-sm">Caretaker Not Present</button>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1">One tap records "APPROVED" with the caretaker's name and date/time — no drawing needed.</p>
                      </div>
                    )}

                    {/* 4. Agent — one tap stamp, routes to Landlord */}
                    {role === "admin" && (
                      <div className="border-2 border-emerald-300 rounded-xl p-3 bg-emerald-50/50">
                        <div className="flex justify-between items-center flex-wrap gap-2">
                          <div className="font-bold text-sm">4. Agency / Agent &amp; Official Stamp (automatic) — {settings.agencyName}</div>
                          {open.agentStampedAt ? <span className="text-[10px] font-extrabold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">✓ STAMPED {fmtDateTime(open.agentStampedAt)}</span> : <span className="text-[10px] font-extrabold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">awaiting stamp</span>}
                        </div>
                        {!open.agentStampedAt ? (
                          <div>
                            <button disabled={busy2} onClick={() => oneTap("approve", { agentName: open.agentName || settings.managerName })} className="w-full bg-[#0F3D2E] text-white font-extrabold py-3.5 rounded-xl text-sm disabled:opacity-50">✅ Approve — Auto-Stamp &amp; Forward to {open.landlordName || "Landlord"}</button>
                            <p className="text-[11px] text-emerald-800 mt-1">The official "AMBUA NEST REALTY — APPROVED &amp; STAMPED" seal is applied automatically with your name, timestamp and Ref {open.refNo}, then forwarded.</p>
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-2 mt-2 items-center">
                            <span className="text-[11px] font-bold bg-white border border-emerald-300 text-emerald-800 px-2 py-1.5 rounded-lg">🔏 AMBUA NEST REALTY — APPROVED &amp; STAMPED • {open.agentName} • {open.refNo}</span>
                            {!open.landlordApprovedAt && open.landlordPhone && <a href={waLink(open.landlordPhone, landlordRouteMessage(open))} target="_blank" rel="noreferrer" className="text-[11px] font-bold px-2.5 py-1.5 rounded-lg text-white bg-green-500">💬 Notify Landlord via WhatsApp</a>}
                          </div>
                        )}
                        <p className="text-[11px] text-slate-500 mt-1">Requires tenant execution. Stamping automatically routes the agreement to the Landlord's dashboard for one-tap approval.</p>
                      </div>
                    )}

                    {/* 3. Landlord — one tap approval */}
                    {(role === "landlord" || role === "admin") && (
                      <div className="border border-slate-200 rounded-xl p-3">
                        <div className="flex justify-between items-center flex-wrap gap-2">
                          <div className="font-bold text-sm">3. Landlord Approval — {open.landlordName || "Landlord"}</div>
                          {open.landlordApprovedAt || open.landlordSignature ? <span className="text-[10px] font-extrabold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">✓ APPROVED {fmtDateTime(open.landlordApprovedAt || open.landlordSignedAt)}</span> : <span className="text-[10px] font-extrabold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">awaiting landlord</span>}
                        </div>
                        {!(open.landlordApprovedAt || open.landlordSignature) && (
                          open.agentStampedAt
                            ? <div className="mt-2 border-2 border-emerald-500 rounded-xl p-3 bg-emerald-50">
                                <label className="flex items-start gap-3 cursor-pointer select-none">
                                  <input type="checkbox" checked={tickApprove} onChange={e => setTickApprove(e.target.checked)} className="mt-0.5 w-6 h-6 accent-emerald-600 shrink-0" />
                                  <span className="text-sm font-extrabold text-emerald-900 leading-tight">✓ Tick to Approve Agreement<span className="block text-[11px] font-semibold text-slate-600">I, {open.landlordName || "Landlord"}, approve this tenancy agreement for House {open.houseNo}, {open.plotName}. Ref {open.refNo}.</span></span>
                                </label>
                                <button disabled={busy2 || !tickApprove} onClick={() => oneTap("landlord", { approved: true })} className="mt-2 w-full bg-emerald-600 text-white font-extrabold py-3.5 rounded-xl text-sm disabled:opacity-50">✓ APPROVED — Approve Agreement</button>
                                {!tickApprove && <p className="text-[11px] text-slate-500 mt-1 text-center">Tick the box above to enable approval.</p>}
                              </div>
                            : <div className="mt-2 text-[11px] bg-amber-50 border border-amber-200 text-amber-800 rounded-lg p-2">
                                <b>Awaiting Ambua Nest Realty's official stamp.</b> Current stage: <b>{stageOf(open)}</b>. The agreement is routed to {open.landlordName || "the Landlord"} with a one-tap tick as soon as the agent approves &amp; stamps it.
                              </div>
                        )}
                      </div>
                    )}

                    {/* 1. Admin: record tenant execution in office (signature and/or ID) */}
                    {role === "admin" && !open.tenantSignature && !open.tenantSignedAt && (
                      <div className="border border-slate-200 rounded-xl p-3">
                        <div className="font-bold text-sm">1. Tenant Execution — recorded in office</div>
                        <p className="text-[11px] text-slate-500 mt-1">The tenant can execute on their own link, or here in person: drawn signature and/or National ID.</p>
                        <input value={officeId} onChange={e => setOfficeId(e.target.value)} placeholder="National ID / Passport (optional if signing)" className="mt-2 w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
                        <div className="mt-2"><SignaturePad value="" onChange={setSig} height={130} label="Tenant signature (optional if ID entered)" /></div>
                        <button disabled={busy2 || (!sig && officeId.replace(/\D/g, "").length < 5)} onClick={() => oneTap("tenant", { signature: sig || undefined, idNumber: officeId || undefined, agree: true })} className="mt-2 bg-amber-500 text-[#0F3D2E] font-extrabold px-4 py-2.5 rounded-lg text-sm disabled:opacity-50">Save tenant execution</button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
