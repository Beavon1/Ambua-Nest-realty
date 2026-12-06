"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { apiGet, apiPost, apiPut, apiDelete } from "@/lib/safe-fetch";
import { UNIT_TYPE_OPTIONS, ksh, fmtDateTime } from "@/lib/agreement-text";
import AgreementDocument, { type DocAgreement } from "./AgreementDocument";
import SignaturePad from "./SignaturePad";
import ConditionPhotos, { type ConditionPhoto, type Approvals } from "./ConditionPhotos";

type Role = "admin" | "caretaker" | "landlord";
type TenantLite = { id: string; fullName: string; phone: string; plotName: string; houseNo: string; status: string; unitType?: string; nationalId?: string; monthlyRent: number; securityDeposit: number; waterType?: string; powerType?: string };
export type AgreementRow = DocAgreement & { id: string; tenantId: string | null; createdAt: string; offlineScanUploadedAt?: string | null; tenantToken?: string; landlordToken?: string; hasTenantSignature?: boolean; hasLandlordSignature?: boolean; hasCaretakerSignature?: boolean; hasAgentSignature?: boolean; hasOfflineScan?: boolean; agentStampedAt?: any; tenantIdVerified?: boolean };

const STATUS_CLS: Record<string, string> = { "Awaiting Tenant": "bg-amber-100 text-amber-800", "Awaiting Landlord": "bg-sky-100 text-sky-800", "Awaiting Agent Stamp": "bg-violet-100 text-violet-800", Completed: "bg-emerald-100 text-emerald-800", Voided: "bg-red-100 text-red-700", Draft: "bg-slate-100 text-slate-700" };

