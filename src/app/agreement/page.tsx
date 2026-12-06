"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { apiGet } from "@/lib/safe-fetch";
import SigningScreen from "@/components/SigningScreen";
import { AGENCY_NAME, AGENCY_TAGLINE } from "@/lib/agreement-text";

type Resolved = { refNo: string; tenantToken: string; landlordToken: string; houseNo: string; plotName: string; tenantName: string; status: string };

/**
 * Standalone agreement link: /agreement?agreement=ANR-AGR-2026-XXXX
 * Also accepts ?ref=… or ?token=… . No account or password required.
 */
function AgreementLinkInner() {
  const params = useSearchParams();
  const ref = params.get("agreement") || params.get("ref") || "";
  const tokenParam = params.get("token") || "";
  const party = (params.get("party") || "").toLowerCase();
  const [token, setToken] = useState(tokenParam);
  const [info, setInfo] = useState<Resolved | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (tokenParam) { setToken(tokenParam); return; }
    if (!ref) { setError("No agreement reference in the link. Use the link Ambua Nest Realty sent you."); return; }
    (async () => {
      const r = await apiGet<Resolved>(`/api/agreements/public?ref=${encodeURIComponent(ref)}`);
      if (r.ok && r.data) {
        setInfo(r.data);
        setToken(party === "landlord" ? r.data.landlordToken : r.data.tenantToken);
      } else setError(r.error || "Agreement not found");
    })();
  }, [ref, tokenParam, party]);

  if (error) return (
    <div className="min-h-screen bg-[#F7F5F0] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-red-200 p-6 max-w-md text-center">
        <div className="text-3xl">⚠️</div>
        <div className="font-extrabold text-slate-900 mt-2">Agreement link problem</div>
        <p className="text-sm text-slate-600 mt-1">{error}</p>
        <p className="text-xs text-slate-400 mt-3">{AGENCY_NAME} • {AGENCY_TAGLINE}</p>
      </div>
    </div>
  );
  if (!token) return <div className="min-h-screen bg-[#F7F5F0] flex items-center justify-center text-slate-500">Loading agreement{ref ? ` ${ref}` : ""}…</div>;
  return <SigningScreen token={token} />;
}

export default function AgreementLinkPage() {
  return <Suspense fallback={<div className="min-h-screen bg-[#F7F5F0] flex items-center justify-center text-slate-500">Loading agreement…</div>}><AgreementLinkInner /></Suspense>;
}
