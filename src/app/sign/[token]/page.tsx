"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { apiGet, apiPost } from "@/lib/safe-fetch";
import AgreementDocument, { type DocAgreement } from "@/components/AgreementDocument";
import SignaturePad from "@/components/SignaturePad";
import ConditionPhotos, { type ConditionPhoto, type Approvals } from "@/components/ConditionPhotos";
import { AGENCY_NAME, AGENCY_TAGLINE, fmtDateTime } from "@/lib/agreement-text";

type SignAgreement = DocAgreement & { id: string; party: "tenant" | "landlord"; tenantIdHint?: string; landlordIdHint?: string; requiresIdVerification?: boolean };

export default function SignPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token || "";
  const [a, setA] = useState<SignAgreement | null>(null);
  const [error, setError] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const [agree, setAgree] = useState(false);
  const [sig, setSig] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [photos, setPhotos] = useState<ConditionPhoto[]>([]);
  const [approvals, setApprovals] = useState<Approvals | null>(null);
  const [photoTick, setPhotoTick] = useState(0);
  const [toast, setToast] = useState("");
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(""), 4000); };

  useEffect(() => {
    (async () => {
      const r = await apiGet<SignAgreement>(`/api/agreements/sign?token=${encodeURIComponent(token)}`);
      if (r.ok && r.data) setA(r.data); else setError(r.error || "Could not load agreement");
      const pr = await apiGet<{ photos: ConditionPhoto[]; approvals: Approvals }>(`/api/agreements/photos?token=${encodeURIComponent(token)}`);
      if (pr.ok && pr.data) { setPhotos(pr.data.photos || []); setApprovals(pr.data.approvals); }
    })();
  }, [token, photoTick]);

  const party = a?.party || "tenant";
  const alreadySigned = a ? (party === "tenant" ? !!a.tenantSignature : !!a.landlordSignature) : false;
  const pdfHref = a ? `/api/agreements/${a.id}/pdf?token=${encodeURIComponent(token)}` : "#";

  async function submit() {
    if (!a) return;
    if (a.requiresIdVerification && !idNumber.trim()) { say("Enter your National ID / Reg No. to verify"); return; }
    if (!agree) { say('Please tick "I have read and agree"'); return; }
    if (!sig) { say("Please sign in the box"); return; }
    setBusy(true);
    const r = await apiPost<SignAgreement>("/api/agreements/sign", { token, party, idNumber, agree, signature: sig, mode: "online" });
    setBusy(false);
    if (r.ok && r.data) { setA({ ...a, ...r.data, party }); setDone(true); say("✅ Signed successfully"); }
    else say(`❌ ${r.error}`);
  }

  return (
    <div className="min-h-screen bg-[#F7F5F0]">
      {toast && <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-5 py-3 rounded-xl shadow-2xl text-sm font-medium">{toast}</div>}
      <header className="bg-[#0F3D2E] text-white no-print">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center gap-3">
          <img src="/brand/logo.png" alt="Logo" className="w-12 h-12 rounded-xl object-cover bg-black" />
          <div><div className="font-extrabold tracking-wider">{AGENCY_NAME}</div><div className="text-xs text-emerald-200 italic">"{AGENCY_TAGLINE}" • Secure agreement signing</div></div>
        </div>
      </header>
      <main className="max-w-4xl mx-auto px-3 sm:px-4 py-5 space-y-4">
        {error && <div className="bg-red-50 border border-red-200 text-red-800 rounded-2xl p-5 text-sm font-semibold">{error}</div>}
        {!a && !error && <div className="text-center text-slate-500 py-20">Loading agreement…</div>}
        {a && (
          <>
            <div className="bg-white rounded-2xl border border-slate-200 p-5 no-print">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">{party === "tenant" ? "Tenant signing" : "Landlord signing"}</div>
                  <h1 className="font-extrabold text-lg text-slate-900">Residential Tenancy Agreement {a.refNo}</h1>
                  <p className="text-xs text-slate-500">House {a.houseNo} • {a.plotName} • {a.unitType} • Rent KSh {Number(a.monthlyRent).toLocaleString("en-KE")}/mo • Status: {a.status}</p>
                </div>
                <div className="flex gap-2"><a href={pdfHref} className="text-xs font-bold bg-emerald-600 text-white px-3 py-2 rounded-lg">⬇ Download PDF (A4)</a><button onClick={() => window.print()} className="text-xs font-bold bg-slate-900 text-white px-3 py-2 rounded-lg">🖨 Print</button></div>
              </div>
            </div>

            <div id="agreement-print"><AgreementDocument a={a} logoSrc="/brand/logo.png" stampSrc="/brand/stamp.png" photos={photos} approvals={approvals} /></div>

            {party === "tenant" && photos.length > 0 && (
              <div className="no-print">
                <h2 className="font-extrabold text-slate-900 px-1">📷 Condition Photos — Tenant Approval</h2>
                <p className="text-xs text-slate-500 px-1 mb-2">Approve the photos for each stage to confirm the recorded condition. Approval permanently locks the photos (even Ambua Nest Realty cannot change them afterwards).</p>
                <ConditionPhotos agreementId={a.id} token={token} role="tenant" houseNo={a.houseNo} plotName={a.plotName} tenantName={a.tenantName} tenantIdHint={a.tenantIdHint} requiresId={a.requiresIdVerification} showToast={say} onChanged={() => setPhotoTick(x => x + 1)} compact />
              </div>
            )}

            <div className="bg-white rounded-2xl border-2 border-[#0F3D2E] p-5 no-print">
              {alreadySigned || done ? (
                <div className="text-center py-4">
                  <div className="text-4xl">✅</div>
                  <div className="font-extrabold text-emerald-800 mt-2">{party === "tenant" ? "Thank you — your signature has been recorded." : "Landlord signature recorded."}</div>
                  <div className="text-xs text-slate-500 mt-1">Signed {fmtDateTime(party === "tenant" ? a.tenantSignedAt : a.landlordSignedAt)}. {party === "tenant" ? "The Landlord signs next, then Ambua Nest Realty applies the official stamp. You will receive the stamped copy." : "Ambua Nest Realty will apply the official stamp and share the completed copy."}</div>
                  <a href={pdfHref} className="inline-block mt-3 text-xs font-bold bg-emerald-600 text-white px-4 py-2 rounded-lg">⬇ Download your copy (PDF)</a>
                </div>
              ) : (
                <>
                  <h2 className="font-extrabold text-slate-900">✍️ {party === "tenant" ? "Tenant" : "Landlord"} Signature Block</h2>
                  <p className="text-xs text-slate-500 mt-0.5">{party === "tenant" ? `${a.tenantName} • ${a.tenantPhone || ""}` : `${a.landlordName || "Landlord"} • ${a.landlordPhone || ""}`}</p>
                  {party === "landlord" && !a.tenantSignature && !a.offlineScanData && <div className="mt-2 text-xs bg-amber-50 border border-amber-200 text-amber-800 rounded-lg p-2">The tenant has not signed yet. You can review now and sign once the tenant has signed.</div>}
                  <div className="mt-3">
                    <label className="text-xs font-bold text-slate-600">{party === "tenant" ? "National ID number" : "ID / Reg No."} {a.requiresIdVerification ? `(verify — ends with ${party === "tenant" ? a.tenantIdHint : a.landlordIdHint})` : "(enter to record)"}</label>
                    <input value={idNumber} onChange={e => setIdNumber(e.target.value)} inputMode="numeric" placeholder="e.g. 12345678" className="mt-1 w-full border-2 border-slate-300 rounded-xl px-4 py-3 text-lg font-bold tracking-wider outline-none focus:border-emerald-500" />
                  </div>
                  <label className="flex items-start gap-2 mt-3 text-sm"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} className="mt-1 w-5 h-5 accent-emerald-600" /><span>I have read and understood this Residential Tenancy Agreement, including rent, deposit, utilities, obligations and Section 8 (Breach, Default & Lockout Penalty), and <b>I agree</b> to be bound by it.</span></label>
                  <div className="mt-3"><SignaturePad value="" onChange={setSig} height={170} label={`${party === "tenant" ? "Tenant" : "Landlord"} — sign here`} /></div>
                  <button disabled={busy || (party === "landlord" && !a.tenantSignature && !a.offlineScanData)} onClick={submit} className="mt-3 w-full bg-[#0F3D2E] text-white font-extrabold py-3.5 rounded-xl text-base disabled:opacity-50">{busy ? "Saving…" : `Sign Agreement as ${party === "tenant" ? "Tenant" : "Landlord"}`}</button>
                  <p className="text-[11px] text-slate-400 mt-2 text-center">Your signature, ID verification and timestamp are recorded against Ref {a.refNo}. Questions: {AGENCY_NAME}.</p>
                </>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
