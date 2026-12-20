"use client";
import { motion } from "motion/react";
import { cx } from "./cn";
import { press } from "./motion";
import type { MotionButtonBase } from "./pressable";

export interface ChipProps extends MotionButtonBase {
  label: string;
  /** Счётчик справа; null — ещё грузится (показываем «—»). */
  count?: number | null;
  selected?: boolean;
}

/** Пилюля для фильтра или быстрого ответа. Выбранная — тёмная; коралловый цвет оставлен главной кнопке. */
export function Chip({ label, count, selected = false, role, type = "button", className, ...native }: ChipProps) {
  // Внутри radiogroup состояние передаёт aria-checked, отдельная кнопка — aria-pressed.
  const state = role === "radio" ? { "aria-checked": selected } : role ? {} : { "aria-pressed": selected };
  const look = selected ? "bg-ink text-bg" : "bg-sunken text-ink hover:bg-line";
  return (
    <motion.button
      {...press}
      {...native}
      {...state}
      role={role}
      type={type}
      className={cx("inline-flex h-10 shrink-0 select-none items-center gap-1.5 whitespace-nowrap rounded-pill px-4 text-[15px] transition-colors duration-150", look, className)}
    >
      {label}
      {count === undefined ? null : <span className={cx("tabular-nums", selected ? "text-bg/70" : "text-ink-3")}>{count ?? "—"}</span>}
    </motion.button>
  );
}
