"use client";
import { AGENCY_NAME, AGENCY_TAGLINE, AGREEMENT_TITLE, AGREEMENT_SUBTITLE, buildSections, dateParts, fmtDateTime, type AgreementLike } from "@/lib/agreement-text";
import { PhotoCard, ApprovalBadge, STAGE_LABEL, type ConditionPhoto, type Approvals } from "./ConditionPhotos";
import OfficialStamp from "./OfficialStamp";

export type DocAgreement = AgreementLike & {
  tenantSignature?: string | null; caretakerSignature?: string | null; landlordSignature?: string | null; agentSignature?: string | null;
  caretakerNotPresent?: boolean | null; tenantSignMode?: string | null; landlordSignMode?: string | null; offlineScanData?: string | null; offlineScanName?: string | null;
  caretakerApprovedAt?: string | null; landlordApprovedAt?: string | null; tenantSignedVia?: string | null;
};

const Line = ({ k, v }: { k: string; v?: string | null }) => (
  <div className="flex text-[13px] leading-6"><span className="w-32 text-slate-500 shrink-0">{k}</span><span className="font-bold border-b border-dotted border-slate-400 flex-1 min-h-[1.2em]">{v || ""}</span></div>
);

function SigBlock({ title, name, lines, signature, signedAt, mode, pendingText, children }: { title: string; name?: string | null; lines: [string, string | null | undefined][]; signature?: string | null; signedAt?: any; mode?: string | null; pendingText: string; children?: React.ReactNode }) {
  return (
    <div className="border-2 border-[#0F3D2E] rounded-xl p-3 break-inside-avoid bg-white">
      <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0F3D2E] mb-1">{title}</div>
      <Line k="Full Name" v={name} />
      {lines.map(([k, v]) => <Line key={k} k={k} v={v} />)}
      <div className="text-[11px] text-slate-500 mt-1">Signature</div>
      <div className="h-14 border-b border-slate-400 flex items-end">{signature ? <img src={signature} alt="signature" className="h-12 object-contain" /> : null}</div>
      <Line k="Date" v={signedAt ? fmtDateTime(signedAt) : "____ / ____ / 20____"} />
      {signature ? <div className="text-[10px] text-emerald-700 font-bold mt-1">✓ Signed {mode === "offline" ? "offline (pen) — scan on file" : mode || "online"}</div> : signedAt ? <div className="text-[10px] text-emerald-700 font-bold mt-1">✓ APPROVED — one tap</div> : <div className="text-[10px] text-amber-700 font-bold mt-1">{pendingText}</div>}
      {children}
    </div>
  );
}

