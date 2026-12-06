"use client";
import { AGENCY_NAME, AGENCY_TAGLINE } from "@/lib/agreement-text";

/**
 * Ambua Nest Realty — universal official digital stamp.
 * Renders automatically on every document/receipt/notice/statement, screen + print.
 * Crisp double border + agency name + tagline + reference + date/time. No manual placement.
 */
export type StampKind = "approved" | "official" | "clearance" | "inspection" | "statement";

const KIND_LABEL: Record<StampKind, string> = {
  approved: "APPROVED & STAMPED",
  official: "OFFICIAL AGENCY STAMP",
  clearance: "VACATE CLEARANCE — APPROVED",
  inspection: "CONDITION REPORT — CERTIFIED",
  statement: "OFFICIAL STATEMENT",
};

export default function OfficialStamp({
  kind = "official",
  refCode,
  dateText,
  size = "md",
  stampSrc = "/brand/stamp.png",
  place,
  className = "",
  footnote,
}: {
  kind?: StampKind;
  refCode: string;
  dateText?: string;
  size?: "sm" | "md" | "lg";
  stampSrc?: string;
  place?: string;       // e.g. plot — house
  className?: string;
  footnote?: string;
}) {
  const when = dateText || new Date().toLocaleString("en-KE", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const dims = size === "lg"
    ? { w: "w-64", img: "w-24 h-24", name: "text-[15px]", tag: "text-[10px]", label: "text-[12px]", meta: "text-[10px]", pad: "p-4" }
    : size === "sm"
      ? { w: "w-44", img: "w-12 h-12", name: "text-[11px]", tag: "text-[7px]", label: "text-[8px]", meta: "text-[7.5px]", pad: "p-2" }
      : { w: "w-56", img: "w-16 h-16", name: "text-[13px]", tag: "text-[8.5px]", label: "text-[10px]", meta: "text-[9px]", pad: "p-3" };
  return (
    <div
      className={`${dims.w} ${dims.pad} shrink-0 rounded-xl bg-white text-center select-none ${className}`}
      style={{
        border: "3px double #0F3D2E",
        boxShadow: "inset 0 0 0 1px #0F3D2E",
        printColorAdjust: "exact",
        WebkitPrintColorAdjust: "exact",
      }}
      role="img"
      aria-label={`${AGENCY_NAME} official stamp — ${KIND_LABEL[kind]} — ${refCode}`}
    >
      <div className="flex items-center justify-center gap-2">
        <img src={stampSrc} alt="" aria-hidden="true" className={`${dims.img} object-contain`} style={{ opacity: 0.95 }} />
        <div className="text-left leading-tight">
          <div className={`${dims.name} font-extrabold tracking-wide text-[#0F3D2E]`}>{AGENCY_NAME}</div>
          <div className={`${dims.tag} italic text-slate-600`}>"{AGENCY_TAGLINE}"</div>
          <div className={`${dims.meta} text-slate-500`}>Eldoret • Kenya</div>
        </div>
      </div>
      <div
        className={`mt-1.5 ${dims.label} font-extrabold tracking-[0.14em] text-white`}
        style={{ backgroundColor: "#0F3D2E", borderRadius: 4, padding: "2px 4px", printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}
      >
        {KIND_LABEL[kind]}
      </div>
      <div className={`${dims.meta} mt-1 font-bold text-slate-800 font-mono break-all`}>Ref: {refCode}</div>
      <div className={`${dims.meta} text-slate-600`}>{when}</div>
      {place && <div className={`${dims.meta} text-slate-500 truncate`} title={place}>{place}</div>}
      {footnote && <div className={`${dims.meta} text-slate-400 mt-0.5`}>{footnote}</div>}
    </div>
  );
}

/** Compact inline stamp chip for report headers/tables (still print-safe). */
export function StampChip({ kind = "statement", refCode, dateText }: { kind?: StampKind; refCode: string; dateText?: string }) {
  const when = dateText || new Date().toLocaleDateString("en-KE", { day: "2-digit", month: "short", year: "numeric" });
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0F3D2E] bg-white px-2.5 py-1 text-[9.5px] font-extrabold text-[#0F3D2E]" style={{ printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}>
      🔏 {AGENCY_NAME} • {KIND_LABEL[kind]} • <span className="font-mono">{refCode}</span> • {when}
    </span>
  );
}
