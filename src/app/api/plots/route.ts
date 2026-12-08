import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { plots } from "@/db/schema";
import { fail, isUniqueViolation, requireAgency } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await requireAgency();
  if ("error" in g) return g.error;
  const rows = await db.select().from(plots).where(eq(plots.agencyId, g.ctx.agency.id)).orderBy(plots.name);
  return NextResponse.json({ plots: rows });
}

export async function POST(req: Request) {
  const g = await requireAgency(true);
  if ("error" in g) return g.error;
  const body = await req.json().catch(() => ({}));
  const name = String(body.name ?? "").trim();
  const location = String(body.location ?? "").trim();
  if (!name) return fail("Plot name is required");
  try {
    const [row] = await db.insert(plots).values({ agencyId: g.ctx.agency.id, name, location }).returning();
    return NextResponse.json({ plot: row }, { status: 201 });
  } catch (e) {
    if (isUniqueViolation(e)) return fail("A plot with this name already exists", 409);
    throw e;
  }
}
