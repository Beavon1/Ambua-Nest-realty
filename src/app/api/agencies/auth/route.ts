import { db } from "@/db";
import { agencies } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { withApi, jsonOk, jsonError, readJsonBody } from "@/lib/api-utils";
import { hashPassword, primaryAgencyId, subscriptionOf, sessionCookie, clearSessionCookie } from "@/lib/tenant";

export const dynamic = "force-dynamic";

/* Session cookies are signed and HttpOnly — see signSession() in lib/tenant. */

/** POST { email, password } → sign in to an agency workspace (sets anr_agency cookie). */
export const POST = withApi(async (req: NextRequest) => {
  const body = await readJsonBody(req);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (!email || !password) return jsonError("Email and password are required", 400);
  const rows = await db.select().from(agencies).where(eq(agencies.email, email));
  const a: any = rows[0];
  if (!a || !a.passwordHash || a.passwordHash !== hashPassword(password)) return jsonError("Invalid email or password", 401);
  if (a.status === "suspended") return jsonError("This workspace is suspended — contact the platform owner.", 403);
  const res = jsonOk({ ok: true, agency: { id: a.id, slug: a.slug, name: a.name, plan: a.plan, status: subscriptionOf(a).status } });
  res.headers.append("Set-Cookie", sessionCookie(a.slug));
  return res;
});

/** DELETE → sign out (back to the primary workspace). */
export const DELETE = withApi(async () => {
  const pid = await primaryAgencyId();
  const res = jsonOk({ ok: true, agency: pid });
  res.headers.append("Set-Cookie", clearSessionCookie());
  return res;
});
