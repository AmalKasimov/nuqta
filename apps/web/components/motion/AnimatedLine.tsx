"use client";
import { useId, useRef } from "react";
import { motion, useInView } from "motion/react";
import { ease, useReducedMotion } from "@nuqta/ui-kit";

export interface AnimatedLineProps {
  values: number[];
  height?: number;
  ariaLabel: string;
}

const W = 320;
/** Линия прорисовывается слева направо один раз (550 мс, ease-out quart), заливка проявляется после. */
export function AnimatedLine({ values, height = 120, ariaLabel }: AnimatedLineProps) {
  const ref = useRef<SVGSVGElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const reduced = useReducedMotion();
  const gid = useId();
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const pad = 6;
  const pts = values.map((v, i) => [(i / Math.max(1, values.length - 1)) * W, pad + (1 - (v - min) / Math.max(1e-6, max - min)) * (height - pad * 2)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${line} L${W} ${height} L0 ${height} Z`;
  return (
    <svg ref={ref} role="img" aria-label={ariaLabel} viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="block w-full" style={{ height }}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--color-accent)" stopOpacity="0.22" />
          <stop offset="1" stopColor="var(--color-accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <motion.path
        d={area}
        fill={`url(#${gid})`}
        initial={{ opacity: 0 }}
        animate={{ opacity: inView ? 1 : 0 }}
        transition={{ duration: reduced ? 0 : 0.3, delay: reduced ? 0 : 0.45 }}
      />
      <motion.path
        d={line}
        fill="none"
        stroke="var(--color-accent)"
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        initial={{ pathLength: reduced ? 1 : 0, opacity: reduced ? 0 : 1 }}
        animate={inView ? { pathLength: 1, opacity: 1 } : undefined}
        transition={{ duration: reduced ? 0 : 0.55, ease: ease.quart }}
      />
    </svg>
  );
}
