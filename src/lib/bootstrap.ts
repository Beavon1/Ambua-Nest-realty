import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { agencies, users } from "@/db/schema";
import { hashPassword, verifyPassword } from "@/lib/auth";

export const DEFAULT_ADMIN_EMAIL = "eldorethousefinder.helpdesk@gmail.com";
const OWNER_AGENCY_NAME = "Ambua Nest Realty";
const DEV_DEFAULT_PASSWORD = "Owner@12345";

export function adminEmail() {
  return (process.env.ADMIN_EMAIL || process.env.PLATFORM_ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
}

function adminPasswordFromEnv() {
  return process.env.ADMIN_PASSWORD || process.env.PLATFORM_ADMIN_PASSWORD || "";
}

let lastRun = 0;

/**
 * Idempotently ensures the primary Platform Owner exists (and owns an agency workspace),
 * so the platform can never be locked out. If ADMIN_PASSWORD is set it is the source of truth.
 * Without it: a fixed dev password outside production, and a random one in production
 * (recover with POST /api/platform/reset-password).
 */
export async function ensurePlatformOwner(force = false) {
  if (!force && Date.now() - lastRun < 30_000) return;
  lastRun = Date.now();

  const email = adminEmail();
  const envPw = adminPasswordFromEnv();
  const isProd = process.env.NODE_ENV === "production";

  let [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);

  // Make sure the owner has their own agency workspace.
  let agencyId = user?.agencyId ?? null;
  if (!agencyId) {
    const [existing] = await db.select().from(agencies).where(eq(agencies.code, "ANRHQ")).limit(1);
    if (existing) agencyId = existing.id;
    else {
      const [a] = await db
        .insert(agencies)
        .values({
          name: OWNER_AGENCY_NAME,
          code: "ANRHQ",
          billingEmail: email,
          trialEndsAt: new Date(Date.now() + 30 * 86400000),
          paidUntil: new Date(Date.now() + 3650 * 86400000),
        })
        .onConflictDoNothing()
        .returning();
      if (a) agencyId = a.id;
      else {
        const [again] = await db.select().from(agencies).where(eq(agencies.code, "ANRHQ")).limit(1);
        agencyId = again?.id ?? null;
      }
    }
  }

  if (!user) {
    const pw = envPw || (isProd ? randomBytes(18).toString("hex") : DEV_DEFAULT_PASSWORD);
    await db
      .insert(users)
      .values({ agencyId, name: "Platform Owner", email, passwordHash: hashPassword(pw), role: "platform" })
      .onConflictDoNothing();
    if (!envPw && isProd) {
      console.warn(
        "[bootstrap] Platform owner created with a random password. Set ADMIN_PASSWORD or call /api/platform/reset-password.",
      );
    }
    return;
  }

  const patch: Partial<typeof users.$inferInsert> = {};
  if (user.role !== "platform") patch.role = "platform";
  if (!user.agencyId && agencyId) patch.agencyId = agencyId;
  if (envPw && !verifyPassword(envPw, user.passwordHash)) patch.passwordHash = hashPassword(envPw);
  if (Object.keys(patch).length) await db.update(users).set(patch).where(eq(users.id, user.id));
  user = { ...user, ...patch } as typeof user;
}
