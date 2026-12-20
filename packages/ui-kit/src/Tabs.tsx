"use client";
import { useId } from "react";
import { motion } from "motion/react";
import { cx } from "./cn";
import { spring } from "./motion";
import { useRovingSelect } from "./roving";
import { useReducedMotion } from "./useReducedMotion";

export interface TabsProps<T extends string> {
  items: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}

/** Текстовые табы с подчёркиванием, которое переезжает к активному. */
export function Tabs<T extends string>({ items, value, onChange, ariaLabel, className }: TabsProps<T>) {
  const group = useId();
  const still = useReducedMotion();
  const nav = useRovingSelect(items.map((i) => i.value), value, onChange, "[role=tab]");
  return (
    <div ref={nav.ref} onKeyDown={nav.onKeyDown} role="tablist" aria-label={ariaLabel} className={cx("nq-hscroll flex gap-6 border-b border-line", className)}>
      {items.map((tab) => {
        const on = tab.value === value;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(tab.value)}
            className={cx("relative h-11 whitespace-nowrap text-[16px] transition-colors duration-150", on ? "font-medium text-ink" : "text-ink-3 hover:text-ink-2")}
          >
            {tab.label}
            {on ? (
              <motion.span
                layoutId={`${group}-underline`}
                transition={still ? { duration: 0 } : spring.indicator}
                className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-ink"
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
