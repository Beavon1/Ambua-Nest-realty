import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { agencies } from "@/db/schema";
import { ensureBootstrapped } from "@/db/bootstrap";
import {
  LOGGED_OUT_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  resolveAuthenticatedAgency,
  serializeAgencyPublic,
  signSessionToken,
} from "@/lib/tenant";
import { hashPassword } from "@/lib/crypto";
import { PLATFORM_TRIAL_DAYS, SUBSCRIPTION_PLANS, type PlanKey } from "@/lib/types";
import { jsonError, assertWritableAgency } from "@/lib/api-utils";
import { eq } from "drizzle-orm";
import crypto from "crypto";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const body = await req.json().catch(() => null);
    if (!body) return jsonError("Invalid JSON body.", 400);

    const name = String(body.name || "").trim();
    const managerName = String(body.managerName || "").trim();
    const phone = String(body.phone || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const location = String(body.location || "Eldoret").trim();
    const planRaw = String(body.plan || "starter").toLowerCase();
    const plan: PlanKey = planRaw in SUBSCRIPTION_PLANS ? (planRaw as PlanKey) : "starter";

    if (!name || !managerName || !phone || !email || password.length < 6) {
      return jsonError(
        "Please provide Agency Name, Manager Name, Phone, Email, and Password (min 6 characters).",
        400
      );
    }

    const existingEmail = await db
      .select({ id: agencies.id })
      .from(agencies)
      .where(eq(agencies.email, email))
      .limit(1);

    if (existingEmail.length > 0) {
      return jsonError("An agency with this email already exists. Please log in.", 409);
    }

    const baseSlug =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "agency";
    const slug = `${baseSlug}-${crypto.randomBytes(3).toString("hex")}`;

    // Full 1-month (30-day) Free Trial
    const trialEndsAt = new Date(
      Date.now() + PLATFORM_TRIAL_DAYS * 24 * 60 * 60 * 1000
    );

    const [created] = await db
      .insert(agencies)
      .values({
        slug,
        name,
        tagline: String(body.tagline || "Where every nest becomes a home").trim(),
        location,
        managerName,
        phone,
        email,
        passwordHash: hashPassword(password),
        plan,
        status: "trial",
        trialEndsAt,
        monthlyFee: SUBSCRIPTION_PLANS[plan].monthlyFee,
        isPrimary: false,
        logoData: "/brand/logo.png",
        stampData: "/brand/stamp.png",
        paybillBusinessNo: String(body.paybillBusinessNo || "").trim() || "522522",
        paybillAccountNo: String(body.paybillAccountNo || "").trim() || name.toUpperCase().slice(0, 12),
        paybillAccountName: String(body.paybillAccountName || name).trim(),
        commissionPct: 10,
        payoutBank: "M-Pesa / Bank",
        payoutPaybill: "",
        payoutAccount: phone,
        payoutAccountName: managerName,
        smsWebhookKey: `anr_${crypto.randomBytes(16).toString("hex")}`,
        adminPin: "0000",
        landlordPin: "2026",
      })
      .returning();

    const res = NextResponse.json(
      {
        ok: true,
        agency: serializeAgencyPublic(created),
        message: "Agency workspace created with a full 30-day free trial.",
      },
      { status: 201 }
    );

    res.cookies.set(SESSION_COOKIE_NAME, signSessionToken(created.id), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });
    res.cookies.delete(LOGGED_OUT_COOKIE_NAME);
    return res;
  } catch (err) {
    console.error("POST /api/agencies error:", err);
    return jsonError(err instanceof Error ? err.message : "Registration failed.", 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    const lockErr = assertWritableAgency(agency);
    if (lockErr) return lockErr;
    if (!agency) return jsonError("Unauthorized", 401);

    const body = await req.json().catch(() => null);
    if (!body) return jsonError("Invalid JSON body.", 400);

    const updates: Partial<typeof agencies.$inferInsert> = {};
    if (typeof body.name === "string" && body.name.trim()) updates.name = body.name.trim();
    if (typeof body.tagline === "string") updates.tagline = body.tagline.trim();
    if (typeof body.location === "string" && body.location.trim()) updates.location = body.location.trim();
    if (typeof body.managerName === "string" && body.managerName.trim()) updates.managerName = body.managerName.trim();
    if (typeof body.phone === "string" && body.phone.trim()) updates.phone = body.phone.trim();
    if (typeof body.logoData === "string" && body.logoData.trim()) updates.logoData = body.logoData.trim();
    if (typeof body.stampData === "string" && body.stampData.trim()) updates.stampData = body.stampData.trim();
    if (typeof body.paybillBusinessNo === "string") updates.paybillBusinessNo = body.paybillBusinessNo.trim();
    if (typeof body.paybillAccountNo === "string") updates.paybillAccountNo = body.paybillAccountNo.trim();
    if (typeof body.paybillAccountName === "string") updates.paybillAccountName = body.paybillAccountName.trim();
    if (typeof body.commissionPct === "number" && !Number.isNaN(body.commissionPct)) {
      updates.commissionPct = Math.max(0, Math.min(50, Math.round(body.commissionPct)));
    }
    if (typeof body.payoutBank === "string") updates.payoutBank = body.payoutBank.trim();
    if (typeof body.payoutPaybill === "string") updates.payoutPaybill = body.payoutPaybill.trim();
    if (typeof body.payoutAccount === "string") updates.payoutAccount = body.payoutAccount.trim();
    if (typeof body.payoutAccountName === "string") updates.payoutAccountName = body.payoutAccountName.trim();
    if (typeof body.whatsappGatewayUrl === "string") updates.whatsappGatewayUrl = body.whatsappGatewayUrl.trim();
    if (typeof body.whatsappGatewayKey === "string") updates.whatsappGatewayKey = body.whatsappGatewayKey.trim();
    if (typeof body.adminPin === "string" && /^\d{4}$/.test(body.adminPin.trim())) updates.adminPin = body.adminPin.trim();
    if (typeof body.landlordPin === "string" && /^\d{4}$/.test(body.landlordPin.trim())) updates.landlordPin = body.landlordPin.trim();
    if (body.regenerateSmsKey === true) {
      updates.smsWebhookKey = `anr_${crypto.randomBytes(16).toString("hex")}`;
    }

    const [updated] = await db
      .update(agencies)
      .set(updates)
      .where(eq(agencies.id, agency.id))
      .returning();

    return NextResponse.json({
      ok: true,
      agency: serializeAgencyPublic(updated),
    });
  } catch (err) {
    console.error("PATCH /api/agencies error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to update settings.", 500);
  }
}
