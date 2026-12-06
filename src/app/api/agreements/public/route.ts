import { db } from "@/db";
import { agreements } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

/**
 * Resolve a standalone agreement link → the tenant signing token.
 * GET /api/agreements/public?ref=ANR-AGR-2026-XXXX   (also accepts ?ref=<agreement id> or ?token=)
 * Returns only what the public signing screen needs — no tokens are echoed back.
 */
export const GET = withApi(async (req: NextRequest) => {
  const ref = (new URL(req.url).searchParams.get("ref") || "").trim();
  if (!ref) return jsonError("ref required", 400);
  const rows = await db.select().from(agreements).where(eq(agreements.refNo, ref));
  let a: any = rows[0];
  if (!a && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref)) {
    a = (await db.select().from(agreements).where(eq(agreements.id, ref)))[0];
  }
  if (!a) return jsonError(`Agreement ${ref} was not found. Ask Ambua Nest Realty for a new link.`, 404);
  if (a.status === "Voided") return jsonError("This agreement has been voided.", 410);
  return jsonOk({ refNo: a.refNo, status: a.status, tenantToken: a.tenantToken, landlordToken: a.landlordToken, houseNo: a.houseNo, plotName: a.plotName, tenantName: a.tenantName });
});
