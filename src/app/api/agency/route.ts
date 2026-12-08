import { and, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { plots, rentPayments, units } from "@/db/schema";
import { requireAgency } from "@/lib/auth";
import { tenantsWithBalance } from "@/lib/balances";
import { accessState, monthlyFee, PAYBILL_NUMBER, TILL_NAME, TILL_NUMBER } from "@/lib/billing";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await requireAgency();
  if ("error" in g) return g.error;
  const { agency, user } = g.ctx;

  const [unitRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(units)
    .where(eq(units.agencyId, agency.id));
  const [plotRow] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(plots)
    .where(eq(plots.agencyId, agency.id));
  const tenants = await tenantsWithBalance(agency.id);
  const active = tenants.filter((t) => t.status === "active");

  const monthStart = new Date();
  const ms = `${monthStart.getUTCFullYear()}-${String(monthStart.getUTCMonth() + 1).padStart(2, "0")}-01`;
  const [collected] = await db
    .select({ total: sql<number>`coalesce(sum(${rentPayments.amount}),0)::float8` })
    .from(rentPayments)
    .where(and(eq(rentPayments.agencyId, agency.id), sql`${rentPayments.paidOn} >= ${ms}`));

  const totalUnits = unitRow?.n ?? 0;
  const st = accessState(agency);

  return NextResponse.json({
    agency: { id: agency.id, name: agency.name, code: agency.code },
    user: { name: user.name, email: user.email },
    subscription: {
      state: st.state,
      canWrite: st.canWrite,
      endsAt: st.endsAt,
      daysLeft: st.endsAt ? Math.max(0, Math.ceil((st.endsAt.getTime() - Date.now()) / 86400000)) : 0,
      monthlyFee: monthlyFee(totalUnits),
      till: { number: TILL_NUMBER, name: TILL_NAME },
      paybill: PAYBILL_NUMBER,
      billingPhone: agency.billingPhone,
    },
    kpis: {
      plots: plotRow?.n ?? 0,
      totalUnits,
      occupiedUnits: active.length,
      vacantUnits: Math.max(0, totalUnits - active.length),
      activeTenants: active.length,
      expectedMonthly: active.reduce((s, t) => s + t.rent, 0),
      collectedThisMonth: collected?.total ?? 0,
      arrears: active.reduce((s, t) => s + Math.max(0, t.balance), 0),
      tenantsInArrears: active.filter((t) => t.balance > 0).length,
    },
  });
}
