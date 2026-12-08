import { eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { agencies, units } from "@/db/schema";
import { fail, requirePlatform } from "@/lib/auth";
import { accessState, monthlyFee } from "@/lib/billing";

export const dynamic = "force-dynamic";

// Subscription metadata + unit counts ONLY. No tenants, rent, plots or payments of agencies.
export async function GET() {
  const g = await requirePlatform();
  if ("error" in g) return g.error;
  const list = await db.select().from(agencies).orderBy(agencies.id);
  const counts = await db
    .select({ agencyId: units.agencyId, n: sql<number>`count(*)::int` })
    .from(units)
    .groupBy(units.agencyId);
  const byAgency = new Map(counts.map((c) => [c.agencyId, c.n]));
  return NextResponse.json({
    agencies: list.map((a) => {
      const unitCount = byAgency.get(a.id) ?? 0;
      const st = accessState(a);
      return {
        id: a.id,
        name: a.name,
        code: a.code,
        billingEmail: a.billingEmail,
        billingPhone: a.billingPhone,
        state: st.state,
        trialEndsAt: a.trialEndsAt,
        paidUntil: a.paidUntil,
        unitCount,
        monthlyFee: monthlyFee(unitCount),
        createdAt: a.createdAt,
      };
    }),
  });
}

export async function PATCH(req: Request) {
  const g = await requirePlatform();
  if ("error" in g) return g.error;
  const body = await req.json().catch(() => ({}));
  const id = Number(body.id);
  const action = String(body.action ?? "");
  if (!id) return fail("Agency id required");
  const [a] = await db.select().from(agencies).where(eq(agencies.id, id)).limit(1);
  if (!a) return fail("Agency not found", 404);

  if (action === "suspend") await db.update(agencies).set({ suspended: 1 }).where(eq(agencies.id, id));
  else if (action === "activate") await db.update(agencies).set({ suspended: 0 }).where(eq(agencies.id, id));
  else if (action === "extend") {
    const days = Math.min(365, Math.max(1, Number(body.days) || 30));
    const base = Math.max(Date.now(), a.paidUntil?.getTime() ?? 0, a.trialEndsAt.getTime());
    await db
      .update(agencies)
      .set({ paidUntil: new Date(base + days * 86400000) })
      .where(eq(agencies.id, id));
  } else return fail("Unknown action");
  return NextResponse.json({ ok: true });
}
