import { GENERATED_BY } from "@/lib/brand";

type AgencyInfo = { name: string; phone: string; email: string };

/** Agency letterhead: always the logged-in agency's own details. */
export function DocHeader({ agency, title, number }: { agency: AgencyInfo; title: string; number: string }) {
  return (
    <header className="flex items-start justify-between border-b-2 border-slate-800 pb-4">
      <div>
        <h1 className="text-2xl font-bold uppercase tracking-wide text-slate-900">{agency.name}</h1>
        <p className="mt-1 text-xs text-slate-600">
          {[agency.phone && `Tel: ${agency.phone}`, agency.email && `Email: ${agency.email}`].filter(Boolean).join("  |  ")}
        </p>
      </div>
      <div className="text-right">
        <div className="text-lg font-semibold uppercase text-slate-800">{title}</div>
        <div className="text-xs text-slate-500">No. {number}</div>
      </div>
    </header>
  );
}

/** Agency's own stamp + contact block, sits above the platform line. */
export function AgencyStamp({ agency, label, date }: { agency: AgencyInfo; label: string; date: string }) {
  return (
    <div className="flex items-end justify-between">
      <div className="rotate-[-4deg] rounded-md border-[3px] border-double border-emerald-700 px-4 py-2 text-center text-emerald-700">
        <div className="text-sm font-bold uppercase leading-tight">{agency.name}</div>
        <div className="text-[10px] font-semibold tracking-widest">{label}</div>
        <div className="text-[10px]">{date}</div>
      </div>
      <div className="text-right text-[11px] leading-snug text-slate-600">
        <div className="font-semibold text-slate-800">{agency.name}</div>
        {agency.phone && <div>Tel: {agency.phone}</div>}
        {agency.email && <div>{agency.email}</div>}
      </div>
    </div>
  );
}

/** Platform attribution pinned to the bottom edge of the A4 sheet. */
export function PlatformFooter() {
  return (
    <div className="absolute inset-x-0 bottom-[6mm] px-[18mm] text-center text-[9px] leading-tight text-slate-400">
      {GENERATED_BY}
    </div>
  );
}
