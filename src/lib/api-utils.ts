import { NextRequest, NextResponse } from "next/server";
import { ensureSchema } from "@/db/migrate";
import { resolveAgency, subscriptionOf, type AgencyRow } from "@/lib/tenant";

/**
 * Server-side helpers that guarantee every API response is valid JSON.
 * Never return an empty body — the frontend parses with res.text() + JSON.parse
 * and will surface `error` messages from here.
 */

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(data as any, { status });
}

export function jsonError(message: string, status = 500, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: false, error: message, ...extra }, { status });
}

/** Safely read a JSON body. Returns {} for empty bodies instead of throwing. */
export async function readJsonBody<T = any>(req: NextRequest): Promise<T> {
  try {
    const text = await req.text();
    if (!text || !text.trim()) return {} as T;
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError("Request body is not valid JSON", 400);
  }
}

/**
 * Role sent by the client as `x-role`: admin | caretaker | landlord | tenant.
 * An ABSENT header is reported as "anonymous" so write routes can refuse it;
 * read routes that never call roleOf are unaffected.
 */
export type ClientRole = "admin" | "caretaker" | "landlord" | "tenant";
export function roleOf(req: NextRequest): ClientRole {
  const raw = (req.headers.get("x-role") || "").toLowerCase().trim();
  if (raw === "admin" || raw === "caretaker" || raw === "landlord" || raw === "tenant") return raw;
  return "tenant"; // unset/unknown → least privilege (no writes, no approvals)
}
/** Throw 403 if the caller's role is in `blocked`. */
export function denyRoles(req: NextRequest, blocked: ClientRole[], what: string) {
  const r = roleOf(req);
  if (blocked.includes(r)) {
    const who = r === "landlord" ? "Landlord view is read-only" : r === "caretaker" ? "Caretakers are not allowed" : "This request is not authorised";
    throw new ApiError(`${who} — ${what} requires Admin/Manager.`, 403);
  }
  return r;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Postgres error codes that mean "the database schema is behind the code". */
const SCHEMA_CODES = new Set(["42703" /* undefined_column */, "42P01" /* undefined_table */]);

function pgCode(err: any): string | undefined {
  return err?.code || err?.cause?.code || err?.originalError?.code;
}

/** Translate Postgres / Drizzle errors into friendly messages. */
function describeDbError(err: any): { message: string; status: number } {
  const code = pgCode(err);
  const detail: string = err?.detail || err?.cause?.detail || "";
  const msg: string = err?.cause?.message || err?.message || String(err);
  if (code === "42703") {
    const col = /column "?([\w.]+)"? does not exist/i.exec(msg)?.[1] || "";
    return { message: `Database schema is out of date${col ? ` (missing column ${col})` : ""}. Auto-repair ran — please retry. If it persists, POST /api/migrate or run drizzle/migrations/0001_ensure_schema.sql.`, status: 503 };
  }
  if (code === "42P01") return { message: "Database table missing. Auto-repair ran — please retry, or POST /api/migrate.", status: 503 };
  if (code === "23505") {
    if (/receipt_code/i.test(detail + msg)) return { message: "Receipt code already exists — generate a new one.", status: 409 };
    if (/txn_code/i.test(detail + msg)) return { message: "Transaction code already used.", status: 409 };
    if (/plots_name/i.test(detail + msg)) return { message: "A plot with that name already exists.", status: 409 };
    return { message: "Duplicate record: " + (detail || msg), status: 409 };
  }
  if (code === "23502") return { message: "A required field is missing: " + (/column "(\w+)"/.exec(msg)?.[1] || msg), status: 400 };
  if (code === "23503") return { message: "Related record not found (foreign key). Refresh and try again.", status: 409 };
  if (code === "22P02") return { message: "Invalid value format (e.g. bad ID). Refresh and try again.", status: 400 };
  if (code === "ECONNREFUSED" || code === "ETIMEDOUT" || code === "ENOTFOUND" || /connect|ECONNRESET|terminated/i.test(msg)) {
    return { message: "Database connection failed. Entry kept locally — will retry when online.", status: 503 };
  }
  // Drizzle wraps as "Failed query: select ... " — keep the underlying cause only
  const clean = msg.replace(/^Failed query:[\s\S]*?(?=\n|$)/i, "").trim() || msg;
  return { message: clean || "Unexpected server error", status: 500 };
}

type Handler = (req: NextRequest, ctx?: any) => Promise<Response> | Response;

/**
 * Wrap a route handler so ANY thrown error becomes a JSON error response
 * (instead of Next.js returning an HTML 500 page or an empty body).
 *
 * Also guards the schema: runs the idempotent migration once per process
 * before the first query, and if a query still fails with "undefined column /
 * table", forces a re-run and retries the handler ONE time.
 */
/** Agencies whose writes are blocked while the subscription has lapsed. */
export function withAgency(handler: (req: NextRequest, ctx: any, agency: AgencyRow) => Promise<Response> | Response): Handler {
  return async (req, ctx) => {
    try { await ensureSchema(); } catch {}
    let agency: AgencyRow;
    try {
      agency = await resolveAgency(req);
    } catch (err) {
      const { message, status } = describeDbError(err);
      return jsonError(message, status);
    }
    const sub = subscriptionOf(agency);
    const isWrite = !["GET", "HEAD", "OPTIONS"].includes(req.method);
    if (isWrite && !sub.writable) {
      return jsonError(`Subscription ${sub.status} for ${agency.name}. Renew your plan from the Platform Owner dashboard to continue.`, 402, { subscription: sub, agency: { id: agency.id, name: agency.name, plan: agency.plan } });
    }
    return withApi((r, c) => handler(r, c, agency))(req, ctx);
  };
}

/**
 * Endpoints that must keep working even when a workspace subscription has lapsed
 * (public signing links, inbound webhooks, health/migrate, platform billing, auth & registration).
 */
const PUBLIC_PATHS = [
  "/api/health", "/api/migrate", "/api/agencies", "/api/agencies/auth", "/api/agencies/switch",
  "/api/platform", "/api/payments/sms-webhook", "/api/whatsapp", "/api/whatsapp/webhook",
  "/api/agreements/sign", "/api/agreements/public", "/api/agreements/photos", "/api/agreements/photos/approve",
];
const isPublicPath = (pathname: string) => PUBLIC_PATHS.some(p => pathname === p || pathname.startsWith(p + "/"))
  || /^\/api\/agreements\/[^/]+\/pdf$/.test(pathname);

export function withApi(handler: Handler): Handler {
  return async (req, ctx) => {
    // Non-fatal: if the guard itself fails (e.g. DB down) the handler's own error is reported below.
    try { await ensureSchema(); } catch { /* ignore */ }

    // ---- Subscription gate: block WRITES for lapsed workspaces (reads always allowed) ----
    const pathname = new URL(req.url).pathname;
    const isWrite = !["GET", "HEAD", "OPTIONS"].includes(req.method);
    if (isWrite && !isPublicPath(pathname)) {
      try {
        const agency = await resolveAgency(req);
        const sub = subscriptionOf(agency);
        if (!sub.writable) {
          return jsonError(
            `Subscription ${sub.status} for ${agency.name}. Your data is safe — renew the plan to unlock adding tenants, payments, agreements and other changes.`,
            402,
            { subscription: sub, agency: { id: agency.id, name: agency.name, plan: agency.plan } },
          );
        }
      } catch { /* if resolution fails, let the handler report the real error */ }
    }

    // Body may only be read once — buffer it so a retry can re-read it.
    let bufferedReq = req;
    try {
      if (req.method !== "GET" && req.method !== "HEAD" && req.body) {
        const text = await req.text();
        bufferedReq = new NextRequest(req.url, { method: req.method, headers: req.headers, body: text });
        (bufferedReq as any).__rawBody = text;
      }
    } catch { bufferedReq = req; }

    const run = () => {
      const raw = (bufferedReq as any).__rawBody;
      const fresh = raw !== undefined ? new NextRequest(bufferedReq.url, { method: bufferedReq.method, headers: bufferedReq.headers, body: raw }) : bufferedReq;
      return handler(fresh, ctx);
    };

    try {
      return await run();
    } catch (err: any) {
      if (err instanceof ApiError) return jsonError(err.message, err.status);
      if (SCHEMA_CODES.has(pgCode(err) || "")) {
        console.warn(`[api] schema drift detected on ${req.method} ${new URL(req.url).pathname} — repairing and retrying`);
        const rep = await ensureSchema(true);
        if (rep.ok) {
          try {
            return await run();
          } catch (err2: any) {
            if (err2 instanceof ApiError) return jsonError(err2.message, err2.status);
            const { message, status } = describeDbError(err2);
            console.error(`[api] retry failed:`, err2);
            return jsonError(message, status, { schemaRepair: "ran", pgCode: pgCode(err2) });
          }
        }
        return jsonError(`Database schema is out of date and auto-repair failed: ${rep.error}. Run drizzle/migrations/0001_ensure_schema.sql on the database.`, 503, { schemaRepair: "failed" });
      }
      const { message, status } = describeDbError(err);
      console.error(`[api] ${req.method} ${new URL(req.url).pathname} failed:`, err);
      return jsonError(message, status, { pgCode: pgCode(err) });
    }
  };
}
