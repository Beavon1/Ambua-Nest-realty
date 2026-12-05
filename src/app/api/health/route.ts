import { db } from "@/db";
import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { checkSchema } from "@/db/migrate";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db.execute(sql`select 1`);
    let schema: any = { ok: null };
    try { schema = await checkSchema(); } catch (e: any) { schema = { ok: false, error: e?.message }; }
    return NextResponse.json({ ok: true, db: "connected", schema: schema.ok ? "ok" : "out-of-date", missing: schema.ok ? undefined : { tables: schema.missingTables, columns: schema.missingColumns }, time: new Date().toISOString() });
  } catch (err: any) {
    return NextResponse.json({ ok: false, db: "unreachable", error: err?.message || "DB error" }, { status: 503 });
  }
}
