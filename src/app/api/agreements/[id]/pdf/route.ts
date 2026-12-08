import { db } from "@/db";
import { agreements, agreementPhotos } from "@/db/schema";
import { eq, asc } from "drizzle-orm";
import { settingsFor } from "@/lib/tenant";
import { NextRequest, NextResponse } from "next/server";
import { readFileSync, existsSync } from "fs";
import path from "path";
import React from "react";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Load a bundled brand asset (public/brand/*.png) as a data URL so react-pdf can embed it. */
function brandDataUrl(file: string) {
  try {
    const p = path.join(process.cwd(), "public", "brand", file);
    if (!existsSync(p)) return undefined;
    return `data:image/png;base64,${readFileSync(p).toString("base64")}`;
  } catch { return undefined; }
}

/** GET /api/agreements/:id/pdf?token=… (token optional: public access for the signing page) → A4 PDF */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const rows = await db.select().from(agreements).where(eq(agreements.id, id));
    if (!rows.length) return NextResponse.json({ ok: false, error: "Agreement not found" }, { status: 404 });
    const a: any = rows[0];
    const token = new URL(req.url).searchParams.get("token");
    const role = (req.headers.get("x-role") || "").toLowerCase();
    // Public callers (signing page) must present a valid token; app views send x-role
    if (!role && token && token !== a.tenantToken && token !== a.landlordToken) return NextResponse.json({ ok: false, error: "Invalid token" }, { status: 403 });
    const st: any = (await settingsFor(String(a.agencyId || ""))) || {};
    // Prefer the small PDF-optimised brand copies; uploaded Base64 overrides still win
    const logoSrc = st.logoData || brandDataUrl("logo-pdf.png") || brandDataUrl("logo.png");
    const stampSrc = st.stampData || brandDataUrl("stamp-pdf.png") || brandDataUrl("stamp.png");

    const photos = await db.select().from(agreementPhotos).where(eq(agreementPhotos.agreementId, a.id)).orderBy(asc(agreementPhotos.uploadedAt));
    const approvals = {
      move_in: { approvedAt: a.moveInApprovedAt, name: a.moveInApprovedName, idNo: a.moveInApprovedIdNo ? `•••${String(a.moveInApprovedIdNo).slice(-3)}` : "", mode: a.moveInApprovalMode, manifestHash: a.moveInManifestHash },
      move_out: { approvedAt: a.moveOutApprovedAt, name: a.moveOutApprovedName, idNo: a.moveOutApprovedIdNo ? `•••${String(a.moveOutApprovedIdNo).slice(-3)}` : "", mode: a.moveOutApprovalMode, manifestHash: a.moveOutManifestHash },
    };
    const { renderToBuffer } = await import("@react-pdf/renderer");
    const { AgreementPdf } = await import("@/lib/agreement-pdf");
    const buffer = await renderToBuffer(React.createElement(AgreementPdf, { a, logoSrc, stampSrc, agentPhone: st.phone || "", photos: photos as any, approvals }) as any);
    const bytes = new Uint8Array(buffer);
    const download = new URL(req.url).searchParams.get("download") !== "0";
    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="Tenancy-Agreement-${a.refNo}-H${String(a.houseNo).replace(/[^\w-]/g, "")}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: any) {
    console.error("[agreement pdf]", err);
    return NextResponse.json({ ok: false, error: err?.message || "PDF generation failed" }, { status: 500 });
  }
}