export default function AgreementPanel({ role, plotScope, tenants, settings, logoSrc, stampSrc, showToast, waLink, gatewayConfigured, sendViaGateway }: {
  role: Role; plotScope: string | null; tenants: TenantLite[]; settings: { agencyName: string; managerName: string; phone: string };
  logoSrc: string; stampSrc: string; showToast: (m: string) => void; waLink: (phone: string, text: string) => string;
  gatewayConfigured?: boolean; sendViaGateway?: (phone: string, message: string, category: "house_hunting" | "rent_management", clientName?: string, plotOrArea?: string) => Promise<boolean>;
}) {
  const [list, setList] = useState<AgreementRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<AgreementRow | null>(null);
  const [tab, setTab] = useState<"document" | "sign" | "edit" | "photos">("document");
  const [docPhotos, setDocPhotos] = useState<ConditionPhoto[]>([]);
  const [docApprovals, setDocApprovals] = useState<Approvals | null>(null);
  const [createTenantId, setCreateTenantId] = useState("");
  const [sig, setSig] = useState("");
  const [agree, setAgree] = useState(false);
  const [caretakerNotPresent, setCaretakerNotPresent] = useState(false);
  const [caretakerName, setCaretakerName] = useState("");
  const [edit, setEdit] = useState<any>({});
  const [scanParties, setScanParties] = useState<string[]>(["tenant", "landlord"]);
  const [filter, setFilter] = useState("all");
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
  const openFull = async (id: string, t: "document" | "sign" | "edit" | "photos" = "document") => {
    const r = await apiGet<AgreementRow>(`/api/agreements?id=${id}`);
    if (r.ok && r.data) { setOpen(r.data); setTab(t); setSig(""); setAgree(false); setCaretakerNotPresent(!!r.data.caretakerNotPresent); setCaretakerName(r.data.caretakerName || ""); setEdit({ ...r.data }); setDocPhotos([]); setDocApprovals(null); loadPhotos(id); }
    else showToast(`❌ ${r.error}`);
  };
  const refreshOpen = async (row?: AgreementRow) => { if (row) { setOpen(row); setEdit({ ...row }); } await load(); };

  const eligibleTenants = useMemo(() => tenants.filter(t => (!plotScope || t.plotName === plotScope) && (t.status === "Active" || t.status === "Notice Given")).sort((a, b) => a.plotName.localeCompare(b.plotName) || a.houseNo.localeCompare(b.houseNo, undefined, { numeric: true })), [tenants, plotScope]);
  const visible = useMemo(() => list.filter(a => filter === "all" ? true : filter === "pending" ? (a.status !== "Completed" && a.status !== "Voided") : a.status === filter), [list, filter]);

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
  const signUrl = (a: AgreementRow, party: "tenant" | "landlord") => `${window.location.origin}/sign/${party === "tenant" ? a.tenantToken : a.landlordToken}`;
  const linkMessage = (a: AgreementRow, party: "tenant" | "landlord") => party === "tenant"
    ? `Hello ${a.tenantName}, your Residential Tenancy Agreement (${a.refNo}) for House ${a.houseNo}, ${a.plotName} is ready to sign.\n\n1) Open: ${signUrl(a, "tenant")}\n2) Enter your National ID to verify\n3) Tick "I agree" and sign on screen\n\nYou can also download the A4 PDF from the same page. — ${settings.agencyName} • ${settings.managerName} ${settings.phone}`
    : `Hello ${a.landlordName || "Landlord"}, tenancy agreement ${a.refNo} for House ${a.houseNo}, ${a.plotName} (tenant ${a.tenantName}) has been signed by the tenant and awaits your signature.\n\nSign here: ${signUrl(a, "landlord")}\n\n— ${settings.agencyName} • ${settings.managerName} ${settings.phone}`;
  const copy = (txt: string, msg: string) => { navigator.clipboard.writeText(txt); showToast(msg); };
  const pdfUrl = (a: AgreementRow, inline = false) => `/api/agreements/${a.id}/pdf${inline ? "?download=0" : ""}`;
  const printDoc = () => { setTab("document"); setTimeout(() => window.print(), 150); };

  const canCreate = role !== "landlord";
  const canEdit = role === "admin" || (role === "caretaker" && open && !open.tenantSignature);
  const canUploadScan = role !== "landlord";

  return (
    <div className="space-y-4">
      {/* Header + create */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="font-extrabold text-slate-900 text-lg">📝 Residential Tenancy Agreements{plotScope ? ` — ${plotScope}` : ""}</h3>
            <p className="text-xs text-slate-500 mt-0.5">AMBUA NEST REALTY — Republic of Kenya standard residential lease. Four signature blocks: Tenant → Caretaker witness (optional) → Landlord → Agency stamp. Online signing via link, or print, pen-sign & upload.</p>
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
          {[["all", "All"], ["pending", "In progress"], ["Awaiting Tenant", "Awaiting Tenant"], ["Awaiting Landlord", "Awaiting Landlord"], ["Awaiting Agent Stamp", "Awaiting Stamp"], ["Completed", "Completed"]].map(([v, l]) => <button key={v} onClick={() => setFilter(v)} className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${filter === v ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white text-slate-600 border-slate-200"}`}>{l} ({v === "all" ? list.length : v === "pending" ? list.filter(a => a.status !== "Completed" && a.status !== "Voided").length : list.filter(a => a.status === v).length})</button>)}
          <button onClick={load} className="ml-auto text-[11px] font-bold bg-slate-100 px-2.5 py-1 rounded-lg">↻ Refresh</button>
        </div>
      </div>

      {/* List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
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
                <td className="px-3 py-3 text-center"><span className={`text-[10px] font-extrabold px-2 py-1 rounded-full ${STATUS_CLS[a.status] || "bg-slate-100"}`}>{a.status}</span></td>
                <td className="px-3 py-3 text-center whitespace-nowrap">
                  <button onClick={() => openFull(a.id)} className="text-xs font-bold bg-slate-900 text-white px-2.5 py-1.5 rounded-lg mr-1">Open</button>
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
      {open && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-start justify-center p-2 sm:p-4 overflow-y-auto no-print-overlay" onClick={() => setOpen(null)}>
          <div className="bg-slate-50 rounded-2xl w-full max-w-5xl shadow-2xl my-2" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b border-slate-200 bg-white rounded-t-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-3 no-print">
              <div>
                <div className="font-extrabold text-slate-900">{open.refNo} <span className={`ml-2 text-[10px] font-extrabold px-2 py-1 rounded-full ${STATUS_CLS[open.status] || "bg-slate-100"}`}>{open.status}</span></div>
                <div className="text-xs text-slate-500">{open.tenantName} • House {open.houseNo} • {open.plotName} • {open.unitType}</div>
              </div>
              <div className="flex gap-1.5 flex-wrap">
                <button onClick={() => setTab("document")} className={`text-xs font-bold px-3 py-2 rounded-lg ${tab === "document" ? "bg-[#0F3D2E] text-white" : "bg-slate-100"}`}>📄 Document</button>
                {role !== "landlord" || !open.landlordSignature ? <button onClick={() => setTab("sign")} className={`text-xs font-bold px-3 py-2 rounded-lg ${tab === "sign" ? "bg-[#0F3D2E] text-white" : "bg-slate-100"}`}>✍️ Sign / Send</button> : null}
                <button onClick={() => setTab("photos")} className={`text-xs font-bold px-3 py-2 rounded-lg ${tab === "photos" ? "bg-[#0F3D2E] text-white" : "bg-slate-100"}`}>📷 Condition Photos{docPhotos.length ? ` (${docPhotos.length})` : ""}</button>
                {canEdit && open.status !== "Completed" && <button onClick={() => setTab("edit")} className={`text-xs font-bold px-3 py-2 rounded-lg ${tab === "edit" ? "bg-[#0F3D2E] text-white" : "bg-slate-100"}`}>✏️ Details</button>}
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

              {tab === "sign" && (
                <div className="grid lg:grid-cols-2 gap-4">
                  {/* Online links */}
                  {role !== "landlord" && (
                    <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                      <h4 className="font-extrabold">🔗 Online signing links</h4>
                      <p className="text-xs text-slate-500">Each party gets a unique link. They verify their National ID, tick "I agree" and sign on screen. Send via WhatsApp.</p>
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
                    {/* Caretaker witness */}
                    {(role === "caretaker" || role === "admin") && (
                      <div className="border border-slate-200 rounded-xl p-3">
                        <div className="flex justify-between items-center flex-wrap gap-2"><div className="font-bold text-sm">2. Caretaker Witness Block (optional)</div>{open.caretakerSignature ? <span className="text-[10px] font-extrabold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">✓ witnessed {fmtDateTime(open.caretakerSignedAt)}</span> : open.caretakerNotPresent ? <span className="text-[10px] font-extrabold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">Caretaker not present</span> : null}</div>
                        <label className="flex items-center gap-2 mt-2 text-xs font-bold"><input type="checkbox" checked={caretakerNotPresent} onChange={e => setCaretakerNotPresent(e.target.checked)} className="accent-amber-600 w-4 h-4" /> Caretaker Not Present at Signing (signing continues without a witness)</label>
                        {!caretakerNotPresent && <>
                          <input value={caretakerName} onChange={e => setCaretakerName(e.target.value)} placeholder="Caretaker name" className="mt-2 w-full border border-slate-300 rounded-xl px-3 py-2 text-sm" />
                          <div className="mt-2"><SignaturePad value="" onChange={setSig} height={130} label="Caretaker signature" /></div>
                        </>}
                        <button onClick={() => caretakerNotPresent ? sign("caretaker", { notPresent: true, caretakerName }) : sign("caretaker", { caretakerName })} className="mt-2 bg-sky-600 text-white font-bold px-4 py-2 rounded-lg text-sm">{caretakerNotPresent ? "Record: not present" : "Save caretaker signature"}</button>
                      </div>
                    )}
                    {/* Landlord in-app */}
                    {(role === "landlord" || role === "admin") && !open.landlordSignature && (
                      <div className="border border-slate-200 rounded-xl p-3">
                        <div className="font-bold text-sm">3. Landlord Signature Block — {open.landlordName || "Landlord"}</div>
                        {!open.tenantSignature && !open.offlineScanData && <div className="text-[11px] text-amber-700 mt-1">Sequential signing: the tenant signs first.{role === "admin" ? " (Admin may still record an offline landlord signature.)" : ""}</div>}
                        <label className="flex items-center gap-2 mt-2 text-xs"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} className="accent-emerald-600 w-4 h-4" /> I, the Landlord, have read and agree to this Residential Tenancy Agreement.</label>
                        <div className="mt-2"><SignaturePad value="" onChange={setSig} height={140} label="Landlord signature" /></div>
                        <button disabled={!agree || !sig} onClick={() => sign("landlord", { mode: "online" })} className="mt-2 bg-[#0F3D2E] text-white font-bold px-4 py-2 rounded-lg text-sm disabled:opacity-50">Sign as Landlord</button>
                      </div>
                    )}
                    {/* Admin: record tenant offline signature + agent stamp */}
                    {role === "admin" && !open.tenantSignature && (
                      <div className="border border-slate-200 rounded-xl p-3">
                        <div className="font-bold text-sm">1. Tenant Signature Block — record an in-office / pen signature</div>
                        <div className="mt-2"><SignaturePad value="" onChange={setSig} height={130} label="Tenant signs here (in office)" /></div>
                        <button disabled={!sig} onClick={() => sign("tenant", { mode: "offline" })} className="mt-2 bg-amber-500 text-[#0F3D2E] font-bold px-4 py-2 rounded-lg text-sm disabled:opacity-50">Save tenant signature</button>
                      </div>
                    )}
                    {role === "admin" && (
                      <div className="border-2 border-emerald-300 rounded-xl p-3 bg-emerald-50/40">
                        <div className="font-bold text-sm">4. Agency / Agent & Official Stamp — {settings.agencyName}</div>
                        {open.agentStampedAt ? <div className="text-xs text-emerald-700 font-bold mt-1">✅ Stamped {fmtDateTime(open.agentStampedAt)} by {open.agentName}</div> : <>
                          <div className="text-[11px] text-slate-600 mt-1">Requires tenant + landlord signatures (or an uploaded signed scan). Applies "AMBUA NEST REALTY — APPROVED & STAMPED" with date and Ref {open.refNo}.</div>
                          <div className="mt-2"><SignaturePad value="" onChange={setSig} height={120} label={`Agent signature — ${open.agentName || settings.managerName}`} /></div>
                          <button onClick={() => sign("agent", { agentName: open.agentName || settings.managerName })} className="mt-2 bg-emerald-600 text-white font-extrabold px-4 py-2.5 rounded-lg text-sm">🔏 Apply Official Stamp & Complete</button>
                        </>}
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
