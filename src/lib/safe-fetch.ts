export interface SafeApiResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T | null;
  error?: string;
}

export async function safeFetchJson<T = Record<string, unknown>>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<SafeApiResult<T>> {
  try {
    const res = await fetch(input, init);
    const rawText = await res.text();
    let parsed: (T & { ok?: boolean; error?: string }) | null = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText) as T & { ok?: boolean; error?: string };
      } catch {
        return {
          ok: false,
          status: res.status,
          data: null,
          error: `Server returned HTTP ${res.status} (${rawText.slice(0, 120)})`,
        };
      }
    }
    if (!res.ok || (parsed && parsed.ok === false)) {
      return {
        ok: false,
        status: res.status,
        data: parsed,
        error:
          parsed?.error ||
          `Request failed with status ${res.status} ${res.statusText || ""}`.trim(),
      };
    }
    return {
      ok: true,
      status: res.status,
      data: parsed,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : "Network connection unavailable.",
    };
  }
}
