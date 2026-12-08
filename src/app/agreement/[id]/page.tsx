import type { Metadata } from "next";
import { and, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import PrintButton from "@/components/print-button";
import { AgencyStamp, DocHeader, PlatformFooter } from "@/components/doc-parts";
import { db } from "@/db";
import { plots, tenants, units } from "@/db/schema";
import { getSession } from "@/lib/auth";
import { agencyLabel } from "@/lib/brand";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSession();
  return { title: `Tenancy Agreement · ${agencyLabel(s?.agency?.name)}` };
}

const kes = (n: number) => "KES " + n.toLocaleString("en-KE");

export default async function AgreementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await getSession();
  if (!s) redirect("/login");
  if (!s.agency) notFound();
  const agencyId = s.agency.id;
  const tid = Number(id);
  if (!tid) notFound();

  const [t] = await db
    .select()
    .from(tenants)
    .where(and(eq(tenants.id, tid), eq(tenants.agencyId, agencyId)))
    .limit(1);
  if (!t) notFound();
  const [unit] = await db.select().from(units).where(and(eq(units.id, t.unitId), eq(units.agencyId, agencyId))).limit(1);
  const [plot] = await db.select().from(plots).where(and(eq(plots.id, t.plotId), eq(plots.agencyId, agencyId))).limit(1);

  const agency = { name: agencyLabel(s.agency.name), phone: s.agency.billingPhone, email: s.agency.billingEmail };
  const number = `TA-${String(t.id).padStart(5, "0")}`;
  const premises = `${plot?.name ?? "—"}, Unit ${unit?.unitNumber ?? "—"}`;

  const clauses = [
    `The Tenant shall pay rent of ${kes(t.rent)} per calendar month, in advance, on or before the 5th day of each month.`,
    "The premises shall be used for residential purposes only and shall not be sublet without the Landlord's written consent.",
    "The Tenant shall keep the premises in good condition, fair wear and tear excepted, and shall be liable for damage caused by the Tenant or visitors.",
    "Utilities (water, electricity, garbage) are payable by the Tenant unless otherwise agreed in writing.",
    "Either party may terminate this tenancy by giving at least one (1) calendar month's written notice.",
    "On vacating, the Tenant shall return the premises and all keys in good order and clear all outstanding rent and bills.",
  ];

  return (
    <div className="bg-slate-200 print:bg-white">
      <PrintButton title={`${number} ${t.name}`} />
      <div className="a4-sheet text-slate-800">
        <DocHeader agency={agency} title="Tenancy Agreement" number={number} />
        <section className="mt-6 text-sm leading-relaxed">
          <p>
            This agreement is made on <b>{t.moveInDate}</b> between <b>{agency.name}</b> (the &ldquo;Landlord / Agent&rdquo;) and{" "}
            <b>{t.name}</b>
            {t.idNumber ? ` (ID No. ${t.idNumber})` : ""}, phone <b>{t.phone}</b> (the &ldquo;Tenant&rdquo;).
          </p>
          <table className="mt-4 w-full text-sm">
            <tbody>
              {[
                ["Premises", premises],
                ["Monthly rent", kes(t.rent)],
                ["Commencement date", t.moveInDate],
              ].map(([k, v]) => (
                <tr key={k} className="border-b border-slate-200">
                  <td className="w-44 py-2 text-slate-500">{k}</td>
                  <td className="py-2 font-medium">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2 className="mb-2 mt-6 text-sm font-semibold uppercase tracking-wide">Terms &amp; conditions</h2>
          <ol className="list-decimal space-y-2 pl-5">
            {clauses.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ol>
        </section>
        <section className="mt-10 grid grid-cols-2 gap-10 text-sm">
          <div>
            <div className="h-10 border-b border-slate-500" />
            <div className="mt-1 font-medium">{t.name}</div>
            <div className="text-xs text-slate-500">Tenant · Date: ____________</div>
          </div>
          <div>
            <div className="h-10 border-b border-slate-500" />
            <div className="mt-1 font-medium">{agency.name}</div>
            <div className="text-xs text-slate-500">Landlord / Agent · Date: ____________</div>
          </div>
        </section>
        <section className="mt-10">
          <AgencyStamp agency={agency} label="OFFICIAL STAMP" date={t.moveInDate} />
        </section>
        <PlatformFooter />
      </div>
    </div>
  );
}
