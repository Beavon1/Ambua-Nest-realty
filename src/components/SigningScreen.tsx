"use client";
import { useEffect, useState } from "react";
import { apiGet, apiPost } from "@/lib/safe-fetch";
import AgreementDocument, { type DocAgreement } from "@/components/AgreementDocument";
import SignaturePad from "@/components/SignaturePad";
import ConditionPhotos, { type ConditionPhoto, type Approvals } from "@/components/ConditionPhotos";
import { AGENCY_NAME, AGENCY_TAGLINE, fmtDateTime, STATUS_TENANT_SIGNED, STATUS_FULLY_APPROVED } from "@/lib/agreement-text";

type SignAgreement = DocAgreement & {
  id: string; party: "tenant" | "landlord"; tenantIdHint?: string; hasIdOnFile?: boolean;
  tenantExecuted?: boolean; canLandlordApprove?: boolean; landlordApproved?: boolean;
  tenantSignedVia?: string | null; landlordApprovedAt?: string | null; agentStampedAt?: string | null;
};

/**
 * Standalone signing screen (no account, no password).
 * TENANT  → execute with a drawn signature AND/OR National ID / Passport number.
 * LANDLORD→ one-tap "Approve Agreement" once Ambua Nest Realty has stamped & routed it.
 */
export default function SigningScreen({ token }: { token: string }) {
  const [a, setA] = useState<SignAgreement | null>(null);
  const [error, setError] = useState("");
  const [idNumber, setIdNumber] = useState("");
  const [sig, setSig] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [photos, setPhotos] = useState<ConditionPhoto[]>([]);
  const [approvals, setApprovals] = useState<Approvals | null>(null);
  const [tick, setTick] = useState(0);
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(""), 4500); };

  useEffect(() => {
    (async () => {
      if (!token) { setError("Missing signing token"); return; }
      const r = await apiGet<SignAgreement>(`/api/agreements/sign?token=${encodeURIComponent(token)}`);
      if (r.ok && r.data) setA(r.data); else setError(r.error || "Could not load agreement");
      const pr = await apiGet<{ photos: ConditionPhoto[]; approvals: Approvals }>(`/api/agreements/photos?token=${encodeURIComponent(token)}`);
      if (pr.ok && pr.data) { setPhotos(pr.data.photos || []); setApprovals(pr.data.approvals); }
    })();
  }, [token, tick]);

  const party = a?.party || "tenant";
  const tenantDone = !!a?.tenantExecuted;
  const landlordDone = !!a?.landlordApproved;
  const canLandlord = !!a?.canLandlordApprove;
  const pdfHref = a ? `/api/agreements/${a.id}/pdf?token=${encodeURIComponent(token)}` : "#";

  async function executeTenant() {
    if (!a) return;
    if (!agree) { say('Please tick "I have read and agree to all terms and condition photos of this agreement"'); return; }
    if (!sig && idNumber.replace(/\D/g, "").length < 5) { say("Provide a drawn signature OR your National ID / Passport number — either one is enough."); return; }
    setBusy(true);
    const r = await apiPost<any>("/api/agreements/sign", { token, party: "tenant", agree: true, signature: sig || undefined, idNumber: idNumber || undefined });
    setBusy(false);
    if (r.ok) { say("✅ Signed — sent to Ambua Nest Realty for the official stamp"); setTick(x => x + 1); }
    else say(`❌ ${r.error}`);
  }
  async function approveLandlord() {
    if (!a) return;
    setBusy(true);
    const r = await apiPost<any>("/api/agreements/sign", { token, party: "landlord", approved: true, agree: true });
    setBusy(false);
    if (r.ok) { say("✅ Agreement APPROVED — fully executed"); setTick(x => x + 1); } else say(`❌ ${r.error}`);
  }

  if (error) return (
    <div className="min-h-screen bg-[#F7F5F0] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-red-200 p-6 max-w-md text-center">
        <div className="text-3xl">⚠️</div>
        <div className="font-extrabold text-slate-900 mt-2">Signing link problem</div>
        <p className="text-sm text-slate-600 mt-1">{error}</p>
        <p className="text-xs text-slate-400 mt-3">{AGENCY_NAME} • {AGENCY_TAGLINE}</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F5F0]">
      {toast && <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-5 py-3 rounded-xl shadow-2xl text-sm font-medium max-w-[92vw]">{toast}</div>}
      <header className="bg-[#0F3D2E] text-white no-print">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center gap-3">
          <img src="/brand/logo.png" alt="Logo" className="w-12 h-12 rounded-xl object-cover bg-black" />
          <div><div className="font-extrabold tracking-wider">{AGENCY_NAME}</div><div className="text-xs text-emerald-200 italic">"{AGENCY_TAGLINE}" • Secure agreement signing</div></div>
        </div>
      </header>
      <main className="max-w-4xl mx-auto px-3 sm:px-4 py-5 space-y-4">
        {!a && <div className="text-center text-slate-500 py-20">Loading agreement…</div>}
        {a && (
          <>
            <div className="bg-white rounded-2xl border border-slate-200 p-5 no-print">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">{party === "tenant" ? "Tenant signing" : "Landlord approval"}</div>
                  <h1 className="font-extrabold text-lg text-slate-900">Residential Tenancy Agreement {a.refNo}</h1>
                  <p className="text-xs text-slate-500">House {a.houseNo} • {a.plotName} • {a.unitType} • Rent KSh {Number(a.monthlyRent).toLocaleString("en-KE")}/mo</p>
                  <span className="inline-block mt-1.5 text-[10px] font-extrabold bg-slate-900 text-white px-2 py-1 rounded-full">{a.status}</span>
                  <span className="ml-2 inline-block text-[10px] font-extrabold bg-emerald-100 text-emerald-800 px-2 py-1 rounded-full" title="Terms are fixed; you only execute this agreement">🔒 SIGN-ONLY VIEW — terms &amp; condition photos are fixed</span>
                </div>
                <div className="flex gap-2"><a href={pdfHref} className="text-xs font-bold bg-emerald-600 text-white px-3 py-2 rounded-lg">⬇ Download PDF (A4)</a><button onClick={() => window.print()} className="text-xs font-bold bg-slate-900 text-white px-3 py-2 rounded-lg">🖨 Print</button></div>
              </div>
            </div>

            <div id="agreement-print"><AgreementDocument a={a} logoSrc="/brand/logo.png" stampSrc="/brand/stamp.png" photos={photos} approvals={approvals} /></div>

            {party === "tenant" && (
              <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 no-print text-xs text-sky-900">
                <b>This link is for signing only.</b> You cannot change the contract clauses, rent, unit or other details here — the terms and the Move-In / Move-Out condition photos are shown exactly as recorded by Ambua Nest Realty. If something is wrong, contact the agency before signing.
              </div>
            )}

            {party === "tenant" && photos.length > 0 && (
              <div className="no-print">
                <h2 className="font-extrabold text-slate-900 px-1">📷 Condition Photos — Tenant Approval</h2>
                <p className="text-xs text-slate-500 px-1 mb-2">Approve each stage to confirm the recorded condition. Approval permanently locks those photos. Signing below also approves &amp; locks the Before Move-In photos.</p>
                <ConditionPhotos agreementId={a.id} token={token} role="tenant" houseNo={a.houseNo} plotName={a.plotName} tenantName={a.tenantName} tenantIdHint={a.tenantIdHint} requiresId={false} showToast={say} onChanged={() => setTick(x => x + 1)} compact />
              </div>
            )}

            {/* ============ TENANT EXECUTION ============ */}
            {party === "tenant" && (
              <div className="bg-white rounded-2xl border-2 border-[#0F3D2E] p-5 no-print">
                {tenantDone ? (
                  <div className="text-center py-4">
                    <div className="text-4xl">✅</div>
                    <div className="font-extrabold text-emerald-800 mt-2">Tenant execution recorded</div>
                    <div className="text-sm text-slate-600 mt-1">Signed {fmtDateTime(a.tenantSignedAt)} {a.tenantSignedVia ? `(${a.tenantSignedVia.replace("_", " ")})` : ""}.</div>
                    <div className="text-xs text-slate-500 mt-2">Status: <b>{a.status || STATUS_TENANT_SIGNED}</b></div>
                    <p className="text-xs text-slate-500 mt-1">Ambua Nest Realty will now verify the details and apply the official stamp. You will receive the fully executed copy after the Landlord approves.</p>
                    <a href={pdfHref} className="inline-block mt-3 text-xs font-bold bg-emerald-600 text-white px-4 py-2 rounded-lg">⬇ Download your copy (PDF)</a>
                  </div>
                ) : (
                  <>
                    <h2 className="font-extrabold text-slate-900">✍️ Executive by Tenant — {a.tenantName}</h2>
                    <p className="text-sm text-slate-600 mt-1">Complete your execution with <b>either</b> a drawn signature <b>or</b> your National ID / Passport number (you may provide both).</p>
                    <div className="grid sm:grid-cols-2 gap-4 mt-3">
                      <div>
                        <label className="text-xs font-bold text-slate-600">National ID / Passport number {a.hasIdOnFile ? `(verify — on file ends ${a.tenantIdHint})` : ""}</label>
                        <input value={idNumber} onChange={e => setIdNumber(e.target.value)} placeholder="e.g. 12345678" className="mt-1 w-full border-2 border-slate-300 rounded-xl px-4 py-3 text-lg font-bold tracking-wider outline-none focus:border-emerald-500" />
                        <p className="text-[11px] text-slate-400 mt-1">Entering your ID alone is enough to execute.</p>
                      </div>
                      <div>
                        <label className="text-xs font-bold text-slate-600">Or draw your signature</label>
                        <SignaturePad value="" onChange={setSig} height={150} label={`${a.tenantName} — sign here (optional)`} />
                      </div>
                    </div>
                    <label className="flex items-start gap-2 mt-3 text-sm"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} className="mt-1 w-5 h-5 accent-emerald-600" /><span>I have read and agree to all terms and condition photos of this agreement, including rent, deposit, utilities, obligations and Section 8 (Breach, Default &amp; Lockout Penalty).</span></label>
                    <button disabled={busy} onClick={executeTenant} className="mt-3 w-full bg-[#0F3D2E] text-white font-extrabold py-3.5 rounded-xl text-base disabled:opacity-50">{busy ? "Submitting…" : "Submit — Execute Agreement"}</button>
                    <p className="text-[11px] text-slate-400 mt-2 text-center">Your execution, ID verification and timestamp are recorded against Ref {a.refNo}. Questions: {AGENCY_NAME}.</p>
                  </>
                )}
              </div>
            )}

            {/* ============ LANDLORD ONE-TAP APPROVAL ============ */}
            {party === "landlord" && (
              <div className="bg-white rounded-2xl border-2 border-[#0F3D2E] p-5 no-print">
                {landlordDone ? (
                  <div className="text-center py-4">
                    <div className="text-4xl">✅</div>
                    <div className="font-extrabold text-emerald-800 mt-2">APPROVED — {fmtDateTime(a.landlordApprovedAt || a.landlordSignedAt)}</div>
                    <div className="text-sm text-slate-600 mt-1">{a.landlordName || "Landlord"} • <b>{STATUS_FULLY_APPROVED}</b></div>
                    <a href={pdfHref} className="inline-block mt-3 text-xs font-bold bg-emerald-600 text-white px-4 py-2 rounded-lg">⬇ Download executed agreement (PDF)</a>
                  </div>
                ) : canLandlord ? (
                  <>
                    <h2 className="font-extrabold text-slate-900">🔏 Landlord Approval — {a.landlordName || "Landlord"}</h2>
                    <p className="text-sm text-slate-600 mt-1">Ambua Nest Realty has stamped this agreement and routed it to you. One tap approves it as <b>Fully Approved &amp; Executed</b> across all views and the A4 PDF.</p>
                    <button disabled={busy} onClick={approveLandlord} className="mt-3 w-full bg-emerald-600 text-white font-extrabold py-4 rounded-xl text-base disabled:opacity-50">✓ Approve Agreement</button>
                    <p className="text-[11px] text-slate-400 mt-2 text-center">Your approval is timestamped and recorded against Ref {a.refNo}.</p>
                  </>
                ) : (
                  <div className="text-center py-4">
                    <div className="text-3xl">⏳</div>
                    <div className="font-extrabold text-slate-800 mt-2">Awaiting the official stamp</div>
                    <p className="text-sm text-slate-600 mt-1">The agreement is routed to you for one-tap approval immediately after Ambua Nest Realty applies the official stamp. You can review the document above in the meantime.</p>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
