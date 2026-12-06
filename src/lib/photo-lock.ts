import { db } from "@/db";
import { agreements, agreementPhotos } from "@/db/schema";
import { and, asc, eq } from "drizzle-orm";
import { createHash } from "crypto";

export type LockOpts = { approvedName: string; approvedIdNo?: string; mode: string };
export type LockResult = { locked: number; manifestHash: string } | null;

/**
 * Lock every photo of a stage (move_in | move_out) and record the tenant's condition approval.
 * Idempotent: returns null if the stage is already approved. No endpoint can undo this.
 */
export async function lockStagePhotos(a: any, stage: "move_in" | "move_out", opts: LockOpts): Promise<LockResult> {
  const key = stage === "move_in" ? "moveIn" : "moveOut";
  if (a[`${key}ApprovedAt`]) return null;
  const photos = await db.select().from(agreementPhotos)
    .where(and(eq(agreementPhotos.agreementId, a.id), eq(agreementPhotos.stage, stage)))
    .orderBy(asc(agreementPhotos.uploadedAt));
  if (!photos.length) return null;
  const manifest = createHash("sha256").update(photos.map(p => p.sha256).sort().join("\n")).digest("hex");
  const now = new Date();
  await db.update(agreementPhotos).set({ locked: true, lockedAt: now })
    .where(and(eq(agreementPhotos.agreementId, a.id), eq(agreementPhotos.stage, stage)));
  const patch: any = { updatedAt: now };
  patch[`${key}ApprovedAt`] = now;
  patch[`${key}ApprovedName`] = opts.approvedName;
  patch[`${key}ApprovedIdNo`] = String(opts.approvedIdNo || "").replace(/\D/g, "");
  patch[`${key}ApprovalMode`] = opts.mode;
  patch[`${key}ManifestHash`] = manifest;
  await db.update(agreements).set(patch).where(eq(agreements.id, a.id));
  return { locked: photos.length, manifestHash: manifest };
}
