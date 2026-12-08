import React, { Suspense } from "react";
import { DashboardClient } from "@/components/DashboardClient";

export const dynamic = "force-dynamic";

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
          Loading Ambua Nest Realty Workspace...
        </div>
      }
    >
      <DashboardClient />
    </Suspense>
  );
}
