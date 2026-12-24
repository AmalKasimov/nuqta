"use client";
// Столбики, которые растут при появлении и плавно меняют высоту при смене данных (будни ↔ выходные),
// без перемонтирования: высота = translateY полной колонки внутри обрезающей дорожки (только transform/opacity).
import { useRef, useState } from "react";
import { motion, useInView } from "motion/react";
import { cx, ease, useReducedMotion } from "@nuqta/ui-kit";

export interface BarsProps {
  values: (number | null)[];
  /** Общая шкала для нескольких наборов, чтобы переключение было честным. По умолчанию — максимум values. */
  max?: number;
  /** Выделенный столбик (коралл) и подсказка над ним. */
  highlight?: number | null;
  highlightLabel?: string;
  /** Подписи над каждым столбиком (например, доли). */
  topLabels?: string[];
  /** Подписи под столбиками. */
  labels?: string[];
  height: number;
  ariaLabel: string;
  /** Отступ между столбиками в px. */
  gap?: number;
  tone?: "soft" | "bar";
  /** Плотный вариант для экрана замера (S10): мельче подписи и подсказка, подписи часов все. */
  compact?: boolean;
}

const CHART_S = 0.5;
const SWITCH_S = 0.4;
const STEP_S = 0.018;

export function Bars({ values, max, highlight, highlightLabel, topLabels, labels, height, ariaLabel, gap = 4, tone = "soft", compact = false }: BarsProps) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.3 });
  const reduced = useReducedMotion();
  const [entered, setEntered] = useState(false);
  const top = Math.max(max ?? 0, ...values.map((v) => v ?? 0)) || 1;
  const n = values.length;
  const offset = (v: number | null) => `${(1 - Math.max(0, v ?? 0) / top) * 100}%`;
  const transition = (i: number) =>
    reduced ? { duration: 0 } : entered ? { duration: SWITCH_S, ease: ease.quart } : { duration: CHART_S, ease: ease.quart, delay: i * STEP_S };
  const tipAlign = (i: number) => (i < 2 ? "left-0" : i > n - 3 ? "right-0" : "left-1/2 -translate-x-1/2");

  return (
    <div ref={ref} role="img" aria-label={ariaLabel} className="w-full">
      <div className="flex items-end" style={{ height, gap }}>
        {values.map((v, i) => {
          const isHi = i === highlight;
          const y = inView ? offset(v) : "100%";
          return (
            <div key={i} className="relative h-full min-w-0 flex-1">
              <div className="absolute inset-0 overflow-hidden rounded-t-[8px]">
                <motion.div
                  className={cx("absolute inset-0 rounded-t-[8px]", tone === "soft" ? "bg-accent-soft" : "bg-bar")}
                  initial={{ y: "100%" }}
                  animate={{ y }}
                  transition={transition(i)}
                  // Ждём выделенный столбик, а не последний: у неполного дня последний пуст и не двигается.
                  onAnimationComplete={() => i === (highlight ?? n - 1) && inView && setEntered(true)}
                >
                  <motion.div
                    className="absolute inset-0 rounded-t-[8px] bg-accent"
                    initial={false}
                    animate={{ opacity: isHi ? 1 : 0 }}
                    transition={{ duration: reduced ? 0 : 0.2 }}
                  />
                </motion.div>
              </div>
              {/* Подписи едут вместе с верхом столбика. */}
              <motion.div className="pointer-events-none absolute inset-0" initial={{ y: "100%" }} animate={{ y }} transition={transition(i)}>
                {topLabels?.[i] && (
                  <span className={cx("absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap font-bold", compact ? "text-[12px] leading-4" : "text-[14px]")}>{topLabels[i]}</span>
                )}
                {highlightLabel && (
                  <motion.span
                    className={cx(
                      "absolute bottom-full whitespace-nowrap rounded-pill bg-ink text-bg",
                      compact ? "mb-1.5 px-2.5 py-0.5 text-[12px] leading-4" : "mb-2 px-3 py-1 text-[13px]",
                      tipAlign(i),
                    )}
                    initial={false}
                    animate={{ opacity: isHi && (entered || reduced) ? 1 : 0 }}
                    transition={{ duration: reduced ? 0 : 0.2 }}
                    aria-hidden={!isHi}
                  >
                    {highlightLabel}
                  </motion.span>
                )}
              </motion.div>
            </div>
          );
        })}
      </div>
      {labels && (
        <div className={cx("flex tabular-nums text-ink-2", compact ? "mt-1 text-[11px] leading-4" : "mt-2 text-[12px]")} style={{ gap }}>
          {labels.map((l, i) => (
            <span key={i} className="min-w-0 flex-1 whitespace-nowrap text-center [overflow-wrap:normal]">
              {i % (compact ? 1 : labelStep(labels.length)) === 0 ? l : null}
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
