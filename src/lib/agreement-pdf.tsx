/**
 * A4 PDF for the Residential Tenancy Agreement (server-side, @react-pdf/renderer).
 * - Fixed page footer (Agreement Ref • page x of y)
 * - Signature blocks use wrap={false} so a block is never split across pages
 */
import React from "react";
import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer";
import { AGENCY_NAME, AGENCY_TAGLINE, AGREEMENT_TITLE, AGREEMENT_SUBTITLE, buildSections, dateParts, ksh, fmtDateTime, type AgreementLike } from "./agreement-text";
import { PdfStamp, PdfStampFooter } from "./stamp-pdf";

const GREEN = "#0F3D2E";
const styles = StyleSheet.create({
  page: { paddingTop: 36, paddingBottom: 54, paddingHorizontal: 42, fontSize: 9.5, fontFamily: "Helvetica", color: "#111827", lineHeight: 1.45 },
  headerRow: { flexDirection: "row", alignItems: "center", borderBottomWidth: 2, borderBottomColor: GREEN, paddingBottom: 8, marginBottom: 8 },
  logo: { width: 46, height: 46, marginRight: 10, borderRadius: 6 },
  agency: { fontSize: 15, fontFamily: "Helvetica-Bold", color: GREEN, letterSpacing: 1 },
  tagline: { fontSize: 8.5, color: "#4b5563", fontFamily: "Helvetica-Oblique" },
  title: { fontSize: 12.5, fontFamily: "Helvetica-Bold", textAlign: "center", marginTop: 4 },
  subtitle: { fontSize: 8, textAlign: "center", color: "#374151", letterSpacing: 0.5, marginBottom: 6 },
  refRow: { flexDirection: "row", justifyContent: "space-between", backgroundColor: "#f1f5f9", padding: 6, borderRadius: 4, marginBottom: 8 },
  refText: { fontSize: 8.5, fontFamily: "Helvetica-Bold" },
  para: { marginBottom: 4, textAlign: "justify" },
  h: { fontSize: 10.5, fontFamily: "Helvetica-Bold", color: GREEN, marginTop: 8, marginBottom: 3 },
  partyBox: { borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 4, padding: 6, marginBottom: 6 },
  partyTitle: { fontFamily: "Helvetica-Bold", fontSize: 9.5, marginBottom: 2 },
  kv: { flexDirection: "row", marginBottom: 1.5 },
  k: { width: 110, color: "#475569" },
  v: { fontFamily: "Helvetica-Bold", flex: 1 },
  item: { flexDirection: "row", marginBottom: 2.5, paddingLeft: 6 },
  itemNo: { width: 14 },
  itemText: { flex: 1, textAlign: "justify" },
  sigGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", marginTop: 6 },
  sigBlock: { width: "48.5%", borderWidth: 1, borderColor: GREEN, borderRadius: 5, padding: 7, marginBottom: 8, minHeight: 150 },
  sigTitle: { fontFamily: "Helvetica-Bold", fontSize: 9, color: GREEN, marginBottom: 3, textTransform: "uppercase" },
  sigLine: { borderBottomWidth: 1, borderBottomColor: "#94a3b8", height: 44, marginTop: 4, marginBottom: 2, justifyContent: "flex-end" },
  sigImg: { height: 42, objectFit: "contain", objectPositionX: 0 },
  small: { fontSize: 7.5, color: "#475569" },
  stampWrap: { alignItems: "center", marginTop: 2 },
  stamp: { width: 74, height: 74, opacity: 0.9 },
  stampText: { fontSize: 7, fontFamily: "Helvetica-Bold", color: "#047857", letterSpacing: 1, marginTop: 1 },
  pending: { fontSize: 7.5, color: "#b45309", fontFamily: "Helvetica-Bold", marginTop: 2 },
  footer: { position: "absolute", bottom: 22, left: 42, right: 42, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: "#64748b", borderTopWidth: 0.5, borderTopColor: "#cbd5e1", paddingTop: 4 },
  initials: { fontSize: 7.5, color: "#64748b", marginTop: 6, textAlign: "right" },
  photoGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  photoCard: { width: "48.5%", borderWidth: 1, borderColor: "#94a3b8", borderRadius: 4, marginBottom: 8, overflow: "hidden" },
  photoStamp: { backgroundColor: GREEN, color: "#fff", fontSize: 7, fontFamily: "Helvetica-Bold", padding: 3 },
  photo: { width: "100%", height: 150, objectFit: "cover" },
  photoMeta: { padding: 4, fontSize: 6.8, color: "#334155" },
  mono: { fontFamily: "Courier", fontSize: 6.2 },
  lockBox: { borderWidth: 1.5, borderColor: "#059669", backgroundColor: "#ecfdf5", borderRadius: 4, padding: 5, marginTop: 3, marginBottom: 4 },
  lockTitle: { fontSize: 8.5, fontFamily: "Helvetica-Bold", color: "#065f46" },
  waitBox: { borderWidth: 1, borderColor: "#f59e0b", backgroundColor: "#fffbeb", borderRadius: 4, padding: 4, marginTop: 3, marginBottom: 4, fontSize: 7.5, color: "#92400e", fontFamily: "Helvetica-Bold" },
});

