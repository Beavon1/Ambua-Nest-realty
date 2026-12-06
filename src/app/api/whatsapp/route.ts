import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Server-side bridge to the self-hosted WhatsApp Gateway (ambua-whatsapp-gateway).
 * Env (set on the website's Render service):
 *   WHATSAPP_GATEWAY_URL  e.g. https://ambua-whatsapp-gateway.onrender.com
 *   WHATSAPP_GATEWAY_KEY  the gateway's API_SECRET (never exposed to the browser)
 */
const GATEWAY_URL = (process.env.WHATSAPP_GATEWAY_URL || "").replace(/\/+$/, "");
const GATEWAY_KEY = process.env.WHATSAPP_GATEWAY_KEY || "";

async function gateway(path: string, init?: RequestInit) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 95000);
  try {
    const res = await fetch(`${GATEWAY_URL}${path}`, { ...init, signal: controller.signal, headers: { "Content-Type": "application/json", "x-api-key": GATEWAY_KEY, ...(init?.headers || {}) }, cache: "no-store" });
    const text = await res.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    return { status: res.status, data: data ?? { ok: res.ok, error: res.ok ? null : `Gateway returned non-JSON (HTTP ${res.status})` } };
  } finally { clearTimeout(t); }
}

/** GET /api/whatsapp → gateway status (or configured:false) */
export async function GET() {
  if (!GATEWAY_URL || !GATEWAY_KEY) return NextResponse.json({ ok: true, configured: false, connected: false, error: "WHATSAPP_GATEWAY_URL / WHATSAPP_GATEWAY_KEY not set" });
  try {
    const { status, data } = await gateway("/status");
    return NextResponse.json({ configured: true, ...data }, { status: status >= 500 ? 502 : 200 });
  } catch (err: any) {
    return NextResponse.json({ ok: false, configured: true, connected: false, error: err?.name === "AbortError" ? "Gateway timed out" : `Gateway unreachable: ${err?.message || err}` }, { status: 502 });
  }
}

/** POST /api/whatsapp { phone, message, category, clientName, plotOrArea } | { bulk: true, recipients, message, category } */
export async function POST(req: NextRequest) {
  if (!GATEWAY_URL || !GATEWAY_KEY) return NextResponse.json({ ok: false, configured: false, error: "WhatsApp Gateway not configured — set WHATSAPP_GATEWAY_URL and WHATSAPP_GATEWAY_KEY" }, { status: 503 });
  let body: any = {};
  try { const raw = await req.text(); body = raw ? JSON.parse(raw) : {}; } catch { return NextResponse.json({ ok: false, error: "Request body is not valid JSON" }, { status: 400 }); }
  const path = body.bulk ? "/send-bulk" : "/send-message";
  const { bulk, ...payload } = body;
  if (!payload.category) payload.category = "rent_management";
  try {
    const { status, data } = await gateway(path, { method: "POST", body: JSON.stringify(payload) });
    return NextResponse.json(data, { status });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.name === "AbortError" ? "Gateway timed out while sending" : `Gateway unreachable: ${err?.message || err}` }, { status: 502 });
  }
}
