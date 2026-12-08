import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, fail } from "@/lib/auth";
import { demoLoginEnabled } from "@/lib/brand";
import { adminEmail, ensurePlatformOwner } from "@/lib/bootstrap";

// Owner quick login. Disabled in production unless ENABLE_DEMO_LOGIN=true (preview only).
export async function POST() {
  if (!demoLoginEnabled()) return fail("Not available", 404);
  await ensurePlatformOwner(true);
  const [user] = await db.select().from(users).where(eq(users.email, adminEmail())).limit(1);
  if (!user) return fail("Owner account not found", 404);
  await createSession(user.id);
  return NextResponse.json({ ok: true, redirect: "/" });
}
