import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { NEUTRAL_NAME } from "@/lib/brand";
import "./globals.css";

// Neutral default: pages set their own title from the logged-in agency.
export const metadata: Metadata = {
  title: NEUTRAL_NAME,
  description: "Property and rent management workspace.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
