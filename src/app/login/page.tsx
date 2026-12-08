import type { Metadata } from "next";
import { demoLoginEnabled, PLATFORM_BRAND, POWERED_BY } from "@/lib/brand";
import LoginForm from "./login-form";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: `Sign in · ${PLATFORM_BRAND}` };

export default function LoginPage() {
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
          <div className="mb-5">
            <h1 className="text-xl font-semibold">{PLATFORM_BRAND}</h1>
            <p className="mt-1 text-sm text-slate-500">Property &amp; rent management for agencies.</p>
          </div>
          <LoginForm showDemo={demoLoginEnabled()} />
        </div>
        <p className="mt-4 text-center text-[11px] text-slate-400">{POWERED_BY}</p>
      </div>
    </main>
  );
}
