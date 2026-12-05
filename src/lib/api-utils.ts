import { NextRequest, NextResponse } from "next/server";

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

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Translate Postgres / Drizzle errors into friendly messages. */
function describeDbError(err: any): { message: string; status: number } {
  const code = err?.code || err?.cause?.code;
  const detail: string = err?.detail || err?.cause?.detail || "";
  const msg: string = err?.message || String(err);
  if (code === "23505") {
    if (/receipt_code/i.test(detail + msg)) return { message: "Receipt code already exists — generate a new one.", status: 409 };
    if (/txn_code/i.test(detail + msg)) return { message: "Transaction code already used.", status: 409 };
    if (/plots_name/i.test(detail + msg)) return { message: "A plot with that name already exists.", status: 409 };
    return { message: "Duplicate record: " + (detail || msg), status: 409 };
  }
  if (code === "23503") return { message: "Related record not found (foreign key). Refresh and try again.", status: 409 };
  if (code === "22P02") return { message: "Invalid value format (e.g. bad ID). Refresh and try again.", status: 400 };
  if (code === "ECONNREFUSED" || code === "ETIMEDOUT" || /connect|ECONNRESET/i.test(msg)) return { message: "Database connection failed. Entry kept locally — will retry when online.", status: 503 };
  return { message: msg || "Unexpected server error", status: 500 };
}

type Handler = (req: NextRequest, ctx?: any) => Promise<Response> | Response;

/**
 * Wrap a route handler so ANY thrown error becomes a JSON error response
 * (instead of Next.js returning an HTML 500 page or an empty body).
 */
export function withApi(handler: Handler): Handler {
  return async (req, ctx) => {
    try {
      const res = await handler(req, ctx);
      return res;
    } catch (err: any) {
      if (err instanceof ApiError) return jsonError(err.message, err.status);
      const { message, status } = describeDbError(err);
      console.error(`[api] ${req.method} ${new URL(req.url).pathname} failed:`, err);
      return jsonError(message, status);
    }
  };
}
