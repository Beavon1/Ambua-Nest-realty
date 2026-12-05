import { db } from "@/db";
import { payments } from "@/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const body = await req.json();
  if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });
  const action = body.action || "approve";
  if (action === "approve") {
    const [row] = await db.update(payments).set({ status: "Approved", approvedAt: new Date() }).where(eq(payments.id, body.id)).returning();
    return NextResponse.json(row);
  }
  if (action === "pending") {
    const [row] = await db.update(payments).set({ status: "Pending", approvedAt: null }).where(eq(payments.id, body.id)).returning();
    return NextResponse.json(row);
  }
  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