/** On-screen / print rendering of the agreement. Wrap in a container with id="agreement-print" to print only this. */
export default function AgreementDocument({ a, logoSrc, stampSrc, agentPhone, photos, approvals }: { a: DocAgreement; logoSrc: string; stampSrc: string; agentPhone?: string; photos?: ConditionPhoto[]; approvals?: Approvals | null }) {
  const dp = dateParts(a.agreementDate);
  const sections = buildSections(a);
  return (
    <div className="bg-white text-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 max-w-[820px] mx-auto text-[13px] leading-6" style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}>
      <div className="flex items-center gap-3 border-b-4 border-[#0F3D2E] pb-3">
        <img src={logoSrc} alt="Logo" className="w-14 h-14 rounded-xl object-cover bg-black" />
        <div><div className="text-xl font-extrabold tracking-wider text-[#0F3D2E]">{AGENCY_NAME}</div><div className="text-xs italic text-slate-600">"{AGENCY_TAGLINE}"</div></div>
      </div>
      <h1 className="text-center text-lg font-extrabold mt-3">{AGREEMENT_TITLE}</h1>
      <div className="text-center text-[11px] tracking-widest text-slate-600">{AGREEMENT_SUBTITLE}</div>
      <div className="flex justify-between bg-slate-100 rounded-lg px-3 py-2 mt-3 text-xs font-bold"><span>Agreement Reference ID: {a.refNo}</span><span>Status: {a.status}</span></div>

      <p className="mt-4">THIS AGREEMENT is made this <b>{dp.day}</b> day of <b>{dp.month}</b> 20<b>{dp.yy}</b>.</p>
      <p className="mt-2 font-bold">BETWEEN:</p>
      <div className="border border-slate-300 rounded-lg p-3 mt-1"><div className="font-extrabold text-xs uppercase mb-1">Landlord / Lessor</div><Line k="Full Name" v={a.landlordName} /><Line k="ID / Reg No." v={a.landlordIdNo} /><Line k="Phone No." v={a.landlordPhone} /></div>
      <p className="text-center font-bold my-1">AND</p>
      <div className="border border-slate-300 rounded-lg p-3"><div className="font-extrabold text-xs uppercase mb-1">Tenant / Lessee</div><Line k="Full Name" v={a.tenantName} /><Line k="National ID" v={a.tenantIdNo} /><Line k="Phone No." v={a.tenantPhone} /></div>
      <p className="mt-2 text-xs text-slate-600">Managed by {AGENCY_NAME} (the "Agent") on behalf of the Landlord. The parties agree as follows:</p>

      {sections.map(sec => (
        <section key={sec.heading} className="mt-3 break-inside-avoid-page">
          <h2 className="font-extrabold text-[#0F3D2E] text-sm">{sec.heading}</h2>
          {sec.paragraphs.map((p, i) => <p key={i} className="mt-1 text-justify">{p}</p>)}
          {sec.items && <ol className="list-decimal pl-6 mt-1 space-y-1">{sec.items.map((it, i) => <li key={i} className="text-justify">{it}</li>)}</ol>}
        </section>
      ))}

      <section className="mt-4">
        <h2 className="font-extrabold text-[#0F3D2E] text-sm">9. MOVE-IN & MOVE-OUT CONDITION PHOTOS</h2>
        <p className="mt-1 text-justify text-xs text-slate-700">Photographic evidence of the condition of the Premises is recorded in the Ambua Nest Realty system. Each photo carries the exact date and time it was recorded, the unit identifier, the uploader's role and a SHA-256 integrity fingerprint. Photos are stored append-only and cannot be overwritten. Once the Tenant approves a stage, those photos are permanently locked against editing or deletion by all parties, including the Agent.</p>
        {(["move_in", "move_out"] as const).map(st => {
          const list = (photos || []).filter(p => p.stage === st); const ap = approvals?.[st];
          return (
            <div key={st} className="mt-3 break-inside-avoid">
              <div className="flex flex-wrap items-center justify-between gap-2"><div className="font-bold text-xs">{st === "move_in" ? "Before Move-In" : "Move-Out"} — {list.length} photo{list.length === 1 ? "" : "s"}</div><ApprovalBadge s={ap} label={STAGE_LABEL[st]} /></div>
              {ap?.approvedAt && <div className="mt-2 flex justify-end"><OfficialStamp kind="inspection" refCode={`ANR-INS-${st === "move_in" ? "IN" : "OUT"}-${a.refNo}`} dateText={fmtDateTime(ap.approvedAt)} place={`H${a.houseNo} • ${a.plotName}`} stampSrc={stampSrc} size="sm" /></div>}
              {list.length > 0 && <div className="grid grid-cols-2 gap-2 mt-2">{list.map(p => <PhotoCard key={p.id} p={p} approval={ap} />)}</div>}
              {list.length === 0 && <div className="text-[11px] text-slate-400 mt-1">No {st === "move_in" ? "move-in" : "move-out"} photos recorded{st === "move_out" ? " (recorded when the tenant vacates)" : ""}.</div>}
            </div>
          );
        })}
      </section>

      <h2 className="font-extrabold text-[#0F3D2E] text-sm mt-5">SIGNATURES</h2>
      <p className="text-xs text-slate-600 mt-1">IN WITNESS WHEREOF the parties have executed this Agreement on the dates indicated below. Signing order: Tenant → (Caretaker witness, if present) → Landlord → Agency stamp.</p>
      <div className="grid sm:grid-cols-2 gap-3 mt-3">
        <SigBlock title="1. Tenant Signature Block" name={a.tenantName} lines={[["National ID", a.tenantIdNo], ["Phone No.", a.tenantPhone]]} signature={a.tenantSignature} signedAt={a.tenantSignedAt} mode={a.tenantSignMode} pendingText="Awaiting tenant signature" />
        <SigBlock title="2. Caretaker Witness Block (optional)" name={a.caretakerName} lines={[["Role", "Caretaker — witness"]]} signature={a.caretakerSignature} signedAt={a.caretakerApprovedAt || a.caretakerSignedAt} pendingText={a.caretakerNotPresent ? "☑ Caretaker not present at signing" : "Optional — if available"} />
        <SigBlock title="3. Landlord Signature Block" name={a.landlordName} lines={[["ID / Reg No.", a.landlordIdNo], ["Phone No.", a.landlordPhone]]} signature={a.landlordSignature} signedAt={a.landlordApprovedAt || a.landlordSignedAt} mode={a.landlordSignMode} pendingText="Awaiting landlord approval" />
        <div className="border-2 border-[#0F3D2E] rounded-xl p-3 break-inside-avoid bg-white">
          <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0F3D2E] mb-1">4. Agency / Agent & Official Stamp</div>
          <Line k="Agency" v={AGENCY_NAME} /><Line k="Agent Name" v={a.agentName} />{agentPhone && <Line k="Phone" v={agentPhone} />}
          <div className="text-[11px] text-slate-500 mt-1">Agent Signature</div>
          <div className="h-14 border-b border-slate-400 flex items-end">{a.agentSignature ? <img src={a.agentSignature} alt="agent signature" className="h-12 object-contain" /> : null}</div>
          {a.agentStampedAt ? (
            <div className="flex items-center gap-3 mt-2"><img src={stampSrc} alt="Official stamp" className="w-24 h-24 object-contain rotate-[-8deg]" /><div><div className="text-[11px] font-extrabold text-emerald-700 tracking-wider">{AGENCY_NAME} — APPROVED & STAMPED</div><div className="text-[11px] text-slate-600">Stamp Date: {fmtDateTime(a.agentStampedAt)}</div><div className="text-[11px] text-slate-600">Ref: {a.refNo}</div></div></div>
          ) : <div className="text-[10px] text-amber-700 font-bold mt-2">Awaiting Ambua Nest Realty official stamp • Ref: {a.refNo}</div>}
        </div>
      </div>
      {a.offlineScanData && (
        <div className="mt-4 break-inside-avoid">
          <div className="text-xs font-extrabold text-slate-700">📎 Attached: pen-signed copy ({a.offlineScanName || "scan"})</div>
          {a.offlineScanData.startsWith("data:application/pdf") ? <a href={a.offlineScanData} download={a.offlineScanName || "signed-agreement.pdf"} className="text-xs text-sky-700 underline no-print">Open uploaded PDF</a> : <img src={a.offlineScanData} alt="Signed scan" className="mt-1 max-h-[480px] rounded-lg border border-slate-300" />}
        </div>
      )}
      <div className="text-right text-[11px] text-slate-500 mt-3">Tenant initials: ______ &nbsp; Landlord initials: ______</div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t-2 border-[#0F3D2E] pt-3">
        <div className="text-[10px] text-slate-500">{AGENCY_NAME} • {AGREEMENT_TITLE}<br />Ref {a.refNo} • {a.status}</div>
        <OfficialStamp kind={a.agentStampedAt ? "approved" : "official"} refCode={a.refNo} dateText={a.agentStampedAt ? fmtDateTime(a.agentStampedAt) : undefined} place={`H${a.houseNo} • ${a.plotName}`} stampSrc={stampSrc} size="sm" />
      </div>
    </div>
  );
}
