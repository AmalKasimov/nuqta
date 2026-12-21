"use client";
// Две линии по часам (будни — коралл, выходные — приглушённая). Прорисовка слева направо при появлении, один раз.
import { useRef } from "react";
import { motion, useInView } from "motion/react";
import { ease, useReducedMotion } from "@nuqta/ui-kit";

export type LineSeries = { values: (number | null)[]; tone: "accent" | "muted"; label: string };

const W = 320;
const PAD = 8;

/** Гладкая кривая через точки (Catmull-Rom → Безье), разрывы на null. */
function paths(values: (number | null)[], max: number, h: number): string {
  const n = values.length;
  const pt = (i: number) => [(i / Math.max(1, n - 1)) * W, PAD + (1 - (values[i] ?? 0) / max) * (h - PAD * 2)] as const;
  // Сглаживание не уводит кривую ниже нуля и выше максимума.
  const inside = (y: number) => Math.min(h - PAD, Math.max(PAD, y));
  const segs: number[][] = [];
  let cur: number[] = [];
  values.forEach((v, i) => {
    if (v === null) {
      if (cur.length) segs.push(cur);
      cur = [];
    } else cur.push(i);
  });
  if (cur.length) segs.push(cur);
  return segs
    .map((idx) =>
      idx
        .map((i, k) => {
          const [x, y] = pt(i);
          if (k === 0) return `M${x.toFixed(1)} ${y.toFixed(1)}`;
          const [x0, y0] = pt(idx[Math.max(0, k - 2)]!);
          const [x1, y1] = pt(idx[k - 1]!);
          const [x3, y3] = pt(idx[Math.min(idx.length - 1, k + 1)]!);
          const c1x = x1 + (x - x0) / 6, c1y = inside(y1 + (y - y0) / 6);
          const c2x = x - (x3 - x1) / 6, c2y = inside(y - (y3 - y1) / 6);
          return `C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
        })
        .join(" "),
    )
    .join(" ");
}

export function LineChart({ series, xLabels, height, ariaLabel }: { series: LineSeries[]; xLabels: { index: number; text: string }[]; height: number; ariaLabel: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.3 });
  const reduced = useReducedMotion();
  const max = Math.max(1, ...series.flatMap((s) => s.values.map((v) => v ?? 0))) * 1.08;
  const n = Math.max(1, ...series.map((s) => s.values.length));
  return (
    <div ref={ref} role="img" aria-label={ariaLabel}>
      <div className="relative" style={{ height }}>
        {[0, 1, 2, 3].map((k) => (
          <div key={k} className="absolute inset-x-0 border-t border-line" style={{ top: `${(k / 4) * 100}%` }} />
        ))}
        <div className="absolute inset-x-0 bottom-0 border-t border-line" />
        <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="absolute inset-0 block size-full overflow-visible">
          {series.map((s, si) => (
            <motion.path
              key={si}
              d={paths(s.values, max, height)}
              fill="none"
              stroke={s.tone === "accent" ? "var(--color-accent)" : "var(--color-ink-3)"}
              strokeWidth={s.tone === "accent" ? 3 : 2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              initial={{ pathLength: reduced ? 1 : 0, opacity: reduced ? 0 : 1 }}
              animate={inView ? { pathLength: 1, opacity: 1 } : undefined}
              transition={{ duration: reduced ? 0 : 0.55, ease: ease.quart, delay: reduced ? 0 : si * 0.08 }}
            />
          ))}
        </svg>
      </div>
      <div className="relative mt-1.5 h-4 text-[12px] leading-4 text-ink-2">
        {xLabels.map(({ index, text }) => {
          const left = (index / Math.max(1, n - 1)) * 100;
          const align = left <= 0 ? "" : left >= 100 ? "-translate-x-full" : "-translate-x-1/2";
          return (
            <span key={index} className={`absolute top-0 ${align}`} style={{ left: `${left}%` }}>
              {text}
            </span>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap justify-center gap-x-6 gap-y-1 text-[14px] leading-5 text-ink-2">
        {series.map((s, si) => (
          <span key={si} className="inline-flex items-center gap-2">
            <span className={`h-1 w-6 rounded-pill ${s.tone === "accent" ? "bg-accent" : "bg-ink-3"}`} />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}
