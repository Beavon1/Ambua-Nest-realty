import { db } from "@/db";
import { agencies } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody } from "@/lib/api-utils";
import { AGENCY_COOKIE, resolveAgency, subscriptionOf } from "@/lib/tenant";

export const dynamic = "force-dynamic";

const cookie = (value: string, maxAge = 60 * 60 * 24 * 30) => `${AGENCY_COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;

/** POST { slug } — switch workspaces (Platform Owner may open any; others only their own). */
export const POST = withApi(async (req: NextRequest) => {
  const me = await resolveAgency(req);
  const body = await readJsonBody(req);
  const slug = String(body.slug || "").trim().toLowerCase();
  if (!slug) return jsonError("slug required", 400);
  const rows = await db.select().from(agencies).where(eq(agencies.slug, slug));
  const target: any = rows[0];
  if (!target) return jsonError("Workspace not found", 404);
  if (!me.isPrimary && me.id !== target.id) return jsonError("You can only open your own workspace", 403);
  const res = jsonOk({ ok: true, agency: { id: target.id, slug: target.slug, name: target.name, plan: target.plan, status: subscriptionOf(target).status } });
  res.headers.append("Set-Cookie", cookie(target.slug));
  return res;
});