export type PdfPhoto = { id: string; stage: string; imageData: string; sha256: string; caption?: string | null; houseNo: string; plotName: string; uploaderRole: string; uploaderName?: string | null; originalFileDate?: any; uploadedAt: any; locked: boolean };
export type PdfApproval = { approvedAt: any; name?: string | null; idNo?: string; mode?: string | null; manifestHash?: string | null };
export type PdfAgreement = AgreementLike & {
  tenantSignature?: string | null; caretakerSignature?: string | null; landlordSignature?: string | null; agentSignature?: string | null;
  caretakerNotPresent?: boolean | null; offlineScanData?: string | null; tenantSignMode?: string | null; landlordSignMode?: string | null;
  caretakerApprovedAt?: any; landlordApprovedAt?: any; tenantSignedVia?: string | null;
};

export function AgreementPdf({ a, logoSrc, stampSrc, agentPhone, photos = [], approvals }: { a: PdfAgreement; logoSrc?: string; stampSrc?: string; agentPhone?: string; photos?: PdfPhoto[]; approvals?: { move_in?: PdfApproval; move_out?: PdfApproval } | null }) {
  const dp = dateParts(a.agreementDate);
  const sections = buildSections(a);
  const Sig = ({ title, name, lines, signature, signedAt, mode, pendingText, children }: { title: string; name: string; lines: [string, string][]; signature?: string | null; signedAt?: any; mode?: string | null; pendingText: string; children?: React.ReactNode }) => (
    <View style={styles.sigBlock} wrap={false}>
      <Text style={styles.sigTitle}>{title}</Text>
      <View style={styles.kv}><Text style={styles.k}>Full Name</Text><Text style={styles.v}>{name || "______________________"}</Text></View>
      {lines.map(([k, v]) => (<View key={k} style={styles.kv}><Text style={styles.k}>{k}</Text><Text style={styles.v}>{v || "______________________"}</Text></View>))}
      <Text style={styles.small}>Signature</Text>
      <View style={styles.sigLine}>{signature ? <Image src={signature} style={styles.sigImg} /> : null}</View>
      <View style={styles.kv}><Text style={styles.k}>Date</Text><Text style={styles.v}>{signedAt ? fmtDateTime(signedAt) : "____ / ____ / 20____"}</Text></View>
      {signature ? <Text style={styles.small}>Signed {mode === "offline" ? "offline (pen) — scan on file" : mode || "online"}</Text> : signedAt ? <Text style={styles.small}>✓ APPROVED — one tap ({mode || "online"})</Text> : <Text style={styles.pending}>{pendingText}</Text>}
      {children}
    </View>
  );
  return (
    <Document title={`${AGREEMENT_TITLE} ${a.refNo}`} author={AGENCY_NAME} subject={`Tenancy Agreement — House ${a.houseNo}, ${a.plotName}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.headerRow}>
          {logoSrc ? <Image src={logoSrc} style={styles.logo} /> : null}
          <View><Text style={styles.agency}>{AGENCY_NAME}</Text><Text style={styles.tagline}>"{AGENCY_TAGLINE}"</Text></View>
        </View>
        <Text style={styles.title}>{AGREEMENT_TITLE}</Text>
        <Text style={styles.subtitle}>{AGREEMENT_SUBTITLE}</Text>
        <View style={styles.refRow}><Text style={styles.refText}>Agreement Reference ID: {a.refNo}</Text><Text style={styles.refText}>Status: {a.status}</Text></View>

        <Text style={styles.para}>THIS AGREEMENT is made this <Text style={{ fontFamily: "Helvetica-Bold" }}>{dp.day}</Text> day of <Text style={{ fontFamily: "Helvetica-Bold" }}>{dp.month}</Text> 20<Text style={{ fontFamily: "Helvetica-Bold" }}>{dp.yy}</Text>.</Text>
        <Text style={styles.para}>BETWEEN:</Text>
        <View style={styles.partyBox}>
          <Text style={styles.partyTitle}>LANDLORD / LESSOR</Text>
          <View style={styles.kv}><Text style={styles.k}>Full Name</Text><Text style={styles.v}>{a.landlordName || "______________________"}</Text></View>
          <View style={styles.kv}><Text style={styles.k}>ID / Reg No.</Text><Text style={styles.v}>{a.landlordIdNo || "______________________"}</Text></View>
          <View style={styles.kv}><Text style={styles.k}>Phone No.</Text><Text style={styles.v}>{a.landlordPhone || "______________________"}</Text></View>
        </View>
        <Text style={[styles.para, { textAlign: "center" }]}>AND</Text>
        <View style={styles.partyBox}>
          <Text style={styles.partyTitle}>TENANT / LESSEE</Text>
          <View style={styles.kv}><Text style={styles.k}>Full Name</Text><Text style={styles.v}>{a.tenantName}</Text></View>
          <View style={styles.kv}><Text style={styles.k}>National ID</Text><Text style={styles.v}>{a.tenantIdNo || "______________________"}</Text></View>
          <View style={styles.kv}><Text style={styles.k}>Phone No.</Text><Text style={styles.v}>{a.tenantPhone || "______________________"}</Text></View>
        </View>
        <Text style={styles.para}>Managed by {AGENCY_NAME} (the "Agent") on behalf of the Landlord. The parties agree as follows:</Text>

        {sections.map(sec => (
          <View key={sec.heading}>
            <Text style={styles.h}>{sec.heading}</Text>
            {sec.paragraphs.map((p, i) => <Text key={i} style={styles.para}>{p}</Text>)}
            {sec.items?.map((it, i) => (<View key={i} style={styles.item}><Text style={styles.itemNo}>{i + 1}.</Text><Text style={styles.itemText}>{it}</Text></View>))}
          </View>
        ))}

        <Text style={styles.h}>9. MOVE-IN & MOVE-OUT CONDITION PHOTOS</Text>
        <Text style={styles.para}>Photographic evidence of the condition of the Premises is recorded in the Ambua Nest Realty system. Each photo carries the exact date and time it was recorded, the unit identifier, the uploader's role and a SHA-256 integrity fingerprint. Photos are append-only and cannot be overwritten. Once the Tenant approves a stage, those photos are permanently locked against editing or deletion by all parties, including the Agent.</Text>
        {(["move_in", "move_out"] as const).map(st => {
          const list = photos.filter(p => p.stage === st); const ap = approvals?.[st];
          const label = st === "move_in" ? "Before Move-In" : "Move-Out";
          return (
            <View key={st}>
              <Text style={[styles.partyTitle, { marginTop: 4 }]}>{label} — {list.length} photo{list.length === 1 ? "" : "s"}</Text>
              {ap?.approvedAt ? (
                <View style={styles.lockBox} wrap={false}>
                  <Text style={styles.lockTitle}>APPROVED BY TENANT &amp; LOCKED — {label}</Text>
                  <Text style={{ fontSize: 7.5 }}>{ap.name}{ap.idNo ? ` (ID ${ap.idNo})` : ""} • {fmtDateTime(ap.approvedAt)} • {ap.mode}</Text>
                  <Text style={styles.mono}>SHA-256 VERIFIED • Manifest {ap.manifestHash}</Text>
                </View>
              ) : <Text style={styles.waitBox}>{list.length ? "Awaiting tenant condition approval — photos not yet locked" : `No ${label.toLowerCase()} photos recorded${st === "move_out" ? " (recorded when the tenant vacates)" : ""}.`}</Text>}
              {ap?.approvedAt ? <View style={{ alignItems: "flex-end", marginBottom: 4 }} wrap={false}><PdfStamp kind="inspection" refCode={`ANR-INS-${st === "move_in" ? "IN" : "OUT"}-${a.refNo}`} dateText={ap.approvedAt} place={`H${a.houseNo} • ${a.plotName}`} stampSrc={stampSrc} width={130} /></View> : null}
              {list.length > 0 && (
                <View style={styles.photoGrid}>
                  {list.map((p, i) => (
                    <View key={p.id} style={styles.photoCard} wrap={false}>
                      <Text style={styles.photoStamp}>RECORDED {fmtDateTime(p.uploadedAt)} • H{p.houseNo} • {p.plotName}</Text>
                      <Image src={p.imageData} style={styles.photo} />
                      <View style={styles.photoMeta}>
                        <Text>#{i + 1} {p.caption ? `${p.caption} • ` : ""}By {p.uploaderRole === "admin" ? "Agent/Admin" : "Caretaker"}{p.uploaderName ? ` (${p.uploaderName})` : ""}{p.originalFileDate ? ` • File date ${fmtDateTime(p.originalFileDate)}` : ""}{p.locked || ap?.approvedAt ? " • LOCKED" : ""}</Text>
                        <Text style={styles.mono}>SHA-256 {p.sha256}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          );
        })}

        <Text style={styles.h}>SIGNATURES</Text>
        <Text style={styles.para}>IN WITNESS WHEREOF the parties have executed this Agreement on the dates indicated below. Signing order: Tenant → (Caretaker witness, if present) → Landlord → Agency stamp.</Text>
        <View style={styles.sigGrid}>
          <Sig title="1. Tenant Signature Block" name={a.tenantName} lines={[["National ID", a.tenantIdNo || ""], ["Phone No.", a.tenantPhone || ""]]} signature={a.tenantSignature} signedAt={a.tenantSignedAt} mode={a.tenantSignMode} pendingText="Awaiting tenant signature" />
          <Sig title="2. Caretaker Witness (optional)" name={a.caretakerName || ""} lines={[["Role", "Caretaker — witness"]]} signature={a.caretakerSignature} signedAt={a.caretakerApprovedAt || a.caretakerSignedAt} mode="one-tap approval" pendingText={a.caretakerNotPresent ? "Caretaker not present at signing" : "Optional — if available"} />
          <Sig title="3. Landlord Signature Block" name={a.landlordName || ""} lines={[["ID / Reg No.", a.landlordIdNo || ""], ["Phone No.", a.landlordPhone || ""]]} signature={a.landlordSignature} signedAt={a.landlordApprovedAt || a.landlordSignedAt} mode={a.landlordSignMode || "one-tap approval"} pendingText="Awaiting landlord approval" />
          <View style={styles.sigBlock} wrap={false}>
            <Text style={styles.sigTitle}>4. Agency / Agent & Official Stamp</Text>
            <View style={styles.kv}><Text style={styles.k}>Agency</Text><Text style={styles.v}>{AGENCY_NAME}</Text></View>
            <View style={styles.kv}><Text style={styles.k}>Agent Name</Text><Text style={styles.v}>{a.agentName || "______________________"}</Text></View>
            {agentPhone ? <View style={styles.kv}><Text style={styles.k}>Phone</Text><Text style={styles.v}>{agentPhone}</Text></View> : null}
            <Text style={styles.small}>Agent Signature</Text>
            <View style={styles.sigLine}>{a.agentSignature ? <Image src={a.agentSignature} style={styles.sigImg} /> : null}</View>
            {a.agentStampedAt ? (
              <View style={{ alignItems: "center", marginTop: 3 }} wrap={false}>
                <PdfStamp kind="approved" refCode={a.refNo} dateText={a.agentStampedAt} place={`H${a.houseNo} • ${a.plotName}`} stampSrc={stampSrc} width={140} />
              </View>
            ) : (
              <View style={{ alignItems: "center", marginTop: 3 }} wrap={false}>
                <PdfStamp kind="official" refCode={a.refNo} place={`H${a.houseNo} • ${a.plotName}`} stampSrc={stampSrc} width={140} />
                <Text style={styles.pending}>Provisional — awaiting the official Ambua Nest Realty approval stamp</Text>
              </View>
            )}
          </View>
        </View>
        <Text style={styles.initials}>Tenant initials: ______   Landlord initials: ______</Text>

        <View style={styles.footer} fixed>
          <View style={{ flexDirection: "column" }}>
            <Text>{AGENCY_NAME} • {AGREEMENT_TITLE} • Ref {a.refNo}</Text>
            <PdfStampFooter refCode={a.refNo} label={a.agentStampedAt ? "APPROVED & STAMPED" : "OFFICIAL DOCUMENT"} />
          </View>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
