"use client";

export default function PrintButton({ title }: { title: string }) {
  return (
    <div className="no-print sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2">
      <span className="truncate text-sm font-medium text-slate-700">{title}</span>
      <div className="flex gap-2">
        <button
          onClick={() => window.close()}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
        >
          Close
        </button>
        <button
          onClick={() => {
            const prev = document.title;
            document.title = title.replace(/[^\w.-]+/g, "_");
            window.print();
            document.title = prev;
          }}
          className="rounded-lg bg-emerald-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          Download PDF (A4)
        </button>
      </div>
    </div>
  );
}
