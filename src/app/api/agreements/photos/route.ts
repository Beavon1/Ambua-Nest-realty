import { db } from "@/db";
import { agreements, agreementPhotos, notifications } from "@/db/schema";
import { and, asc, eq, or } from "drizzle-orm";
import { NextRequest } from "next/server";
import { createHash } from "crypto";
import { withApi, jsonOk, jsonError, readJsonBody, roleOf, denyRoles } from "@/lib/api-utils";
import { agencyIdOf } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const STAGES = ["move_in", "move_out"] as const;
const stageKey = (stage: string) => (stage === "move_out" ? "moveOut" : "moveIn") as "moveIn" | "moveOut";
const isApproved = (a: any, stage: string) => !!a[`${stageKey(stage)}ApprovedAt`];

async function loadAgreement(req: NextRequest, body?: any, agencyId?: string) {
  const url = new URL(req.url);
  const token = String((body && body.token) || url.searchParams.get("token") || "");
  const id = String((body && (body.agreementId || body.id)) || url.searchParams.get("agreementId") || "");
  if (token) {
    const rows = await db.select().from(agreements).where(or(eq(agreements.tenantToken, token), eq(agreements.landlordToken, token)));
    return { a: rows[0] as any, viaToken: rows.length ? (rows[0].tenantToken === token ? "tenant" : "landlord") : null };
  }
  if (id) { const rows = await db.select().from(agreements).where(agencyId ? and(eq(agreements.id, id), eq(agreements.agencyId, agencyId)) : eq(agreements.id, id)); return { a: rows[0] as any, viaToken: null as null | "tenant" | "landlord" }; }
  return { a: null, viaToken: null };
}

/** GET /api/agreements/photos?agreementId=… | ?token=…  → { photos, approvals } */
export const GET = withApi(async (req: NextRequest) => {
  const agencyId = await agencyIdOf(req);
  const { a } = await loadAgreement(req, undefined, agencyId);
  if (!a) return jsonError("Agreement not found", 404);
  const photos = await db.select().from(agreementPhotos).where(eq(agreementPhotos.agreementId, a.id)).orderBy(asc(agreementPhotos.uploadedAt));
  return jsonOk({ photos, approvals: approvalSummary(a) });
});

function approvalSummary(a: any) {
  return {
    move_in: { approvedAt: a.moveInApprovedAt, name: a.moveInApprovedName, idNo: a.moveInApprovedIdNo ? `•••${String(a.moveInApprovedIdNo).slice(-3)}` : "", mode: a.moveInApprovalMode, manifestHash: a.moveInManifestHash },
    move_out: { approvedAt: a.moveOutApprovedAt, name: a.moveOutApprovedName, idNo: a.moveOutApprovedIdNo ? `•••${String(a.moveOutApprovedIdNo).slice(-3)}` : "", mode: a.moveOutApprovalMode, manifestHash: a.moveOutManifestHash },
  };
}

/**
 * POST /api/agreements/photos — APPEND a photo (Agent/Admin or Caretaker). Never overwrites.
 * { agreementId, stage, imageData, caption?, originalFileDate?, originalFileName?, deviceStampText?, uploaderName? }
 */
export const POST = withApi(async (req: NextRequest) => {
  const role = denyRoles(req, ["landlord", "tenant"], "uploading condition photos");
  const agencyId = await agencyIdOf(req);
  const body = await readJsonBody(req);
  const { a } = await loadAgreement(req, body, agencyId);
  if (!a) return jsonError("Agreement not found", 404);
  if (a.status === "Voided") return jsonError("Agreement is voided", 410);
  const stage = String(body.stage || "move_in");
  if (!(STAGES as readonly string[]).includes(stage)) return jsonError("stage must be move_in | move_out", 400);
  if (isApproved(a, stage)) return jsonError(`${stage === "move_in" ? "Move-In" : "Move-Out"} photos were approved by the tenant and are LOCKED — no further photos can be added to this stage.`, 423);
  const data = String(body.imageData || "");
  const m = /^data:(image\/(jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(data);
  if (!m) return jsonError("imageData must be a JPEG/PNG/WebP data URL", 400);
  const buf = Buffer.from(m[3], "base64");
  if (buf.length < 24) return jsonError("Image is empty", 400);
  if (buf.length > 3 * 1024 * 1024) return jsonError("Photo too large — max 3 MB each (the app downsizes automatically; try again)", 413);
  const sha256 = createHash("sha256").update(buf).digest("hex");
  const dup = await db.select({ id: agreementPhotos.id }).from(agreementPhotos).where(and(eq(agreementPhotos.agreementId, a.id), eq(agreementPhotos.sha256, sha256)));
  if (dup.length) return jsonError("This exact photo is already on file (identical SHA-256).", 409);
  let originalFileDate: Date | null = null;
  if (body.originalFileDate) { const d = new Date(body.originalFileDate); if (!isNaN(d.getTime())) originalFileDate = d; }
  const [row] = await db.insert(agreementPhotos).values({
    agencyId, agreementId: a.id, stage, imageData: data, sha256, bytes: buf.length, mimeType: m[1],
    caption: String(body.caption || "").slice(0, 200), plotName: a.plotName, houseNo: a.houseNo,
    uploaderRole: role === "caretaker" ? "caretaker" : "admin", uploaderName: String(body.uploaderName || "").slice(0, 80),
    originalFileDate, originalFileName: String(body.originalFileName || "").slice(0, 120), deviceStampText: String(body.deviceStampText || "").slice(0, 200),
  }).returning();
  if (role === "caretaker") {
    try { await db.insert(notifications).values({ type: "photo_uploaded", title: `📷 ${stage === "move_in" ? "Move-In" : "Move-Out"} photo added — ${a.refNo}`, message: `Caretaker uploaded a condition photo for House ${a.houseNo}, ${a.plotName}. SHA-256 ${sha256.slice(0, 12)}…`, recipientRole: "admin", agencyId, plotName: a.plotName, houseNo: a.houseNo, tenantName: a.tenantName, phone: a.tenantPhone || "", tenantId: a.tenantId, status: "unread" }); } catch {}
  }
  return jsonOk(row, 201);
});

/** PUT is intentionally NOT implemented: photo records are immutable. */
export const PUT = withApi(async () => jsonError("Condition photos are immutable — add a new timestamped photo instead of editing.", 405));

/** DELETE /api/agreements/photos?id=… — Admin only, and ONLY while the stage is not yet approved by the tenant. */
export const DELETE = withApi(async (req: NextRequest) => {
  denyRoles(req, ["caretaker", "landlord", "tenant"], "removing condition photos");
  const agencyId = await agencyIdOf(req);
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id) return jsonError("id required", 400);
  const ph = (await db.select().from(agreementPhotos).where(and(eq(agreementPhotos.id, id), eq(agreementPhotos.agencyId, agencyId))))[0] as any;
  if (!ph) return jsonOk({ ok: true });
  const a = (await db.select().from(agreements).where(eq(agreements.id, ph.agreementId)))[0] as any;
  if (ph.locked || (a && isApproved(a, ph.stage))) return jsonError("🔒 Approved by Tenant & Locked — this photo cannot be deleted or replaced by any role, including Admin/Agent.", 423);
  await db.delete(agreementPhotos).where(eq(agreementPhotos.id, id));
  return jsonOk({ ok: true });
});
