"use client";
import { useRef } from "react";
import { motion, useInView } from "motion/react";
import { cx, ease, useReducedMotion, useT } from "@nuqta/ui-kit";

/**
 * Полоска «label · оценка N из 100». Растёт слева один раз при появлении (scaleX, 500 мс, ease-out quart),
 * при смене значения плавно переходит к новому (без перерисовки с нуля).
 */
export function ScoreBar({ label, value, index = 0, strong = false, dense = false }: { label: string; value: number; index?: number; strong?: boolean; dense?: boolean }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const reduced = useReducedMotion();
  const frac = Math.max(0, Math.min(1, value / 100));
  return (
    <div ref={ref} className={cx("flex flex-col", dense ? "gap-1.5 py-1.5" : "gap-2 py-2")}>
      <div className="flex items-baseline justify-between gap-3">
        <span className={cx("min-w-0 [hyphens:auto] [overflow-wrap:break-word]", dense ? "text-[15px]" : "text-[16px]", strong ? "font-medium" : "text-ink")}>{label}</span>
        <span className="shrink-0 text-[14px] tabular-nums text-ink-2">{t("place.scoreShort", { n: Math.round(value) })}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-pill bg-sunken">
        <motion.div
          className="h-full w-full origin-left rounded-pill bg-accent"
          initial={{ scaleX: reduced ? frac : 0 }}
          animate={{ scaleX: inView || reduced ? frac : 0 }}
          transition={{ duration: reduced ? 0 : 0.5, ease: ease.quart, delay: reduced ? 0 : index * 0.035 }}
        />
      </div>
    </div>
  );
}
