import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { rentPayments, tenants } from "@/db/schema";

export function monthsDue(moveIn: string, now = new Date()) {
  const d = new Date(moveIn + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return 1;
  const diff = (now.getUTCFullYear() - d.getUTCFullYear()) * 12 + (now.getUTCMonth() - d.getUTCMonth()) + 1;
  return Math.max(1, diff);
}

/** Paid totals per tenant for one agency. Plain aggregate, no joins. */
export async function paidByTenant(agencyId: number) {
  const rows = await db
    .select({ tenantId: rentPayments.tenantId, total: sql<number>`coalesce(sum(${rentPayments.amount}),0)::float8` })
    .from(rentPayments)
    .where(eq(rentPayments.agencyId, agencyId))
    .groupBy(rentPayments.tenantId);
  return new Map(rows.map((r) => [r.tenantId, r.total]));
}

export async function tenantsWithBalance(agencyId: number) {
  const list = await db.select().from(tenants).where(eq(tenants.agencyId, agencyId)).orderBy(tenants.id);
  const paid = await paidByTenant(agencyId);
  return list.map((t) => {
    const totalPaid = paid.get(t.id) ?? 0;
    const balance = t.status === "active" ? t.rent * monthsDue(t.moveInDate) - totalPaid : 0;
    return { ...t, totalPaid, balance };
  });
}
