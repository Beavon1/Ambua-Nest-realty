"use client";
import { useEffect, useRef, useState } from "react";
import { apiGet, apiPost, apiDelete } from "@/lib/safe-fetch";
import { fmtDateTime, AGENCY_NAME } from "@/lib/agreement-text";
import OfficialStamp from "./OfficialStamp";

export type ConditionPhoto = { id: string; stage: "move_in" | "move_out" | string; imageData: string; sha256: string; bytes: number; caption: string | null; plotName: string; houseNo: string; uploaderRole: string; uploaderName: string | null; originalFileDate: string | null; originalFileName: string | null; deviceStampText: string | null; uploadedAt: string; locked: boolean; lockedAt: string | null };
export type StageApproval = { approvedAt: string | null; name: string | null; idNo: string; mode: string | null; manifestHash: string | null };
export type Approvals = { move_in: StageApproval; move_out: StageApproval };
type Role = "admin" | "caretaker" | "landlord" | "tenant";

export const STAGE_LABEL: Record<string, string> = { move_in: "Before Move-In", move_out: "Move-Out" };
export const roleLabel = (r: string) => (r === "admin" ? "Agent / Admin" : r === "caretaker" ? "Caretaker" : r);

/** Verify a data-URL image against its recorded SHA-256 in the browser (Web Crypto). */
export async function verifySha256(dataUrl: string, expected: string): Promise<boolean> {
  try {
    const b64 = dataUrl.split(",")[1] || "";
    const bin = atob(b64); const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const hex = Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("");
    return hex === expected;
  } catch { return false; }
}

/** Downsize + burn a permanent caption bar (device time • unit) INTO the pixels before upload. */
export function prepareImage(file: File, stampText: string, maxW = 1600): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxW / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale), h = Math.round(img.height * scale);
        const c = document.createElement("canvas"); c.width = w; c.height = h;
        const ctx = c.getContext("2d")!; ctx.drawImage(img, 0, 0, w, h);
        const barH = Math.max(26, Math.round(h * 0.055)); const fs = Math.max(11, Math.round(barH * 0.46));
        ctx.fillStyle = "rgba(15,61,46,0.86)"; ctx.fillRect(0, h - barH, w, barH);
        ctx.fillStyle = "#ffffff"; ctx.font = `bold ${fs}px Helvetica, Arial, sans-serif`; ctx.textBaseline = "middle";
        ctx.fillText(stampText, 10, h - barH / 2, w - 20);
        resolve({ dataUrl: c.toDataURL("image/jpeg", 0.82), width: w, height: h });
      };
      img.onerror = () => reject(new Error("Could not read image")); img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error("Could not read file")); reader.readAsDataURL(file);
  });
}

/** One photo card with the non-removable stamp overlay + verification badge. */
export function PhotoCard({ p, approval, canDelete, onDelete }: { p: ConditionPhoto; approval?: StageApproval; canDelete?: boolean; onDelete?: () => void }) {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => { let live = true; verifySha256(p.imageData, p.sha256).then(v => { if (live) setOk(v); }); return () => { live = false; }; }, [p.imageData, p.sha256]);
  const locked = p.locked || !!approval?.approvedAt;
  return (
    <figure className="break-inside-avoid rounded-xl overflow-hidden border border-slate-300 bg-slate-100 relative">
      <img src={p.imageData} alt={p.caption || `${STAGE_LABEL[p.stage] || p.stage} photo`} className="w-full h-56 object-cover block" />
      <figcaption className="absolute inset-x-0 top-0 bg-[#0F3D2E]/90 text-white text-[10px] leading-tight px-2 py-1 font-bold tracking-wide">📷 RECORDED {fmtDateTime(p.uploadedAt)} • H{p.houseNo} • {p.plotName}</figcaption>
      <div className="absolute inset-x-0 bottom-0 bg-black/70 text-white text-[9.5px] leading-tight px-2 py-1">
        <div>By {roleLabel(p.uploaderRole)}{p.uploaderName ? ` (${p.uploaderName})` : ""}{p.originalFileDate ? ` • File date ${fmtDateTime(p.originalFileDate)}` : ""}</div>
        <div className="font-mono truncate" title={p.sha256}>SHA-256 {p.sha256}</div>
      </div>
      <div className="absolute top-7 right-1.5 flex flex-col gap-1 items-end">
        {ok === null ? <span className="text-[9px] font-extrabold bg-slate-700 text-white px-1.5 py-0.5 rounded">verifying…</span> : ok ? <span className="text-[9px] font-extrabold bg-emerald-600 text-white px-1.5 py-0.5 rounded">✔ SHA-256 VERIFIED</span> : <span className="text-[9px] font-extrabold bg-red-600 text-white px-1.5 py-0.5 rounded">⚠ HASH MISMATCH</span>}
        {locked && <span className="text-[9px] font-extrabold bg-amber-400 text-[#0F3D2E] px-1.5 py-0.5 rounded">🔒 LOCKED</span>}
      </div>
      {p.caption && <div className="absolute left-1.5 top-7 max-w-[55%] text-[9.5px] bg-white/90 text-slate-800 px-1.5 py-0.5 rounded font-semibold truncate" title={p.caption}>{p.caption}</div>}
      {canDelete && !locked && <button onClick={onDelete} className="no-print absolute bottom-10 right-1.5 text-[10px] font-bold bg-red-600 text-white px-2 py-1 rounded">Remove</button>}
    </figure>
  );
}

