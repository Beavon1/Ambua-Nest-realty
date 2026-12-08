import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ambua Nest Realty — Property Management SaaS",
  description:
    "Multi-tenant white-label property management SaaS for residential plots, M-Pesa rent tracking, digital tenancy agreements, caretaker house photos, and landlord portals.",
  icons: {
    icon: "/brand/logo.png",
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
