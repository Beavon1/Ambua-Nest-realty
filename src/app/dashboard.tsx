"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { agencyLabel, POWERED_BY } from "@/lib/brand";

type View = "overview" | "properties" | "tenants" | "payments" | "subscription";

type Overview = {
  agency: { id: number; name: string; code: string };
  user: { name: string; email: string };
  subscription: {
    state: "trial" | "active" | "expired" | "suspended";
    canWrite: boolean;
    endsAt: string | null;
    daysLeft: number;
    monthlyFee: number;
    till: { number: string; name: string };
    paybill: string;
    billingPhone: string;
  };
  kpis: {
    plots: number;
    totalUnits: number;
    occupiedUnits: number;
    vacantUnits: number;
    activeTenants: number;
    expectedMonthly: number;
    collectedThisMonth: number;
    arrears: number;
    tenantsInArrears: number;
  };
};
type Plot = { id: number; name: string; location: string };
type Unit = { id: number; plotId: number; plotName: string; unitNumber: string; rent: number; occupant: string | null };
type Tenant = {
  id: number;
  name: string;
  phone: string;
  idNumber: string;
  rent: number;
  moveInDate: string;
  status: string;
  plotName: string;
  unitNumber: string;
  balance: number;
  totalPaid: number;
};
type Payment = {
  id: number;
  tenantName: string;
  amount: number;
  method: string;
  reference: string | null;
  paidOn: string;
  note: string;
};

const kes = (n: number) => "KES " + Math.round(n).toLocaleString("en-KE");
const today = () => new Date().toISOString().slice(0, 10);

async function call<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? "Request failed");
  return data as T;
}

/** Submit lock: blocks double clicks / double Enter synchronously (ref) and visually (state). */
function useSubmit() {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true;
    setIsSubmitting(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      lock.current = false;
      setIsSubmitting(false);
    }
  };
  return { isSubmitting, error, run, setError };
}

const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20";
const btnCls =
  "rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60";

