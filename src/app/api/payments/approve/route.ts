import { db } from "@/db";
import { payments } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody } from "@/lib/api-utils";

export const dynamic = "force-dynamic";

export const POST = withApi(async (req: NextRequest) => {
  const body = await readJsonBody(req);
  if (!body.id) return jsonError("id required", 400);
  if (String(body.id).startsWith("temp-")) return jsonError("This entry has not synced to the cloud yet — sync first, then approve.", 409);
  const action = body.action || "approve";
  if (action !== "approve" && action !== "pending") return jsonError("action must be approve|pending", 400);
  const [row] = await db
    .update(payments)
    .set(action === "approve" ? { status: "Approved", approvedAt: new Date() } : { status: "Pending", approvedAt: null })
    .where(eq(payments.id, body.id))
    .returning();
  if (!row) return jsonError("Payment not found", 404);
  return jsonOk(row);
});
