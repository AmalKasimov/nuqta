"use client";
import { useId, type ReactNode } from "react";
import { motion } from "motion/react";
import { cx } from "./cn";
import { spring } from "./motion";
import { useRovingSelect } from "./roving";
import { useReducedMotion } from "./useReducedMotion";

export interface SegmentedControlProps<T extends string> {
  /** icon рисуется слева от подписи цветом currentColor: у активного сегмента акцентом, у остальных приглушённо. */
  items: Array<{ value: T; label: string; icon?: ReactNode }>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  fullWidth?: boolean;
  /** dark — тёмная плашка (замер, аналитика); light — белая плашка с тенью (режим чата). */
  tone?: "dark" | "light";
  className?: string;
}

const THUMB = {
  dark: "bg-ink",
  light: "bg-surface shadow-[0_2px_8px_-2px_var(--color-bar)]",
} as const;

/** Две-четыре взаимоисключающие опции на серой подложке; плашка выбранной переезжает пружиной. */
export function SegmentedControl<T extends string>({ items, value, onChange, ariaLabel, fullWidth = true, tone = "dark", className }: SegmentedControlProps<T>) {
  const group = useId();
  const still = useReducedMotion();
  const nav = useRovingSelect(items.map((i) => i.value), value, onChange, "[role=radio]");
  const activeText = tone === "light" ? "text-ink" : "text-bg";

  return (
    <div
      ref={nav.ref}
      onKeyDown={nav.onKeyDown}
      role="radiogroup"
      aria-label={ariaLabel}
      className={cx("relative inline-flex rounded-pill bg-sunken p-1", fullWidth && "flex w-full", className)}
    >
      {items.map((seg) => {
        const on = seg.value === value;
        return (
          <button
            key={seg.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(seg.value)}
            className={cx(
              "relative h-10 min-w-0 flex-1 whitespace-nowrap rounded-pill font-medium transition-colors duration-150",
              // С иконкой шрифт на пиксель меньше, чтобы «Подобрать место» влезало в половину 375 px.
              seg.icon ? "px-2 text-[14px]" : "px-4 text-[15px]",
              on ? activeText : "text-ink-2 hover:text-ink",
            )}
          >
            {on ? (
              <motion.span layoutId={`${group}-thumb`} transition={still ? { duration: 0 } : spring.indicator} className={cx("absolute inset-0 rounded-pill", THUMB[tone])} />
            ) : null}
            <span className="relative inline-flex items-center justify-center gap-1">
              {seg.icon ? <SegmentIcon icon={seg.icon} active={on} /> : null}
              {seg.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Два слоя иконки (приглушённый и акцентный) со сменой прозрачности — так цвет меняется без перерисовки. */
function SegmentIcon({ icon, active }: { icon: ReactNode; active: boolean }) {
  const layer = "absolute inset-0 inline-flex transition-opacity duration-200 ease-[var(--ease-out)]";
  return (
    <span aria-hidden="true" className="relative inline-flex size-[18px] shrink-0">
      <span className={cx(layer, "text-ink-3", active ? "opacity-0" : "opacity-100")}>{icon}</span>
      <span className={cx(layer, "text-accent", active ? "opacity-100" : "opacity-0")}>{icon}</span>
    </span>
  );
}
