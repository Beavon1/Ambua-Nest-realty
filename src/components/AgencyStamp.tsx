"use client";

import React from "react";
import type { AgencyRecord } from "@/lib/types";

interface AgencyStampProps {
  agency: Pick<AgencyRecord, "name" | "tagline" | "location" | "stampData">;
  refCode: string;
  timestamp?: string | null;
  approved?: boolean;
  pendingLabel?: string;
  compact?: boolean;
}

export function AgencyStamp({
  agency,
  refCode,
  timestamp,
  approved = true,
  pendingLabel = "AWAITING ADMIN APPROVAL",
  compact = false,
}: AgencyStampProps) {
  const formattedDate = timestamp
    ? new Date(timestamp).toLocaleString("en-KE", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : new Date().toLocaleDateString("en-KE", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });

  if (!approved) {
    return (
      <div
        className={`inline-flex items-center gap-2 rounded-lg border-2 border-dashed border-amber-500 bg-amber-50 px-3 py-2 text-amber-800 ${
          compact ? "text-xs" : "text-sm"
        }`}
      >
        <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-500" />
        <div>
          <p className="font-bold tracking-wide uppercase">{pendingLabel}</p>
          <p className="text-[11px] text-amber-700">
            Official {agency.name} stamp applies once approved
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center gap-3 rounded-xl border-2 border-emerald-700 bg-emerald-50/70 px-3.5 py-2.5 text-emerald-950 shadow-xs print:border-emerald-800 print:bg-white ${
        compact ? "max-w-xs" : "max-w-sm"
      }`}
    >
      <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-emerald-700 bg-white p-0.5 overflow-hidden">
        {agency.stampData ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={agency.stampData}
            alt={`${agency.name} Official Stamp`}
            className="h-full w-full rounded-full object-contain"
          />
        ) : (
          <span className="text-[9px] font-black text-emerald-800 text-center leading-tight">
            OFFICIAL SEAL
          </span>
        )}
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-900 truncate">
          {agency.name} — APPROVED &amp; STAMPED
        </p>
        <p className="text-[10px] italic text-emerald-800 truncate">
          {agency.tagline || "Where every nest becomes a home"} • {agency.location}
        </p>
        <p className="mt-0.5 font-mono text-[10px] font-semibold text-emerald-700 truncate">
          Ref: {refCode} • {formattedDate}
        </p>
      </div>
    </div>
  );
}
