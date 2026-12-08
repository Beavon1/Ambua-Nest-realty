import type { Metadata } from "next";
import { and, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import PrintButton from "@/components/print-button";
import { AgencyStamp, DocHeader, PlatformFooter } from "@/components/doc-parts";
import { db } from "@/db";
import { plots, rentPayments, tenants, units } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { tenantsWithBalance } from "@/lib/balances";
import { agencyLabel } from "@/lib/brand";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSession();
  return { title: `Receipt · ${agencyLabel(s?.agency?.name)}` };
}

const kes = (n: number) => "KES " + n.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  if (!s) redirect("/login");
  if (!s.agency) notFound();
  const agencyId = s.agency.id;
  const payId = Number(id);
  if (!payId) notFound();

  // Always scoped to the logged-in agency.
  const [pay] = await db
    .select()
    .from(rentPayments)
    .where(and(eq(rentPayments.id, payId), eq(rentPayments.agencyId, agencyId)))
    .limit(1);
  if (!pay) notFound();
  const [tenant] = await db
    .select()
    .from(tenants)
    .where(and(eq(tenants.id, pay.tenantId), eq(tenants.agencyId, agencyId)))
    .limit(1);
  if (!tenant) notFound();
  const [unit] = await db.select().from(units).where(and(eq(units.id, tenant.unitId), eq(units.agencyId, agencyId))).limit(1);
  const [plot] = await db.select().from(plots).where(and(eq(plots.id, tenant.plotId), eq(plots.agencyId, agencyId))).limit(1);
  const bal = (await tenantsWithBalance(agencyId)).find((t) => t.id === tenant.id)?.balance ?? 0;

  const agency = { name: agencyLabel(s.agency.name), phone: s.agency.billingPhone, email: s.agency.billingEmail };
  const number = `RCT-${String(pay.id).padStart(5, "0")}`;

  const rows: [string, string][] = [
    ["Received from", tenant.name],
    ["Tenant phone", tenant.phone],
    ["Property / Unit", `${plot?.name ?? "—"} · ${unit?.unitNumber ?? "—"}`],
    ["Payment date", pay.paidOn],
    ["Payment method", pay.method.toUpperCase()],
    ["Reference", pay.reference ?? "—"],
    ["Monthly rent", kes(tenant.rent)],
  ];

  return (
    <div className="bg-slate-200 print:bg-white">
      <PrintButton title={`${number} ${tenant.name}`} />
      <div className="a4-sheet text-slate-800">
        <DocHeader agency={agency} title="Rent Receipt" number={number} />
        <section className="mt-8">
          <div className="rounded-lg border border-slate-300 bg-slate-50 p-5 text-center">
            <div className="text-xs uppercase tracking-widest text-slate-500">Amount received</div>
            <div className="mt-1 text-3xl font-bold text-slate-900">{kes(pay.amount)}</div>
          </div>
          <table className="mt-6 w-full text-sm">
            <tbody>
              {rows.map(([k, v]) => (
                <tr key={k} className="border-b border-slate-200">
                  <td className="w-48 py-2.5 text-slate-500">{k}</td>
                  <td className="py-2.5 font-medium">{v}</td>
                </tr>
              ))}
              <tr>
                <td className="py-2.5 text-slate-500">Balance after payment</td>
                <td className={`py-2.5 text-base font-bold ${bal > 0 ? "text-red-600" : "text-emerald-700"}`}>
                  {bal > 0 ? kes(bal) + " due" : bal < 0 ? kes(-bal) + " credit" : "Fully paid"}
                </td>
              </tr>
            </tbody>
          </table>
          {pay.note && <p className="mt-4 text-sm text-slate-600">Note: {pay.note}</p>}
        </section>
        <section className="mt-16">
          <AgencyStamp agency={agency} label="RECEIVED" date={pay.paidOn} />
          <p className="mt-6 border-t border-slate-300 pt-2 text-[11px] text-slate-500">
            Authorised signature: ______________________________ &nbsp; Thank you for your payment.
          </p>
        </section>
        <PlatformFooter />
      </div>
    </div>
  );
}
