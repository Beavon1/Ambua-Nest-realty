import { timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import { fail, hashPassword } from "@/lib/auth";
import { adminEmail, ensurePlatformOwner } from "@/lib/bootstrap";

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Recovery path so the platform owner can never be locked out.
 * Auth: header `x-platform-secret` (or `x-till-key`) must equal PLATFORM_SECRET or TILL_SMS_KEY.
 * Body: { "password": "new password (8+)", "email"?: "owner email (default ADMIN_EMAIL)" }
 */
export async function POST(req: Request) {
  const secrets = [process.env.PLATFORM_SECRET, process.env.TILL_SMS_KEY].filter(Boolean) as string[];
  if (!secrets.length) return fail("No PLATFORM_SECRET / TILL_SMS_KEY configured", 503);
  const provided = req.headers.get("x-platform-secret") ?? req.headers.get("x-till-key") ?? "";
  if (!provided || !secrets.some((s) => same(provided, s))) return fail("Unauthorized", 401);

  const body = await req.json().catch(() => ({}));
  const password = String(body.password ?? "");
  const email = String(body.email ?? adminEmail()).trim().toLowerCase();
  if (password.length < 8) return fail("Password must be at least 8 characters");

  await ensurePlatformOwner(true);
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (!user || user.role !== "platform") return fail("Platform owner account not found", 404);

  await db.update(users).set({ passwordHash: hashPassword(password) }).where(eq(users.id, user.id));
  await db.delete(sessions).where(eq(sessions.userId, user.id));
  return NextResponse.json({
    ok: true,
    note: "Password reset. If ADMIN_PASSWORD is set in the environment it takes precedence, so update or remove it too.",
  });
}
