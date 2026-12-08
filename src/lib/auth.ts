import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { agencies, sessions, users } from "@/db/schema";
import { accessState } from "@/lib/billing";

export const SESSION_COOKIE = "anr_session";
const SESSION_DAYS = 14;

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, "hex");
  const b = scryptSync(password, salt, 64);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function createSession(userId: number) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000);
  await db.insert(sessions).values({ token, userId, expiresAt });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.token, token));
  jar.delete(SESSION_COOKIE);
}

export async function getSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const [s] = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.token, token), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!s) return null;
  const [user] = await db.select().from(users).where(eq(users.id, s.userId)).limit(1);
  if (!user) return null;
  let agency = null;
  if (user.agencyId) {
    const [a] = await db.select().from(agencies).where(eq(agencies.id, user.agencyId)).limit(1);
    agency = a ?? null;
  }
  return { user, agency };
}

export function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/** Guard for agency-scoped API routes. Every query must use ctx.agency.id. */
export async function requireAgency(write = false) {
  const s = await getSession();
  // The platform owner may also operate their OWN agency workspace (never anyone else's).
  if (!s || !s.agency || (s.user.role !== "owner" && s.user.role !== "platform")) {
    return { error: fail("Not signed in", 401) } as const;
  }
  if (write) {
    const st = accessState(s.agency);
    if (!st.canWrite) {
      return {
        error: fail(
          st.state === "suspended"
            ? "This workspace is suspended. Contact support."
            : "Your free trial / subscription has ended. Please renew to continue.",
          402,
        ),
      } as const;
    }
  }
  return { ctx: { user: s.user, agency: s.agency } } as const;
}

export async function requirePlatform() {
  const s = await getSession();
  if (!s || s.user.role !== "platform") return { error: fail("Forbidden", 403) } as const;
  return { ctx: s } as const;
}

export function isUniqueViolation(e: unknown) {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === "23505" || err?.cause?.code === "23505";
}
