import { db } from "@/db";
import { agreements, agreementPhotos, notifications } from "@/db/schema";
import { and, asc, eq, or } from "drizzle-orm";
import { NextRequest } from "next/server";
import { createHash } from "crypto";
import { withApi, jsonOk, jsonError, readJsonBody, roleOf } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

const normId = (s: any) => String(s || "").replace(/\D/g, "");

/**
 * POST /api/agreements/photos/approve — Tenant Condition Approval → HARD LOCK of a stage.
 *  Online:   { token, stage, idNumber, agree:true }                          — tenant's own link, ID verified
 *  Recorded: { agreementId, stage, approvedName, approvedIdNo, agree:true }  — Admin/Caretaker records the tenant's in-person confirmation
 * Effects: all photos of the stage get locked=true + lockedAt; a manifest SHA-256 (of the sorted photo hashes) is stored.
 * There is no endpoint to undo an approval.
 */
export const POST = withApi(async (req: NextRequest) => {
  const body = await readJsonBody(req);
  const role = roleOf(req);
  const stage = String(body.stage || "");
  if (stage !== "move_in" && stage !== "move_out") return jsonError("stage must be move_in | move_out", 400);
  if (body.agree !== true) return jsonError('Tick "I confirm the photos accurately show the condition of the unit"', 400);

  let a: any = null; let viaToken: "tenant" | "landlord" | null = null;
  if (body.token) {
    const rows = await db.select().from(agreements).where(or(eq(agreements.tenantToken, String(body.token)), eq(agreements.landlordToken, String(body.token))));
    if (!rows.length) return jsonError("Invalid signing link", 404);
    a = rows[0]; viaToken = a.tenantToken === String(body.token) ? "tenant" : "landlord";
    if (viaToken !== "tenant") return jsonError("Only the Tenant can approve condition photos", 403);
  } else {
    if (role === "landlord") return jsonError("Landlord view is read-only — condition approval is given by the Tenant.", 403);
    a = (await db.select().from(agreements).where(eq(agreements.id, String(body.agreementId || body.id || ""))))[0];
    if (!a) return jsonError("Agreement not found", 404);
  }
  if (a.status === "Voided") return jsonError("Agreement is voided", 410);
  const key = stage === "move_in" ? "moveIn" : "moveOut";
  if (a[`${key}ApprovedAt`]) return jsonError("This stage is already approved and locked.", 409);

  const photos = await db.select().from(agreementPhotos).where(and(eq(agreementPhotos.agreementId, a.id), eq(agreementPhotos.stage, stage))).orderBy(asc(agreementPhotos.uploadedAt));
  if (!photos.length) return jsonError("There are no photos in this stage to approve yet.", 409);

  let approvedName = a.tenantName; let approvedIdNo = a.tenantIdNo || ""; let mode = "recorded";
  if (viaToken === "tenant") {
    if (a.tenantIdNo && normId(body.idNumber) !== normId(a.tenantIdNo)) return jsonError("National ID does not match the tenant on this agreement.", 403);
    if (!a.tenantIdNo && normId(body.idNumber).length >= 6) approvedIdNo = normId(body.idNumber);
    mode = "online";
  } else {
    approvedName = String(body.approvedName || a.tenantName).trim();
    approvedIdNo = normId(body.approvedIdNo || a.tenantIdNo || "");
    if (!approvedName) return jsonError("Tenant name required", 400);
    mode = `recorded by ${role}`;
  }
  const manifest = createHash("sha256").update(photos.map(p => p.sha256).sort().join("\n")).digest("hex");
  const now = new Date();
  await db.update(agreementPhotos).set({ locked: true, lockedAt: now }).where(and(eq(agreementPhotos.agreementId, a.id), eq(agreementPhotos.stage, stage)));
  const patch: any = { updatedAt: now };
  patch[`${key}ApprovedAt`] = now; patch[`${key}ApprovedName`] = approvedName; patch[`${key}ApprovedIdNo`] = approvedIdNo; patch[`${key}ApprovalMode`] = mode; patch[`${key}ManifestHash`] = manifest;
  const [row] = await db.update(agreements).set(patch).where(eq(agreements.id, a.id)).returning();
  const label = stage === "move_in" ? "Move-In" : "Move-Out";
  try {
    await db.insert(notifications).values({ type: "photos_approved", title: `🔒 ${label} photos approved & locked — ${a.refNo}`, message: `${approvedName} approved ${photos.length} ${label.toLowerCase()} condition photo(s) for House ${a.houseNo}, ${a.plotName} (${mode}). Manifest SHA-256 ${manifest.slice(0, 16)}…. Photos are now permanently locked for all roles.`, recipientRole: "admin", plotName: a.plotName, houseNo: a.houseNo, tenantName: a.tenantName, phone: a.tenantPhone || "", tenantId: a.tenantId, status: "unread" });
    await db.insert(notifications).values({ type: "photos_approved", title: `🔒 ${label} photos locked — H${a.houseNo}`, message: `Tenant approved the ${label.toLowerCase()} condition photos for House ${a.houseNo}. No more changes are possible.`, recipientRole: "caretaker", plotName: a.plotName, houseNo: a.houseNo, tenantName: a.tenantName, phone: a.tenantPhone || "", tenantId: a.tenantId, status: "unread" });
  } catch {}
  const { tenantToken, landlordToken, ...safe } = row as any;
  return jsonOk({ ...(viaToken ? safe : row), lockedPhotos: photos.length, manifestHash: manifest });
});
