import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { agencies, users } from "@/db/schema";
import { createSession, fail, hashPassword, isUniqueViolation } from "@/lib/auth";
import { TRIAL_DAYS } from "@/lib/billing";
import { adminEmail } from "@/lib/bootstrap";

function makeCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(5);
  return "ANR" + Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const agencyName = String(body.agencyName ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const name = String(body.name ?? "").trim() || agencyName;
  const phone = String(body.phone ?? "").trim();
  const password = String(body.password ?? "");

  if (!agencyName || !email) return fail("Agency name, email and password are required");
  if (!/^\S+@\S+\.\S+$/.test(email)) return fail("Enter a valid email");
  if (email === adminEmail()) return fail("This email is reserved", 409);
  if (password.length < 8) return fail("Password must be at least 8 characters");

  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (existing) return fail("An account with this email already exists", 409);

  try {
    const user = await db.transaction(async (tx) => {
      const [agency] = await tx
        .insert(agencies)
        .values({
          name: agencyName,
          code: makeCode(),
          billingPhone: phone,
          billingEmail: email,
          trialEndsAt: new Date(Date.now() + TRIAL_DAYS * 86400000),
        })
        .returning();
      const [u] = await tx
        .insert(users)
        .values({ agencyId: agency.id, name, email, passwordHash: hashPassword(password), role: "owner" })
        .returning();
      return u;
    });
    await createSession(user.id);
    return NextResponse.json({ ok: true, redirect: "/" });
  } catch (e) {
    if (isUniqueViolation(e)) return fail("Account already exists, please sign in", 409);
    throw e;
  }
}
