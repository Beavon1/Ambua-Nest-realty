"use client";

import { useRef, useState } from "react";

export default function LoginForm({ showDemo }: { showDemo: boolean }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState("");

  async function send(url: string, body?: unknown) {
    if (lock.current) return;
    lock.current = true;
    setIsSubmitting(true);
    setError("");
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Something went wrong");
        return;
      }
      window.location.href = data.redirect ?? "/";
    } catch {
      setError("Network error. Please try again.");
    } finally {
      lock.current = false;
      setIsSubmitting(false);
    }
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void send(`/api/auth/${mode}`, Object.fromEntries(new FormData(e.currentTarget).entries()));
  }

  const input =
    "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20";

  return (
    <>
      <div className="mb-5 grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-sm">
        {(["login", "signup"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m);
              setError("");
            }}
            className={`rounded-md py-1.5 font-medium ${mode === m ? "bg-white shadow-sm" : "text-slate-500"}`}
          >
            {m === "login" ? "Sign in" : "Free trial"}
          </button>
        ))}
      </div>
      <p className="mb-3 text-sm text-slate-500">
        {mode === "login" ? "Sign in to your agency workspace." : "Start your 30-day free trial. No card needed."}
      </p>
      <form onSubmit={onSubmit} className="space-y-3">
        {mode === "signup" && <input name="agencyName" required placeholder="Agency name" className={input} />}
        <input name="email" type="email" required placeholder="Email" className={input} />
        <input
          name="password"
          type="password"
          required
          minLength={mode === "signup" ? 8 : undefined}
          placeholder={mode === "signup" ? "Password (8+ characters)" : "Password"}
          className={input}
        />
        {mode === "signup" && (
          <input
            name="phone"
            placeholder="M-Pesa phone for billing (optional)"
            className={input}
          />
        )}
        {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-lg bg-emerald-700 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
        >
          {isSubmitting ? "Please wait…" : mode === "login" ? "Sign in" : "Create agency & start trial"}
        </button>
      </form>
      {showDemo && (
        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => void send("/api/auth/demo")}
          className="mt-3 w-full rounded-lg border border-dashed border-slate-400 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-60"
        >
          Demo / Owner Quick Login <span className="text-xs text-slate-400">(preview only)</span>
        </button>
      )}
    </>
  );
}
