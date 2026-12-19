"use client";
import type { ReactNode } from "react";
import { motion } from "motion/react";
import { STAGGER_MS, dur, ease, useReducedMotion } from "@nuqta/ui-kit";

/** Вход карточки: opacity 0→1 + translateY 8→0, 220 мс ease-out; index даёт шаг 35 мс. Не из scale(0). */
export function CardEnter({ children, index = 0, step = STAGGER_MS, className }: { children: ReactNode; index?: number; step?: number; className?: string }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : dur.enter, ease: ease.out, delay: reduced ? 0 : (index * step) / 1000 }}
    >
      {children}
    </motion.div>
  );
}
