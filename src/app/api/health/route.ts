import { db } from "@/db";
import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.execute(sql`select 1`);
    return NextResponse.json({ ok: true, db: "connected", time: new Date().toISOString() });
  } catch (err: any) {
    return NextResponse.json({ ok: false, db: "unreachable", error: err?.message || "DB error" }, { status: 503 });
  }
}
