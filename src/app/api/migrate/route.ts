import { NextResponse } from "next/server";
import { checkSchema, ensureSchema, SCHEMA_SQL } from "@/db/migrate";

export const dynamic = "force-dynamic";

/** GET /api/migrate → report which tables/columns are missing (no changes made). */
export async function GET() {
  try {
    const report = await checkSchema();
    return NextResponse.json({ ...report, statements: SCHEMA_SQL.length });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || "Could not inspect schema" }, { status: 503 });
  }
}

/** POST /api/migrate → run the idempotent migration now and report the result. */
export async function POST() {
  try {
    const before = await checkSchema().catch(() => null);
    const result = await ensureSchema(true);
    const after = await checkSchema().catch(() => null);
    return NextResponse.json({ ok: result.ok && (after?.ok ?? false), applied: result.applied, error: result.error || null, before, after }, { status: result.ok ? 200 : 500 });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || "Migration failed" }, { status: 500 });
  }
}
