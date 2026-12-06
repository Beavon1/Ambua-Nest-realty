import React from "react";
import { View, Text, Image, StyleSheet } from "@react-pdf/renderer";
import { AGENCY_NAME, AGENCY_TAGLINE, fmtDateTime } from "./agreement-text";

const GREEN = "#0F3D2E";

const s = StyleSheet.create({
  box: { borderWidth: 2, borderColor: GREEN, borderRadius: 6, padding: 6, alignItems: "center", backgroundColor: "#ffffff" },
  row: { flexDirection: "row", alignItems: "center" },
  img: { width: 40, height: 40, marginRight: 6, objectFit: "contain" },
  name: { fontSize: 10, fontFamily: "Helvetica-Bold", color: GREEN, letterSpacing: 0.6 },
  tag: { fontSize: 6.5, fontFamily: "Helvetica-Oblique", color: "#475569" },
  place: { fontSize: 6.2, color: "#64748b" },
  band: { backgroundColor: GREEN, color: "#ffffff", fontSize: 7, fontFamily: "Helvetica-Bold", letterSpacing: 1, paddingVertical: 1.5, paddingHorizontal: 4, marginTop: 3, borderRadius: 2 },
  ref: { fontSize: 6.5, fontFamily: "Courier", color: "#0f172a", marginTop: 2 },
  date: { fontSize: 6.2, color: "#475569" },
});

export type PdfStampKind = "approved" | "official" | "clearance" | "inspection" | "statement";
const LABEL: Record<PdfStampKind, string> = {
  approved: "APPROVED & STAMPED",
  official: "OFFICIAL AGENCY STAMP",
  clearance: "VACATE CLEARANCE — APPROVED",
  inspection: "CONDITION REPORT — CERTIFIED",
  statement: "OFFICIAL STATEMENT",
};

/**
 * Ambua Nest Realty official stamp for @react-pdf documents.
 * Use inside a View with wrap={false} so it is never split across pages.
 */
export function PdfStamp({ kind = "official", refCode, dateText, place, stampSrc, width = 150 }: { kind?: PdfStampKind; refCode: string; dateText?: any; place?: string; stampSrc?: string; width?: number }) {
  const when = dateText ? fmtDateTime(dateText) : fmtDateTime(new Date());
  return (
    <View style={[s.box, { width }]} wrap={false}>
      <View style={s.row}>
        {stampSrc ? <Image src={stampSrc} style={s.img} /> : null}
        <View>
          <Text style={s.name}>{AGENCY_NAME}</Text>
          <Text style={s.tag}>"{AGENCY_TAGLINE}"</Text>
          <Text style={s.place}>Eldoret • Kenya</Text>
        </View>
      </View>
      <Text style={s.band}>{LABEL[kind]}</Text>
      <Text style={s.ref}>Ref: {refCode}</Text>
      <Text style={s.date}>{when}</Text>
      {place ? <Text style={s.date}>{place}</Text> : null}
    </View>
  );
}

/** Slim stamp strip for fixed page footers (every page of a PDF). */
export function PdfStampFooter({ refCode, label = "OFFICIAL DOCUMENT" }: { refCode: string; label?: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }} wrap={false}>
      <Text style={{ fontSize: 6.2, fontFamily: "Helvetica-Bold", color: GREEN, letterSpacing: 0.8 }}>🔏 {AGENCY_NAME} — {label}</Text>
      <Text style={{ fontSize: 6.2, color: "#64748b", marginLeft: 6 }}>Ref {refCode}</Text>
    </View>
  );
}