export function ApprovalBadge({ s, label }: { s?: StageApproval; label: string }) {
  if (!s?.approvedAt) return <span className="inline-flex items-center gap-1 text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-300 px-2 py-1 rounded-full">⏳ {label}: awaiting tenant condition approval</span>;
  return (
    <div className="inline-flex flex-col gap-0.5 text-[10px] bg-emerald-50 border-2 border-emerald-600 text-emerald-900 px-3 py-1.5 rounded-xl">
      <span className="font-extrabold text-[11px]">🔒 {label}: APPROVED BY TENANT & LOCKED</span>
      <span>{s.name}{s.idNo ? ` (ID ${s.idNo})` : ""} • {fmtDateTime(s.approvedAt)} • {s.mode}</span>
      <span className="font-mono truncate max-w-[420px]" title={s.manifestHash || ""}>✔ Manifest SHA-256 {s.manifestHash}</span>
    </div>
  );
}

/**
 * Full Condition Photos section: upload (admin/caretaker), gallery, tenant approval controls.
 * role="tenant" is the public signing page (approve via token).
 */
export default function ConditionPhotos({ agreementId, token, role, houseNo, plotName, tenantName, tenantIdHint, requiresId, uploaderName, showToast, onChanged, compact }: {
  agreementId: string; token?: string; role: Role; houseNo: string; plotName: string; tenantName: string; tenantIdHint?: string; requiresId?: boolean; uploaderName?: string;
  showToast: (m: string) => void; onChanged?: (approvals: Approvals) => void; compact?: boolean;
}) {
  const [photos, setPhotos] = useState<ConditionPhoto[]>([]);
  const [approvals, setApprovals] = useState<Approvals | null>(null);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<"move_in" | "move_out">("move_in");
  const [caption, setCaption] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const [agree, setAgree] = useState(false);
  const [recName, setRecName] = useState(tenantName);
  const [recId, setRecId] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const load = async () => {
    const r = await apiGet<{ photos: ConditionPhoto[]; approvals: Approvals }>(`/api/agreements/photos?${token ? `token=${encodeURIComponent(token)}` : `agreementId=${agreementId}`}`);
    if (r.ok && r.data) { setPhotos(r.data.photos || []); setApprovals(r.data.approvals); onChanged?.(r.data.approvals); }
  };
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [agreementId, token]);

  const canUpload = role === "admin" || role === "caretaker";
  const canDelete = role === "admin";
  const canRecordApproval = role === "admin" || role === "caretaker";

  async function upload(files: FileList | null) {
    if (!files || !files.length) return;
    if (approvals?.[stage]?.approvedAt) { showToast("🔒 This stage is approved & locked — photos cannot be added"); return; }
    setBusy(true);
    let added = 0;
    for (const f of Array.from(files).slice(0, 12)) {
      try {
        const device = new Date();
        const stampText = `${STAGE_LABEL[stage].toUpperCase()} • H${houseNo} ${plotName} • device ${device.toLocaleString("en-KE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}`;
        const { dataUrl } = await prepareImage(f, stampText);
        const r = await apiPost<ConditionPhoto>("/api/agreements/photos", { agreementId, stage, imageData: dataUrl, caption, originalFileDate: f.lastModified ? new Date(f.lastModified).toISOString() : null, originalFileName: f.name, deviceStampText: stampText, uploaderName });
        if (r.ok && r.data) added++; else showToast(`❌ ${f.name}: ${r.error}`);
      } catch (e: any) { showToast(`❌ ${f.name}: ${e?.message || "failed"}`); }
    }
    setBusy(false); setCaption("");
    if (added) { showToast(`📷 ${added} photo${added > 1 ? "s" : ""} recorded with timestamp & SHA-256`); load(); }
  }
  async function remove(p: ConditionPhoto) {
    if (!confirm("Remove this photo? (Only possible before the tenant approves the stage.)")) return;
    const r = await apiDelete(`/api/agreements/photos?id=${p.id}`);
    if (r.ok) { showToast("Photo removed"); load(); } else showToast(`❌ ${r.error}`);
  }
  async function approveOnline(st: "move_in" | "move_out") {
    if (!agree) { showToast("Tick the confirmation box first"); return; }
    if (requiresId && !idNumber.trim()) { showToast("Enter your National ID to approve"); return; }
    setBusy(true);
    const r = await apiPost<any>("/api/agreements/photos/approve", { token, stage: st, idNumber, agree: true });
    setBusy(false);
    if (r.ok) { showToast(`🔒 ${STAGE_LABEL[st]} photos approved & locked`); setAgree(false); load(); } else showToast(`❌ ${r.error}`);
  }
  async function approveRecorded(st: "move_in" | "move_out") {
    if (!confirm(`Record that ${recName || tenantName} confirmed the ${STAGE_LABEL[st]} photos in person? This permanently LOCKS the photos for everyone, including Admin.`)) return;
    const r = await apiPost<any>("/api/agreements/photos/approve", { agreementId, stage: st, approvedName: recName || tenantName, approvedIdNo: recId, agree: true });
    if (r.ok) { showToast(`🔒 ${STAGE_LABEL[st]} photos approved & locked`); load(); } else showToast(`❌ ${r.error}`);
  }

  const stagePhotos = (st: string) => photos.filter(p => p.stage === st);
  return (
    <div className="space-y-4">
      {canUpload && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 no-print">
          <div className="flex flex-wrap items-center gap-2">
            <div className="font-extrabold text-sm">📷 Add condition photos</div>
            <div className="flex gap-1">{(["move_in", "move_out"] as const).map(st => <button key={st} onClick={() => setStage(st)} disabled={!!approvals?.[st]?.approvedAt} className={`text-xs font-bold px-3 py-1.5 rounded-lg border ${stage === st ? "bg-[#0F3D2E] text-white border-[#0F3D2E]" : "bg-white border-slate-200"} disabled:opacity-40`}>{STAGE_LABEL[st]}{approvals?.[st]?.approvedAt ? " 🔒" : ""}</button>)}</div>
            <input value={caption} onChange={e => setCaption(e.target.value)} placeholder="Caption (e.g. Kitchen sink, bedroom wall)" className="flex-1 min-w-[180px] border border-slate-300 rounded-lg px-3 py-1.5 text-xs" />
            <button onClick={() => fileRef.current?.click()} disabled={busy || !!approvals?.[stage]?.approvedAt} className="bg-amber-500 text-[#0F3D2E] font-extrabold px-4 py-2 rounded-lg text-xs disabled:opacity-50">{busy ? "Recording…" : "⬆ Upload / Take photos"}</button>
            <input ref={fileRef} type="file" accept="image/*" multiple capture="environment" className="hidden" onChange={e => { upload(e.target.files); e.currentTarget.value = ""; }} />
          </div>
          <div className="text-[11px] text-slate-500 mt-2">Each photo is timestamped on upload, fingerprinted with SHA-256 and stored append-only — existing photos are never overwritten. A date/time & unit bar is burned into the image. Once the tenant approves a stage, its photos lock permanently for all roles including Admin/Agent.</div>
        </div>
      )}

      {(["move_in", "move_out"] as const).map(st => {
        const list = stagePhotos(st); const ap = approvals?.[st];
        if (!list.length && role === "tenant") return null;
        return (
          <div key={st} className="bg-white rounded-2xl border border-slate-200 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-extrabold">{st === "move_in" ? "🏠 Before Move-In" : "🚪 Move-Out"} condition photos <span className="text-xs text-slate-500 font-semibold">({list.length})</span></div>
              <ApprovalBadge s={ap} label={STAGE_LABEL[st]} />
            </div>
            {ap?.approvedAt && <div className="mt-2 flex justify-end"><OfficialStamp kind="inspection" refCode={`ANR-INS-${st === "move_in" ? "IN" : "OUT"}-${houseNo}`} dateText={fmtDateTime(ap.approvedAt)} place={`H${houseNo} • ${plotName}`} size="sm" /></div>}
            {list.length === 0 ? <div className="text-xs text-slate-400 mt-2">No photos recorded for this stage yet.</div> : (
              <div className={`grid ${compact ? "grid-cols-2" : "grid-cols-2 md:grid-cols-3"} gap-3 mt-3`}>{list.map(p => <PhotoCard key={p.id} p={p} approval={ap} canDelete={canDelete} onDelete={() => remove(p)} />)}</div>
            )}

            {/* Tenant Condition Approval controls */}
            {list.length > 0 && !ap?.approvedAt && (
              <div className="mt-3 border-2 border-emerald-300 rounded-xl p-3 bg-emerald-50/50 no-print">
                <div className="font-extrabold text-sm text-emerald-900">✅ Tenant Condition Approval — {STAGE_LABEL[st]}</div>
                {role === "tenant" ? (
                  <>
                    <p className="text-xs text-slate-600 mt-1">Review every photo above. Approving confirms the recorded condition and permanently locks these photos.</p>
                    {requiresId && <input value={idNumber} onChange={e => setIdNumber(e.target.value)} inputMode="numeric" placeholder={`National ID (ends with ${tenantIdHint || "…"})`} className="mt-2 w-full border-2 border-slate-300 rounded-xl px-3 py-2.5 font-bold tracking-wider" />}
                    <label className="flex items-start gap-2 mt-2 text-xs"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} className="mt-0.5 w-4 h-4 accent-emerald-600" /> I, <b>{tenantName}</b>, confirm these {STAGE_LABEL[st].toLowerCase()} photos accurately show the condition of House {houseNo}, {plotName}, and I approve them.</label>
                    <button disabled={busy} onClick={() => approveOnline(st)} className="mt-2 w-full bg-emerald-600 text-white font-extrabold py-3 rounded-xl text-sm disabled:opacity-50">🔒 Approve {STAGE_LABEL[st]} Photos & Lock</button>
                  </>
                ) : canRecordApproval ? (
                  <>
                    <p className="text-xs text-slate-600 mt-1">Preferred: the tenant approves on their own signing link (ID-verified). If the tenant confirmed in person, record it here — this locks the photos for <b>everyone, including Admin/Agent</b>.</p>
                    <div className="grid sm:grid-cols-2 gap-2 mt-2"><input value={recName} onChange={e => setRecName(e.target.value)} placeholder="Tenant full name" className="border border-slate-300 rounded-lg px-3 py-2 text-sm" /><input value={recId} onChange={e => setRecId(e.target.value)} placeholder="Tenant National ID" className="border border-slate-300 rounded-lg px-3 py-2 text-sm" /></div>
                    <button onClick={() => approveRecorded(st)} className="mt-2 bg-emerald-600 text-white font-extrabold px-4 py-2.5 rounded-xl text-sm">🔒 Record tenant confirmation & lock {STAGE_LABEL[st]}</button>
                  </>
                ) : <p className="text-xs text-slate-500 mt-1">Awaiting the tenant's approval.</p>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
