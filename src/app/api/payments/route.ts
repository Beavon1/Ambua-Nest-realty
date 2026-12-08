import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { rentPayments, tenants } from "@/db/schema";
import { fail, isUniqueViolation, requireAgency } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await requireAgency();
  if ("error" in g) return g.error;
  const agencyId = g.ctx.agency.id;
  const rows = await db
    .select()
    .from(rentPayments)
    .where(eq(rentPayments.agencyId, agencyId))
    .orderBy(desc(rentPayments.paidOn), desc(rentPayments.id))
    .limit(200);
  const ts = await db.select({ id: tenants.id, name: tenants.name }).from(tenants).where(eq(tenants.agencyId, agencyId));
  const names = new Map(ts.map((t) => [t.id, t.name]));
  return NextResponse.json({ payments: rows.map((p) => ({ ...p, tenantName: names.get(p.tenantId) ?? "—" })) });
}

export async function POST(req: Request) {
  const g = await requireAgency(true);
  if ("error" in g) return g.error;
  const agencyId = g.ctx.agency.id;
  const body = await req.json().catch(() => ({}));
  const tenantId = Number(body.tenantId);
  const amount = Number(body.amount);
  const method = String(body.method ?? "mpesa");
  const reference = String(body.reference ?? "").trim().toUpperCase() || null;
  const paidOn = String(body.paidOn ?? "").trim() || new Date().toISOString().slice(0, 10);
  const note = String(body.note ?? "").trim();
  if (!tenantId) return fail("Select a tenant");
  if (!Number.isFinite(amount) || amount <= 0) return fail("Enter a valid amount");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) return fail("Invalid date");

  const [t] = await db
    .select({ id: tenants.id })
    .from(tenants)
    .where(and(eq(tenants.id, tenantId), eq(tenants.agencyId, agencyId)))
    .limit(1);
  if (!t) return fail("Tenant not found", 404);

  try {
    const [row] = await db
      .insert(rentPayments)
      .values({ agencyId, tenantId, amount, method, reference, paidOn, note })
      .returning();
    return NextResponse.json({ payment: row }, { status: 201 });
  } catch (e) {
    if (isUniqueViolation(e)) return fail("A payment with this reference is already recorded", 409);
    throw e;
  }
}
