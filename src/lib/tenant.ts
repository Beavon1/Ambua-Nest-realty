import { db } from "@/db";
import { agencies, settings } from "@/db/schema";
import { asc, eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import { createHash, randomBytes } from "crypto";

/* ------------------------------------------------------------------ plans */
/** Free trial length for every new agency: 1 full month. */
export const TRIAL_DAYS = 30;
export const TRIAL_MS = TRIAL_DAYS * 86400000;
export const trialEndFrom = (from: number | Date = Date.now()) => new Date(new Date(from).getTime() + TRIAL_MS);

export type PlanKey = "starter" | "growth" | "pro";
export const PLANS: Record<PlanKey, { label: string; unitLimit: number; monthlyFeeKes: number }> = {
  starter: { label: "Starter", unitLimit: 30, monthlyFeeKes: 1500 },
  growth: { label: "Growth", unitLimit: 100, monthlyFeeKes: 3500 },
  pro: { label: "Pro — Unlimited", unitLimit: 0, monthlyFeeKes: 6500 }, // 0 = unlimited
};
export const PLAN_KEYS = Object.keys(PLANS) as PlanKey[];
export const planOf = (p?: string | null): PlanKey => (p === "growth" ? "growth" : p === "pro" ? "pro" : "starter");
export const unitLimitOf = (p?: string | null) => PLANS[planOf(p)].unitLimit;

export type SubStatus = "trial" | "active" | "grace" | "expired" | "suspended";

export type AgencyRow = {
  id: string; slug: string; name: string; ownerName: string | null; email: string | null; phone: string | null;
  plan: string; status: string; trialEndsAt: Date | null; currentPeriodEnd: Date | null;
  graceDays: number; monthlyFeeKes: number; isPrimary: boolean; notes: string | null;
  tillNumber?: string | null; tillName?: string | null; platformWebhookKey?: string | null;
};

/** Effective subscription state, computed from dates (never trusts a stale status field). */
export function subscriptionOf(a: { status?: string | null; plan?: string | null; trialEndsAt?: any; currentPeriodEnd?: any; graceDays?: number | null; isPrimary?: boolean | null }) {
  const now = Date.now();
  if (a.status === "suspended") return { status: "suspended" as SubStatus, writable: false, daysLeft: 0, periodEnd: a.currentPeriodEnd || null };
  if (a.isPrimary) return { status: "active" as SubStatus, writable: true, daysLeft: 3650, periodEnd: null };
  const trialEnd = a.trialEndsAt ? new Date(a.trialEndsAt).getTime() : 0;
  const periodEnd = a.currentPeriodEnd ? new Date(a.currentPeriodEnd).getTime() : 0;
  const graceMs = Math.max(0, Number(a.graceDays ?? 7)) * 86400000;
  if (a.status === "trial" && trialEnd && trialEnd > now) {
    return { status: "trial" as SubStatus, writable: true, daysLeft: Math.ceil((trialEnd - now) / 86400000), periodEnd: a.trialEndsAt };
  }
  const paidUntil = Math.max(periodEnd, a.status === "trial" ? 0 : periodEnd);
  if (paidUntil && paidUntil > now) {
    return { status: "active" as SubStatus, writable: true, daysLeft: Math.ceil((paidUntil - now) / 86400000), periodEnd: a.currentPeriodEnd };
  }
  if (paidUntil && paidUntil + graceMs > now) {
    return { status: "grace" as SubStatus, writable: true, daysLeft: Math.ceil((paidUntil + graceMs - now) / 86400000), periodEnd: a.currentPeriodEnd };
  }
  return { status: "expired" as SubStatus, writable: false, daysLeft: 0, periodEnd: a.currentPeriodEnd || a.trialEndsAt };
}

/* ------------------------------------------------------------------ passwords */
export function hashPassword(pw: string) {
  return createHash("sha256").update(`anr::${pw}`).digest("hex");
}
export function newAgencySecret() {
  return randomBytes(6).toString("hex").toUpperCase();
}

/* ------------------------------------------------------------------ agency resolution */
export const AGENCY_COOKIE = "anr_agency";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readCookie(req: NextRequest, name: string): string {
  const raw = req.headers.get("cookie") || "";
  const hit = raw.split(/;\s*/).find(c => c.startsWith(`${name}=`));
  if (!hit) return "";
  try { return decodeURIComponent(hit.slice(name.length + 1)); } catch { return ""; }
}

let primaryCache: { id: string; at: number } | null = null;

/** The original Ambua Nest Realty workspace — used as the safe default. */
export async function primaryAgencyId(): Promise<string> {
  if (primaryCache && Date.now() - primaryCache.at < 60000) return primaryCache.id;
  const rows = await db.select().from(agencies).orderBy(asc(agencies.createdAt));
  const primary = rows.find((r: any) => r.isPrimary) || rows[0];
  if (primary) { primaryCache = { id: primary.id, at: Date.now() }; return primary.id; }
  const [created] = await db.insert(agencies).values({ slug: "ambua-nest", name: "Ambua Nest Realty Property Management", isPrimary: true, plan: "pro", status: "active" }).returning();
  primaryCache = { id: created.id, at: Date.now() };
  return created.id;
}

export async function agencyById(id: string) {
  if (!UUID.test(id)) return null;
  const rows = await db.select().from(agencies).where(eq(agencies.id, id));
  return (rows[0] as AgencyRow) || null;
}
export async function agencyBySlug(slug: string) {
  const rows = await db.select().from(agencies).where(eq(agencies.slug, String(slug || "").toLowerCase().trim()));
  return (rows[0] as AgencyRow) || null;
}

/**
 * Resolve the active agency for a request.
 * Priority: x-agency header (server-to-server) → anr_agency cookie (slug or uuid) → primary.
 * The primary agency is ALWAYS accessible without a password (original behaviour).
 */
export async function resolveAgency(req: NextRequest): Promise<AgencyRow> {
  const header = (req.headers.get("x-agency") || "").trim();
  const cookie = readCookie(req, AGENCY_COOKIE);
  const candidate = header || cookie;
  if (candidate) {
    const found = UUID.test(candidate) ? await agencyById(candidate) : await agencyBySlug(candidate);
    if (found) return found;
  }
  const pid = await primaryAgencyId();
  return (await agencyById(pid)) as AgencyRow;
}

/** Convenience: the agency id only. */
export async function agencyIdOf(req: NextRequest): Promise<string> {
  return (await resolveAgency(req)).id;
}

/** Read the (single) settings row for an agency, creating a default one if missing. */
export async function settingsFor(agencyId: string) {
  const rows = await db.select().from(settings).where(eq(settings.agencyId, agencyId));
  if (rows.length) return rows[0];
  const agency = await agencyById(agencyId);
  const maxId = await db.execute(sql`select coalesce(max(id), 0) + 1 as next from ${settings}`);
  const nextId = Number((maxId as any).rows?.[0]?.next ?? (maxId as any)[0]?.next ?? 1);
  const [row] = await db.insert(settings).values({
    id: nextId,
    agencyId,
    agencyName: agency?.name || "Property Management",
    managerName: agency?.ownerName || "",
    phone: agency?.phone || "",
  } as any).returning();
  return row;
}

/** Count active units (tenants) for an agency — used for plan limits. */
export async function agencyUnitCount(agencyId: string): Promise<number> {
  const res = await db.execute(sql`select count(*)::int as n from tenants where agency_id = ${agencyId} and status <> 'Vacated' and status <> 'Vacant'`);
  const rows: any = (res as any).rows ?? (res as any);
  return Number(rows?.[0]?.n || 0);
}

/** Plan gate: returns a reason string when the write must be blocked, else null. */
export async function writeBlockReason(agency: AgencyRow): Promise<string | null> {
  const sub = subscriptionOf(agency);
  if (!sub.writable) {
    return `Subscription ${sub.status === "suspended" ? "suspended" : "expired"} for ${agency.name}. Renew from the Platform Owner screen to unlock changes.`;
  }
  return null;
}
