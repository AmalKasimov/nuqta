"use client";
import { useRef } from "react";
import { motion, useInView } from "motion/react";
import { ease, useReducedMotion } from "@nuqta/ui-kit";

export interface AnimatedBarsProps {
  values: number[];
  labels?: string[];
  /** Индекс пика (коралл); по умолчанию максимум. */
  peak?: number;
  /** Подпись над пиком, появляется после роста. */
  peakLabel?: string;
  height?: number;
  ariaLabel: string;
  /** Подпись под каждым столбиком (компактный график чата места, часы 7–23). По умолчанию прореживаются. */
  everyLabel?: boolean;
  /** Цвет обычных столбиков: серый (по умолчанию) или мягкий коралл, как на рефе S8. */
  tone?: "neutral" | "accent";
}

/** Столбики растут снизу один раз при появлении: 500 мс, ease-out quart, шаг 18 мс; подсказка пика после графика. */
export function AnimatedBars({ values, labels, peak, peakLabel, height = 140, ariaLabel, everyLabel = false, tone = "neutral" }: AnimatedBarsProps) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const reduced = useReducedMotion();
  const max = Math.max(...values, 1);
  const peakIdx = peak ?? values.indexOf(Math.max(...values));
  const barDur = 0.5;
  const step = 0.018;
  const peakDelay = reduced ? 0 : barDur + values.length * step;
  return (
    <div ref={ref} role="img" aria-label={ariaLabel} className="w-full">
      <div className="flex items-end gap-1" style={{ height }}>
        {values.map((v, i) => {
          const isPeak = i === peakIdx;
          return (
            <div key={i} className="relative flex h-full min-w-0 flex-1 items-end">
              {isPeak && peakLabel && (
                <motion.span
                  initial={{ opacity: 0 }}
                  animate={{ opacity: inView ? 1 : 0 }}
                  transition={{ duration: reduced ? 0 : 0.2, delay: peakDelay }}
                  className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-pill bg-ink px-2 py-0.5 text-[12px] text-bg"
                  style={{ bottom: `calc(${(v / max) * 100}% + 6px)` }}
                >
                  {peakLabel}
                </motion.span>
              )}
              <motion.div
                className={`w-full origin-bottom rounded-t-[6px] ${isPeak ? "bg-accent" : tone === "accent" ? "bg-accent-soft" : "bg-bar"}`}
                style={{ height: `${Math.max(2, (v / max) * 100)}%` }}
                initial={{ scaleY: reduced ? 1 : 0, opacity: reduced ? 0 : 1 }}
                animate={inView ? { scaleY: 1, opacity: 1 } : undefined}
                transition={{ duration: reduced ? 0 : barDur, ease: ease.quart, delay: reduced ? 0 : i * step }}
              />
            </div>
          );
        })}
      </div>
      {labels && (
        <div className={`mt-1.5 flex gap-1 text-ink-2 tabular-nums ${everyLabel ? "text-[11px]" : "text-[12px]"}`}>
          {labels.map((l, i) => (
            <span key={i} className="min-w-0 flex-1 text-center">
              {everyLabel || i % labelStep(labels.length) === 0 ? l : null}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Подписи оси не налезают друг на друга: при длинном ряду (часы 7–23) — каждая 2-я или 3-я. */
function labelStep(n: number): number {
  return n > 12 ? 3 : n > 8 ? 2 : 1;
}
