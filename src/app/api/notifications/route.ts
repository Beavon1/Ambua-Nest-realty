import { db } from "@/db";
import { notifications } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

export async function GET() {
  const rows = await db.select().from(notifications).orderBy(sql`${notifications.createdAt} DESC`).limit(200);
  return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  if (!body.title) return NextResponse.json({ error: "title required" }, { status: 400 });
  const [row] = await db.insert(notifications).values({
    type: body.type || "info",
    title: body.title,
    message: body.message || "",
    paymentId: body.paymentId || null,
    tenantId: body.tenantId || null,
    tenantName: body.tenantName || "",
    plotName: body.plotName || "",
    houseNo: body.houseNo || "",
    phone: body.phone || "",
  }).returning();
  return NextResponse.json(row, { status: 201 });
}

export async function PUT(req: NextRequest) {
  const body = await req.json();
  if (body.all) {
    await db.update(notifications).set({ read: true });
    return NextResponse.json({ ok: true });
  }
  if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const [row] = await db.update(notifications).set({ read: body.read !== false }).where(eq(notifications.id, body.id)).returning();
  return NextResponse.json(row);
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (id) { await db.delete(notifications).where(eq(notifications.id, id)); return NextResponse.json({ ok: true }); }
  await db.delete(notifications);
  return NextResponse.json({ ok: true });
}
