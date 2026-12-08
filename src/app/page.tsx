import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { agencyLabel } from "@/lib/brand";
import Dashboard from "./dashboard";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSession();
  return { title: agencyLabel(s?.agency?.name) };
}

export default async function HomePage() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (!s.agency) redirect(s.user.role === "platform" ? "/platform" : "/login");
  return <Dashboard agencyName={agencyLabel(s.agency.name)} isPlatform={s.user.role === "platform"} />;
}
