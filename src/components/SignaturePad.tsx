"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Canvas signature pad (mouse + touch). onChange(dataUrl | "") — PNG with transparent background.
 * Also accepts an uploaded image of a pen signature / signed scan via the "Upload" button.
 */
export default function SignaturePad({ value, onChange, height = 160, label = "Sign here" }: { value?: string; onChange: (dataUrl: string) => void; height?: number; label?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [hasInk, setHasInk] = useState(!!value);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const c = canvasRef.current; if (!c) return;
    const ratio = Math.max(1, window.devicePixelRatio || 1);
    const w = c.clientWidth || 600;
    c.width = w * ratio; c.height = height * ratio;
    const ctx = c.getContext("2d")!; ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#0f172a";
    if (value) { const img = new Image(); img.onload = () => { ctx.clearRect(0, 0, w, height); ctx.drawImage(img, 0, 0, w, height); }; img.src = value; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [height]);

  const pos = (e: any) => {
    const c = canvasRef.current!; const r = c.getBoundingClientRect();
    const p = e.touches ? e.touches[0] : e;
    return { x: p.clientX - r.left, y: p.clientY - r.top };
  };
  const start = (e: any) => { e.preventDefault(); drawing.current = true; last.current = pos(e); };
  const move = (e: any) => {
    if (!drawing.current) return; e.preventDefault();
    const c = canvasRef.current!; const ctx = c.getContext("2d")!; const p = pos(e);
    ctx.beginPath(); ctx.moveTo(last.current!.x, last.current!.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last.current = p; if (!hasInk) setHasInk(true);
  };
  const end = () => { if (!drawing.current) return; drawing.current = false; last.current = null; onChange(canvasRef.current!.toDataURL("image/png")); };
  const clear = () => { const c = canvasRef.current!; const ctx = c.getContext("2d")!; ctx.clearRect(0, 0, c.width, c.height); setHasInk(false); onChange(""); };
  const upload = (f: File) => {
    if (!f.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => { const url = reader.result as string; const img = new Image(); img.onload = () => { const c = canvasRef.current!; const ctx = c.getContext("2d")!; const w = c.clientWidth, h = height; ctx.clearRect(0, 0, w, h); const s = Math.min(w / img.width, h / img.height); const dw = img.width * s, dh = img.height * s; ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh); setHasInk(true); onChange(c.toDataURL("image/png")); }; img.src = url; };
    reader.readAsDataURL(f);
  };

  return (
    <div>
      <div className="relative border-2 border-dashed border-slate-300 rounded-xl bg-white overflow-hidden touch-none">
        {!hasInk && <div className="absolute inset-0 flex items-center justify-center text-slate-300 text-sm font-bold pointer-events-none select-none">✍️ {label}</div>}
        <canvas ref={canvasRef} style={{ width: "100%", height }} onMouseDown={start} onMouseMove={move} onMouseUp={end} onMouseLeave={end} onTouchStart={start} onTouchMove={move} onTouchEnd={end} />
      </div>
      <div className="flex gap-2 mt-2">
        <button type="button" onClick={clear} className="text-xs font-bold bg-slate-100 px-3 py-1.5 rounded-lg">Clear</button>
        <button type="button" onClick={() => fileRef.current?.click()} className="text-xs font-bold bg-slate-100 px-3 py-1.5 rounded-lg">⬆ Upload signature image</button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.currentTarget.value = ""; }} />
        <span className="text-[11px] text-slate-400 self-center">{hasInk ? "✓ captured" : "draw with finger or mouse"}</span>
      </div>
    </div>
  );
}
