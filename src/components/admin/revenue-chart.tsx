"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatMnt } from "@/lib/format";
import { mn } from "@/lib/i18n/mn";
import { cn } from "@/lib/utils";

type Point = { day: string; revenue: number; orders: number };

const H = 240;
const PAD = { top: 16, right: 16, bottom: 28, left: 64 };
const t = mn.admin.dashboard;

/** "1.2 сая" style axis labels (full values live in the tooltip and table). */
function shortMnt(v: number) {
  if (v >= 1_000_000) return `${(v / 1_000_000).toLocaleString("mn-MN", { maximumFractionDigits: 1 })} сая`;
  if (v >= 1_000) return `${Math.round(v / 1_000)} мян`;
  return String(v);
}

function niceMax(v: number) {
  if (v <= 0) return 100_000;
  const pow = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / pow / 2) * 2 * pow;
}

const dayLabel = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

/** Single-series area chart: one hue, 2px line, recessive grid, crosshair + tooltip, table view. */
export function RevenueChart({ data }: { data: Point[] }) {
  const [range, setRange] = useState<30 | 90>(30);
  const [hover, setHover] = useState<number | null>(null);
  const [width, setWidth] = useState(720);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.round(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const points = useMemo(() => data.slice(-range), [data, range]);
  const max = niceMax(Math.max(...points.map((p) => p.revenue)));
  const innerW = width - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (points.length <= 1 ? 0 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - (v / max) * innerH;

  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.revenue).toFixed(1)}`).join("");
  const area = `${line}L${x(points.length - 1).toFixed(1)},${y(0)}L${x(0).toFixed(1)},${y(0)}Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const labelEvery = range === 30 ? 7 : 15;

  const onMove = (e: React.PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const rel = (e.clientX - box.left) / box.width;
    setHover(Math.min(points.length - 1, Math.max(0, Math.round(rel * (points.length - 1)))));
  };
  const h = hover !== null ? points[hover] : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-sans text-base font-medium">{t.chart}</h2>
        <div className="flex rounded-full border p-0.5 text-xs" role="group">
          {([30, 90] as const).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={cn("rounded-full px-3 py-1", range === r && "bg-foreground text-background")}
            >
              {r === 30 ? t.range30 : t.range90}
            </button>
          ))}
        </div>
      </div>

      <div ref={ref} className="relative">
        <svg width={width} height={H} role="img" aria-label={t.chart} className="block overflow-visible">
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} className="stroke-border" strokeWidth={1} />
              <text x={PAD.left - 8} y={y(v)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
                {shortMnt(v)}
              </text>
            </g>
          ))}
          {points.map((p, i) =>
            i % labelEvery === 0 || i === points.length - 1 ? (
              <text key={p.day} x={x(i)} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[11px] tabular-nums">
                {dayLabel(p.day)}
              </text>
            ) : null,
          )}
          <path d={area} className="fill-caramel/15" />
          <path d={line} fill="none" className="stroke-caramel" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {h && (
            <g pointerEvents="none">
              <line x1={x(hover!)} x2={x(hover!)} y1={PAD.top} y2={PAD.top + innerH} className="stroke-foreground/40" strokeWidth={1} />
              <circle cx={x(hover!)} cy={y(h.revenue)} r={4.5} className="fill-caramel stroke-card" strokeWidth={2} />
            </g>
          )}
          <rect
            x={PAD.left}
            y={PAD.top}
            width={innerW}
            height={innerH}
            fill="transparent"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
        {h && (
          <div
            className="pointer-events-none absolute top-2 z-10 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md"
            style={{ left: Math.min(Math.max(x(hover!) - 70, 0), width - 150) }}
          >
            <p className="text-muted-foreground">{h.day}</p>
            <p className="font-medium tabular-nums">{formatMnt(h.revenue)}</p>
            <p className="text-muted-foreground">{t.ordersCount(h.orders)}</p>
          </div>
        )}
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">{t.table}</summary>
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="text-muted-foreground">
                <th className="py-1 font-normal">{t.day}</th>
                <th className="py-1 text-right font-normal">{t.revenue}</th>
                <th className="py-1 text-right font-normal">{t.orders}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.day} className="border-t">
                  <td className="py-1">{p.day}</td>
                  <td className="py-1 text-right">{formatMnt(p.revenue)}</td>
                  <td className="py-1 text-right">{p.orders}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
