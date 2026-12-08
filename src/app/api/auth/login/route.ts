import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import { createSession, fail, verifyPassword } from "@/lib/auth";
import { adminEmail, ensurePlatformOwner } from "@/lib/bootstrap";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  if (!email || !password) return fail("Email and password are required");

  // Lazy safety net: guarantees the platform owner exists even if boot-time seeding was skipped.
  if (email === adminEmail()) await ensurePlatformOwner(true).catch(() => undefined);

  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user || !verifyPassword(password, user.passwordHash)) return fail("Invalid email or password", 401);

  await createSession(user.id);
  return NextResponse.json({ ok: true, redirect: user.role === "platform" ? "/platform" : "/" });
}
