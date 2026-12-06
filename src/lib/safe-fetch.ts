/**
 * Client-side safe fetch: never calls res.json() blindly.
 * Reads the raw body as text, parses JSON in try/catch, and returns a
 * normalized result with a human-friendly error message.
 */
export type ApiResult<T = any> = {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  /** true when the request never reached the server (offline / network / timeout) */
  networkError: boolean;
};

const STATUS_TEXT: Record<number, string> = {
  400: "Bad request — check the form values",
  401: "Not authorised",
  403: "Forbidden",
  404: "Not found on server",
  409: "Conflict — duplicate or already exists",
  413: "Upload too large",
  500: "Server error",
  502: "Server unavailable (bad gateway)",
  503: "Service temporarily unavailable",
  504: "Server timed out",
};

let currentRole: "admin" | "caretaker" | "landlord" = "admin";
/** Set once the role is known (from ?role= link). Sent as `x-role` so the server can scope permissions. */
export function setApiRole(role: "admin" | "caretaker" | "landlord") { currentRole = role; }

export async function apiFetch<T = any>(url: string, init?: RequestInit & { timeoutMs?: number }): Promise<ApiResult<T>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), init?.timeoutMs ?? 20000);
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: { Accept: "application/json", "x-role": currentRole, ...(init?.body ? { "Content-Type": "application/json" } : {}), ...(init?.headers || {}) },
    });
  } catch (err: any) {
    clearTimeout(timeout);
    const aborted = err?.name === "AbortError";
    return { ok: false, status: 0, data: null, error: aborted ? "Request timed out — saved locally, will retry" : "No connection to cloud — saved locally, will retry", networkError: true };
  }
  clearTimeout(timeout);

  // Read body as text FIRST — it may be empty or HTML on crashes.
  let rawText = "";
  try { rawText = await res.text(); } catch { rawText = ""; }

  let data: any = null;
  let parseFailed = false;
  if (rawText && rawText.trim()) {
    try { data = JSON.parse(rawText); } catch { parseFailed = true; }
  }

  if (res.ok) {
    if (parseFailed) {
      return { ok: false, status: res.status, data: null, error: `Server returned non-JSON (HTTP ${res.status}). Please refresh and try again.`, networkError: false };
    }
    // 2xx with empty body is treated as success with null data
    return { ok: true, status: res.status, data: data as T, error: null, networkError: false };
  }

  // Non-2xx: prefer server-provided message
  const serverMsg = data && typeof data === "object" ? (data.error || data.message) : null;
  const snippet = parseFailed ? rawText.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) : "";
  const fallback = STATUS_TEXT[res.status] || `HTTP ${res.status}`;
  const error = serverMsg || (snippet ? `${fallback}: ${snippet}` : fallback);
  return { ok: false, status: res.status, data, error, networkError: res.status >= 502 && res.status <= 504 };
}

export const apiGet = <T = any>(url: string) => apiFetch<T>(url, { method: "GET" });
export const apiPost = <T = any>(url: string, body: unknown) => apiFetch<T>(url, { method: "POST", body: JSON.stringify(body) });
export const apiPut = <T = any>(url: string, body: unknown) => apiFetch<T>(url, { method: "PUT", body: JSON.stringify(body) });
export const apiDelete = <T = any>(url: string) => apiFetch<T>(url, { method: "DELETE" });
