import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  agencies,
  plots,
  vacantUnits,
  tenants,
  payments,
  agreements,
  agreementPhotos,
  notifications,
} from "@/db/schema";
import { ensureBootstrapped } from "@/db/bootstrap";
import { resolveAuthenticatedAgency, serializeAgencyPublic } from "@/lib/tenant";
import { jsonError } from "@/lib/api-utils";
import { desc, eq, asc } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    await ensureBootstrapped();
    const { searchParams } = new URL(req.url);
    const agreementRef = searchParams.get("agreement")?.trim();

    // Standalone Agreement Sign-Only public lookup (no full workspace leak!)
    if (agreementRef) {
      const agRows = await db
        .select()
        .from(agreements)
        .where(eq(agreements.refCode, agreementRef))
        .limit(1);

      if (!agRows[0]) {
        return jsonError(`Agreement ${agreementRef} was not found.`, 404);
      }

      const ag = agRows[0];
      const [agAgency] = await db
        .select()
        .from(agencies)
        .where(eq(agencies.id, ag.agencyId))
        .limit(1);

      const agPhotos = await db
        .select()
        .from(agreementPhotos)
        .where(eq(agreementPhotos.agreementId, ag.id))
        .orderBy(asc(agreementPhotos.uploadedAt));

      return NextResponse.json({
        ok: true,
        mode: "agreement-sign",
        agreement: ag,
        photos: agPhotos,
        agencyBranding: agAgency
          ? {
              id: agAgency.id,
              name: agAgency.name,
              tagline: agAgency.tagline,
              location: agAgency.location,
              managerName: agAgency.managerName,
              phone: agAgency.phone,
              logoData: agAgency.logoData,
              stampData: agAgency.stampData,
            }
          : null,
      });
    }

    const { agency, loggedOut } = await resolveAuthenticatedAgency();
    if (!agency) {
      return NextResponse.json(
        { ok: false, unauthenticated: true, loggedOut, error: "Please log in to continue." },
        { status: 401 }
      );
    }

    // Strict per-agency queries — zero cross-table JOIN multiplication on tenants!
    const [
      agencyPlots,
      agencyVacant,
      agencyTenants,
      agencyPayments,
      agencyAgreements,
      agencyPhotos,
      agencyNotifications,
    ] = await Promise.all([
      db
        .select()
        .from(plots)
        .where(eq(plots.agencyId, agency.id))
        .orderBy(asc(plots.createdAt)),
      db
        .select()
        .from(vacantUnits)
        .where(eq(vacantUnits.agencyId, agency.id))
        .orderBy(asc(vacantUnits.unitNumber)),
      db
        .select()
        .from(tenants)
        .where(eq(tenants.agencyId, agency.id))
        .orderBy(asc(tenants.plotName), asc(tenants.unitNumber)),
      db
        .select()
        .from(payments)
        .where(eq(payments.agencyId, agency.id))
        .orderBy(desc(payments.createdAt)),
      db
        .select()
        .from(agreements)
        .where(eq(agreements.agencyId, agency.id))
        .orderBy(desc(agreements.createdAt)),
      db
        .select()
        .from(agreementPhotos)
        .where(eq(agreementPhotos.agencyId, agency.id))
        .orderBy(asc(agreementPhotos.uploadedAt)),
      db
        .select()
        .from(notifications)
        .where(eq(notifications.agencyId, agency.id))
        .orderBy(desc(notifications.createdAt))
        .limit(30),
    ]);

    return NextResponse.json({
      ok: true,
      agency: serializeAgencyPublic(agency),
      plots: agencyPlots,
      vacantUnits: agencyVacant,
      tenants: agencyTenants,
      payments: agencyPayments,
      agreements: agencyAgreements,
      agreementPhotos: agencyPhotos,
      notifications: agencyNotifications,
    });
  } catch (err) {
    console.error("GET /api/workspace error:", err);
    return jsonError(
      err instanceof Error ? err.message : "Failed to load workspace.",
      500
    );
  }
}