const NAV: { id: View; label: string; icon: string }[] = [
  { id: "overview", label: "Overview", icon: "M3 12l9-9 9 9M5 10v10h5v-6h4v6h5V10" },
  { id: "properties", label: "Plots & Units", icon: "M4 21V5l8-3 8 3v16M9 21v-5h6v5M9 9h.01M15 9h.01M9 13h.01M15 13h.01" },
  { id: "tenants", label: "Tenants", icon: "M16 11a4 4 0 10-8 0 4 4 0 008 0zM4 21a8 8 0 0116 0" },
  { id: "payments", label: "Rent Payments", icon: "M3 7h18v10H3zM3 11h18M7 15h3" },
  { id: "subscription", label: "Subscription", icon: "M12 2l3 7h7l-5.5 4.5L18 21l-6-4-6 4 1.5-7.5L2 9h7z" },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

export default function Dashboard({ agencyName, isPlatform = false }: { agencyName: string; isPlatform?: boolean }) {
  const [view, setView] = useState<View>("overview");
  const [drawer, setDrawer] = useState(false);
  const [ov, setOv] = useState<Overview | null>(null);
  const [modal, setModal] = useState<null | "plot" | "unit" | "tenant" | "payment">(null);
  const [tick, setTick] = useState(0);

  const refreshOverview = useCallback(async () => {
    try {
      setOv(await call<Overview>("/api/agency"));
    } catch {
      window.location.href = "/login";
    }
  }, []);

  useEffect(() => {
    void refreshOverview();
  }, [refreshOverview, tick]);

  const changed = () => setTick((t) => t + 1);
  const go = (v: View) => {
    setView(v);
    setDrawer(false);
  };
  const name = agencyLabel(ov?.agency.name || agencyName);

  async function logout() {
    await call("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const sub = ov?.subscription;

  return (
    <div className="min-h-screen">
      {/* Permanently slim header: active agency name only */}
      <header className="fixed inset-x-0 top-0 z-30 flex h-12 items-center gap-2 border-b border-slate-200 bg-white px-3">
        <button
          aria-label="Open menu"
          onClick={() => setDrawer(true)}
          className="-ml-1 rounded-md p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <h1 className="truncate text-sm font-semibold tracking-tight text-slate-900">{name}</h1>
      </header>

      {/* Sidebar (static on lg, drawer on mobile) */}
      {drawer && <div className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden" onClick={() => setDrawer(false)} />}
      <aside
        className={`fixed bottom-0 left-0 top-12 z-40 flex w-60 flex-col border-r border-slate-200 bg-white transition-transform lg:z-20 lg:translate-x-0 ${
          drawer ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="border-b border-slate-100 px-4 py-3">
          <div className="truncate text-sm font-semibold text-slate-900">{name}</div>
          <div className="text-[11px] text-slate-400">Agency workspace</div>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-2">
          {NAV.map((n) => (
            <button
              key={n.id}
              onClick={() => go(n.id)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
                view === n.id ? "bg-emerald-50 text-emerald-800" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Icon d={n.icon} />
              {n.label}
            </button>
          ))}
          {isPlatform && (
            <a href="/platform" className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">
              <Icon d="M12 2l8 4v6c0 5-3.5 8-8 10-4.5-2-8-5-8-10V6z" />
              Platform console
            </a>
          )}
        </nav>
        <div className="border-t border-slate-200 p-2">
          <div className="truncate px-3 py-1 text-xs text-slate-500">{ov?.user.email}</div>
          <button onClick={logout} className="w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-600 hover:bg-slate-100">
            Sign out
          </button>
          <p className="px-3 pb-1 pt-2 text-[11px] leading-snug text-slate-400">{POWERED_BY}</p>
        </div>
      </aside>

      <main className="px-4 pb-10 pt-16 lg:ml-60 lg:px-6">
        <div className="mx-auto max-w-5xl">
          {sub && sub.state !== "active" && (
            <div
              className={`mb-4 rounded-lg px-4 py-2.5 text-sm ${
                sub.state === "trial" ? "bg-amber-50 text-amber-900" : "bg-red-50 text-red-800"
              }`}
            >
              {sub.state === "trial" && <>Free trial: <b>{sub.daysLeft} day{sub.daysLeft === 1 ? "" : "s"}</b> left. </>}
              {sub.state === "expired" && <>Your trial/subscription has ended. Workspace is read-only. </>}
              {sub.state === "suspended" && <>This workspace is suspended. </>}
              {sub.state !== "suspended" && (
                <button className="font-semibold underline" onClick={() => go("subscription")}>
                  How to pay
                </button>
              )}
            </div>
          )}

          {view === "overview" && ov && <OverviewView ov={ov} open={setModal} go={go} />}
          {view === "properties" && <PropertiesView tick={tick} open={setModal} canWrite={!!sub?.canWrite} />}
          {view === "tenants" && <TenantsView tick={tick} open={setModal} onChange={changed} canWrite={!!sub?.canWrite} />}
          {view === "payments" && <PaymentsView tick={tick} open={setModal} canWrite={!!sub?.canWrite} />}
          {view === "subscription" && ov && <SubscriptionView ov={ov} />}
          <footer className="mt-10 border-t border-slate-200 pt-3 text-center text-[11px] text-slate-400">{POWERED_BY}</footer>
        </div>
      </main>

      {modal && (
        <Modal onClose={() => setModal(null)}>
          {modal === "plot" && <PlotForm onDone={() => { setModal(null); changed(); }} />}
          {modal === "unit" && <UnitForm onDone={() => { setModal(null); changed(); }} />}
          {modal === "tenant" && <TenantForm onDone={() => { setModal(null); changed(); }} />}
          {modal === "payment" && <PaymentForm onDone={() => { setModal(null); changed(); }} />}
        </Modal>
      )}
    </div>
  );
}

/* ---------------- Overview ---------------- */

function KpiCard({ label, value, hint, tone = "slate" }: { label: string; value: string; hint: string; tone?: "slate" | "emerald" | "red" }) {
  const color = tone === "red" ? "text-red-600" : tone === "emerald" ? "text-emerald-700" : "text-slate-900";
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5">
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={`mt-1 truncate text-xl font-semibold ${color}`}>{value}</div>
      <div className="mt-0.5 truncate text-xs text-slate-400">{hint}</div>
    </div>
  );
}

function OverviewView({ ov, open, go }: { ov: Overview; open: (m: "plot" | "unit" | "tenant" | "payment") => void; go: (v: View) => void }) {
  const k = ov.kpis;
  const occ = k.totalUnits ? Math.round((k.occupiedUnits / k.totalUnits) * 100) : 0;
  const actions: { label: string; sub: string; onClick: () => void }[] = [
    { label: "Add tenant", sub: "Assign to a vacant unit", onClick: () => open("tenant") },
    { label: "Record payment", sub: "Rent received", onClick: () => open("payment") },
    { label: "Add plot", sub: "New property", onClick: () => open("plot") },
    { label: "Add unit", sub: "Room / house / flat", onClick: () => open("unit") },
  ];
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Overview</h2>
        <p className="text-sm text-slate-500">Welcome back, {ov.user.name.split(" ")[0]}.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Occupancy" value={`${occ}%`} hint={`${k.occupiedUnits}/${k.totalUnits} units · ${k.vacantUnits} vacant`} tone="emerald" />
        <KpiCard label="Active tenants" value={String(k.activeTenants)} hint={`${k.plots} plot${k.plots === 1 ? "" : "s"}`} />
        <KpiCard label="Collected this month" value={kes(k.collectedThisMonth)} hint={`Expected ${kes(k.expectedMonthly)}/mo`} tone="emerald" />
        <KpiCard label="Arrears" value={kes(k.arrears)} hint={`${k.tenantsInArrears} tenant${k.tenantsInArrears === 1 ? "" : "s"} owing`} tone={k.arrears > 0 ? "red" : "slate"} />
      </div>
      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-700">Quick actions</h3>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {actions.map((a) => (
            <button
              key={a.label}
              onClick={a.onClick}
              className="rounded-xl border border-slate-200 bg-white p-3.5 text-left transition hover:border-emerald-600 hover:shadow-sm"
            >
              <div className="text-sm font-semibold text-slate-900">+ {a.label}</div>
              <div className="text-xs text-slate-500">{a.sub}</div>
            </button>
          ))}
        </div>
      </section>
      {k.totalUnits === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-600">
          Get started: add a plot, add its units, then add your tenants.{" "}
          <button className="font-semibold text-emerald-700 underline" onClick={() => go("properties")}>
            Go to Plots &amp; Units
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------------- Lists ---------------- */

function Header({ title, action, onAction, disabled }: { title: string; action?: string; onAction?: () => void; disabled?: boolean }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="text-lg font-semibold">{title}</h2>
      {action && (
        <button disabled={disabled} onClick={onAction} className={btnCls}>
          {action}
        </button>
      )}
    </div>
  );
}

function Table({ head, children, empty }: { head: string[]; children: React.ReactNode; empty: string }) {
  const rows = Array.isArray(children) ? children.length : children ? 1 : 0;
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>{head.map((h) => <th key={h} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
      {rows === 0 && <div className="p-6 text-center text-sm text-slate-500">{empty}</div>}
    </div>
  );
}

function PropertiesView({ tick, open, canWrite }: { tick: number; open: (m: "plot" | "unit") => void; canWrite: boolean }) {
  const [plots, setPlots] = useState<Plot[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  useEffect(() => {
    void (async () => {
      const [p, u] = await Promise.all([call<{ plots: Plot[] }>("/api/plots"), call<{ units: Unit[] }>("/api/units")]);
      setPlots(p.plots);
      setUnits(u.units);
    })();
  }, [tick]);
  return (
    <div className="space-y-6">
      <div>
        <Header title="Plots" action="+ Add plot" onAction={() => open("plot")} disabled={!canWrite} />
        <Table head={["Plot", "Location", "Units"]} empty="No plots yet.">
          {plots.map((p) => (
            <tr key={p.id}>
              <td className="px-3 py-2 font-medium">{p.name}</td>
              <td className="px-3 py-2 text-slate-500">{p.location || "—"}</td>
              <td className="px-3 py-2">{units.filter((u) => u.plotId === p.id).length}</td>
            </tr>
          ))}
        </Table>
      </div>
      <div>
        <Header title="Units" action="+ Add unit" onAction={() => open("unit")} disabled={!canWrite || plots.length === 0} />
        <Table head={["Plot", "Unit", "Rent", "Status"]} empty="No units yet.">
          {units.map((u) => (
            <tr key={u.id}>
              <td className="px-3 py-2">{u.plotName}</td>
              <td className="px-3 py-2 font-medium">{u.unitNumber}</td>
              <td className="px-3 py-2">{kes(u.rent)}</td>
              <td className="px-3 py-2">
                {u.occupant ? (
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800">{u.occupant}</span>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Vacant</span>
                )}
              </td>
            </tr>
          ))}
        </Table>
      </div>
    </div>
  );
}

function TenantsView({ tick, open, onChange, canWrite }: { tick: number; open: (m: "tenant") => void; onChange: () => void; canWrite: boolean }) {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [local, setLocal] = useState(0);
  const { run } = useSubmit();
  useEffect(() => {
    void call<{ tenants: Tenant[] }>("/api/tenants").then((r) => setTenants(r.tenants));
  }, [tick, local]);
  async function vacate(t: Tenant) {
    if (!confirm(`Mark ${t.name} as vacated from ${t.plotName} ${t.unitNumber}?`)) return;
    await run(async () => {
      await call("/api/tenants", { method: "PATCH", body: JSON.stringify({ id: t.id }) });
      setLocal((l) => l + 1);
      onChange();
    });
  }
  return (
    <div>
      <Header title="Tenants" action="+ Add tenant" onAction={() => open("tenant")} disabled={!canWrite} />
      <Table head={["Tenant", "Phone", "Unit", "Rent", "Balance", "Status", ""]} empty="No tenants yet.">
        {tenants.map((t) => (
          <tr key={t.id} className={t.status === "vacated" ? "text-slate-400" : ""}>
            <td className="px-3 py-2 font-medium">{t.name}</td>
            <td className="px-3 py-2">{t.phone}</td>
            <td className="whitespace-nowrap px-3 py-2">{t.plotName} · {t.unitNumber}</td>
            <td className="px-3 py-2">{kes(t.rent)}</td>
            <td className={`whitespace-nowrap px-3 py-2 font-medium ${t.balance > 0 ? "text-red-600" : "text-emerald-700"}`}>
              {t.status === "active" ? (t.balance > 0 ? kes(t.balance) : t.balance < 0 ? `${kes(-t.balance)} credit` : "Cleared") : "—"}
            </td>
            <td className="px-3 py-2 capitalize">{t.status}</td>
            <td className="whitespace-nowrap px-3 py-2 text-right">
              <a href={`/agreement/${t.id}`} target="_blank" rel="noreferrer" className="mr-3 text-xs font-medium text-emerald-700 hover:underline">Agreement</a>
              {t.status === "active" && canWrite && (
                <button onClick={() => vacate(t)} className="text-xs font-medium text-slate-500 hover:text-red-600">Vacate</button>
              )}
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

function PaymentsView({ tick, open, canWrite }: { tick: number; open: (m: "payment") => void; canWrite: boolean }) {
  const [rows, setRows] = useState<Payment[]>([]);
  useEffect(() => {
    void call<{ payments: Payment[] }>("/api/payments").then((r) => setRows(r.payments));
  }, [tick]);
  return (
    <div>
      <Header title="Rent payments" action="+ Record payment" onAction={() => open("payment")} disabled={!canWrite} />
      <Table head={["Date", "Tenant", "Amount", "Method", "Reference", ""]} empty="No payments recorded yet.">
        {rows.map((p) => (
          <tr key={p.id}>
            <td className="whitespace-nowrap px-3 py-2">{p.paidOn}</td>
            <td className="px-3 py-2 font-medium">{p.tenantName}</td>
            <td className="px-3 py-2">{kes(p.amount)}</td>
            <td className="px-3 py-2 uppercase text-slate-500">{p.method}</td>
            <td className="px-3 py-2 font-mono text-xs">{p.reference ?? "—"}</td>
            <td className="px-3 py-2 text-right">
              <a href={`/receipt/${p.id}`} target="_blank" rel="noreferrer" className="text-xs font-medium text-emerald-700 hover:underline">Receipt</a>
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

function SubscriptionView({ ov }: { ov: Overview }) {
  const s = ov.subscription;
  const label = { trial: "Free trial", active: "Active", expired: "Expired", suspended: "Suspended" }[s.state];
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Subscription</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard label="Status" value={label} hint={s.endsAt ? `Until ${new Date(s.endsAt).toLocaleDateString("en-KE")} (${s.daysLeft}d)` : "—"} tone={s.state === "active" || s.state === "trial" ? "emerald" : "red"} />
        <KpiCard label="Monthly fee" value={kes(s.monthlyFee)} hint={`${ov.kpis.totalUnits} units`} />
        <KpiCard label="Your agency code" value={ov.agency.code} hint="Use as account number" />
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6">
        <h3 className="mb-1 font-semibold">How to pay</h3>
        <ol className="list-decimal space-y-2 pl-5 text-slate-700">
          <li>
            <b>M-Pesa Buy Goods:</b> Till <b>{s.till.number}</b> ({s.till.name}).
          </li>
          <li>
            <b>Equity Bank Paybill:</b> <b>{s.paybill}</b>, account number <b>{ov.agency.code}</b>.
          </li>
        </ol>
        <p className="mt-3 text-slate-500">
          Payments are matched automatically from the payer&apos;s phone ({s.billingPhone || "not set"}) or your agency code,
          and your subscription is extended by 30 days per full monthly fee. If you pay from another number, contact support with your M-Pesa code.
        </p>
      </div>
    </div>
  );
}

/* ---------------- Modal & Forms ---------------- */

function Modal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

function FormShell({ title, error, isSubmitting, onSubmit, submitLabel, children }: {
  title: string; error: string; isSubmitting: boolean; onSubmit: (f: HTMLFormElement) => void; submitLabel: string; children: React.ReactNode;
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(e.currentTarget);
      }}
      className="space-y-3"
    >
      <h3 className="text-base font-semibold">{title}</h3>
      {children}
      {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={isSubmitting} className={`${btnCls} w-full`}>
        {isSubmitting ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}

const fd = (f: HTMLFormElement) => Object.fromEntries(new FormData(f).entries());

function PlotForm({ onDone }: { onDone: () => void }) {
  const { isSubmitting, error, run } = useSubmit();
  return (
    <FormShell title="Add plot" error={error} isSubmitting={isSubmitting} submitLabel="Save plot"
      onSubmit={(f) => run(async () => { await call("/api/plots", { method: "POST", body: JSON.stringify(fd(f)) }); onDone(); })}>
      <input name="name" required placeholder="Plot name" className={inputCls} />
      <input name="location" placeholder="Location (optional)" className={inputCls} />
    </FormShell>
  );
}

function usePlots() {
  const [plots, setPlots] = useState<Plot[]>([]);
  useEffect(() => { void call<{ plots: Plot[] }>("/api/plots").then((r) => setPlots(r.plots)); }, []);
  return plots;
}

function UnitForm({ onDone }: { onDone: () => void }) {
  const { isSubmitting, error, run } = useSubmit();
  const plots = usePlots();
  return (
    <FormShell title="Add unit" error={error} isSubmitting={isSubmitting} submitLabel="Save unit"
      onSubmit={(f) => run(async () => { await call("/api/units", { method: "POST", body: JSON.stringify(fd(f)) }); onDone(); })}>
      <select name="plotId" required className={inputCls} defaultValue="">
        <option value="" disabled>Select plot</option>
        {plots.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <input name="unitNumber" required placeholder="Unit number (e.g. A1)" className={inputCls} />
      <input name="rent" type="number" min="0" step="1" required placeholder="Monthly rent (KES)" className={inputCls} />
    </FormShell>
  );
}

function TenantForm({ onDone }: { onDone: () => void }) {
  const { isSubmitting, error, run } = useSubmit();
  const plots = usePlots();
  const [units, setUnits] = useState<Unit[]>([]);
  const [plotId, setPlotId] = useState("");
  const [rent, setRent] = useState("");
  useEffect(() => { void call<{ units: Unit[] }>("/api/units").then((r) => setUnits(r.units)); }, []);
  const vacant = units.filter((u) => String(u.plotId) === plotId && !u.occupant);
  return (
    <FormShell title="Add tenant" error={error} isSubmitting={isSubmitting} submitLabel="Save tenant"
      onSubmit={(f) => run(async () => {
        const { plotId: _p, ...body } = fd(f);
        void _p;
        await call("/api/tenants", { method: "POST", body: JSON.stringify(body) });
        onDone();
      })}>
      <input name="name" required placeholder="Full name" className={inputCls} />
      <input name="phone" required placeholder="Phone (07XX XXX XXX)" className={inputCls} />
      <input name="idNumber" placeholder="ID number (optional)" className={inputCls} />
      <select name="plotId" required value={plotId} onChange={(e) => setPlotId(e.target.value)} className={inputCls}>
        <option value="" disabled>Select plot</option>
        {plots.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <select name="unitId" required disabled={!plotId} defaultValue="" onChange={(e) => {
        const u = units.find((x) => String(x.id) === e.target.value);
        if (u) setRent(String(u.rent));
      }} className={inputCls}>
        <option value="" disabled>{plotId ? (vacant.length ? "Select vacant unit" : "No vacant units") : "Select plot first"}</option>
        {vacant.map((u) => <option key={u.id} value={u.id}>{u.unitNumber} — {kes(u.rent)}</option>)}
      </select>
      <input name="rent" type="number" min="0" value={rent} onChange={(e) => setRent(e.target.value)} placeholder="Monthly rent (KES)" className={inputCls} />
      <label className="block text-xs text-slate-500">Move-in date
        <input name="moveInDate" type="date" defaultValue={today()} className={`${inputCls} mt-1`} />
      </label>
    </FormShell>
  );
}

function PaymentForm({ onDone }: { onDone: () => void }) {
  const { isSubmitting, error, run } = useSubmit();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  useEffect(() => { void call<{ tenants: Tenant[] }>("/api/tenants").then((r) => setTenants(r.tenants.filter((t) => t.status === "active"))); }, []);
  return (
    <FormShell title="Record rent payment" error={error} isSubmitting={isSubmitting} submitLabel="Save payment"
      onSubmit={(f) => run(async () => { await call("/api/payments", { method: "POST", body: JSON.stringify(fd(f)) }); onDone(); })}>
      <select name="tenantId" required defaultValue="" className={inputCls}>
        <option value="" disabled>Select tenant</option>
        {tenants.map((t) => <option key={t.id} value={t.id}>{t.name} — {t.plotName} {t.unitNumber}</option>)}
      </select>
      <input name="amount" type="number" min="1" step="any" required placeholder="Amount (KES)" className={inputCls} />
      <select name="method" className={inputCls} defaultValue="mpesa">
        <option value="mpesa">M-Pesa</option>
        <option value="bank">Bank</option>
        <option value="cash">Cash</option>
      </select>
      <input name="reference" placeholder="M-Pesa code / reference (optional)" className={inputCls} />
      <label className="block text-xs text-slate-500">Date paid
        <input name="paidOn" type="date" defaultValue={today()} className={`${inputCls} mt-1`} />
      </label>
    </FormShell>
  );
}
