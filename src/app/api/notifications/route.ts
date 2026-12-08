import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { resolveAuthenticatedAgency } from "@/lib/tenant";
import { jsonError } from "@/lib/api-utils";
import { and, desc, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    if (!agency) return jsonError("Unauthorized", 401);

    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.agencyId, agency.id))
      .orderBy(desc(notifications.createdAt))
      .limit(40);

    return NextResponse.json({ ok: true, notifications: rows });
  } catch (err) {
    console.error("GET /api/notifications error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to load notifications.", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    if (!agency) return jsonError("Unauthorized", 401);

    const body = await req.json().catch(() => null);
    if (!body?.title || !body?.message) {
      return jsonError("Title and message are required.", 400);
    }

    const [created] = await db
      .insert(notifications)
      .values({
        agencyId: agency.id,
        type: String(body.type || "system"),
        title: String(body.title).trim(),
        message: String(body.message).trim(),
      })
      .returning();

    return NextResponse.json({ ok: true, notification: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/notifications error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to save notification.", 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { agency } = await resolveAuthenticatedAgency();
    if (!agency) return jsonError("Unauthorized", 401);

    const body = await req.json().catch(() => null);
    if (body?.markAllRead) {
      await db
        .update(notifications)
        .set({ read: true })
        .where(eq(notifications.agencyId, agency.id));
      return NextResponse.json({ ok: true });
    }

    if (body?.id) {
      await db
        .update(notifications)
        .set({ read: true })
        .where(and(eq(notifications.id, String(body.id)), eq(notifications.agencyId, agency.id)));
      return NextResponse.json({ ok: true });
    }

    return jsonError("Invalid notification update.", 400);
  } catch (err) {
    console.error("PATCH /api/notifications error:", err);
    return jsonError(err instanceof Error ? err.message : "Failed to update notifications.", 500);
  }
}
