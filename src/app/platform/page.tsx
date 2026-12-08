import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import PlatformClient from "./platform-client";

export const dynamic = "force-dynamic";

export default async function PlatformPage() {
  const s = await getSession();
  if (!s) redirect("/login");
  if (s.user.role !== "platform") redirect("/");
  return <PlatformClient />;
}
