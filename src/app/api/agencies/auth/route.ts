import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { agencies } from "@/db/schema";
import { ensureBootstrapped } from "@/db/bootstrap";
import {
  LOGGED_OUT_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  serializeAgencyPublic,
  signSessionToken,
} from "@/lib/tenant";
import { verifyPassword } from "@/lib/crypto";
import { jsonError } from "@/lib/api-utils";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const body = await req.json().catch(() => null);
    if (!body) return jsonError("Invalid JSON body.", 400);

    if (body.action === "logout") {
      const res = NextResponse.json({ ok: true, loggedOut: true });
      res.cookies.delete(SESSION_COOKIE_NAME);
      res.cookies.set(LOGGED_OUT_COOKIE_NAME, "1", {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 7 * 24 * 60 * 60,
      });
      return res;
    }

    if (body.action === "primary-direct") {
      const [primary] = await db
        .select()
        .from(agencies)
        .where(eq(agencies.isPrimary, true))
        .limit(1);
      if (!primary) return jsonError("Primary workspace not found.", 404);
      const res = NextResponse.json({
        ok: true,
        agency: serializeAgencyPublic(primary),
      });
      res.cookies.set(SESSION_COOKIE_NAME, signSessionToken(primary.id), {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 30 * 24 * 60 * 60,
      });
      res.cookies.delete(LOGGED_OUT_COOKIE_NAME);
      return res;
    }

    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!email || !password) {
      return jsonError("Email and password are required.", 400);
    }

    const rows = await db
      .select()
      .from(agencies)
      .where(eq(agencies.email, email))
      .limit(1);

    const found = rows[0];
    if (!found) {
      return jsonError("Invalid email or password.", 401);
    }

    if (found.isPrimary && !found.passwordHash) {
      return jsonError(
        "Use Primary Direct Access or set an owner password in Settings.",
        401
      );
    }

    if (!verifyPassword(password, found.passwordHash)) {
      return jsonError("Invalid email or password.", 401);
    }

    const res = NextResponse.json({
      ok: true,
      agency: serializeAgencyPublic(found),
    });
    res.cookies.set(SESSION_COOKIE_NAME, signSessionToken(found.id), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });
    res.cookies.delete(LOGGED_OUT_COOKIE_NAME);
    return res;
  } catch (err) {
    console.error("POST /api/agencies/auth error:", err);
    return jsonError(err instanceof Error ? err.message : "Authentication failed.", 500);
  }
}
