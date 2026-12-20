"use client";
import { createContext, useContext, type ReactNode } from "react";
import { motion } from "motion/react";
import { STAGGER_MS, dur, ease, useReducedMotion } from "@nuqta/ui-kit";

/** Родитель: null — верхний уровень; "enter" — входит (вложенным второй сдвиг не нужен); "still" — без входа, и вложенные тоже. */
const Parent = createContext<"enter" | "still" | null>(null);
/** Длинный список не тянет вход: после шестого элемента шаг не растёт. */
const MAX_STAGGER = 6;

/**
 * Вход карточки (docs/10 §A.3): opacity 0→1 + translateY 8→0, 240 мс ease-out, без scale и перелёта.
 * Сдвиг идёт по сильной ease-out кривой, прозрачность — по мягкой, чтобы карточка не «вспыхивала» в первые кадры.
 * Вложенные (чипсы, строки списка) — только 4 px и шаг 35 мс; `appear={false}` — без входа (история, повторный рендер).
 * prefers-reduced-motion — сразу на месте.
 */
export function CardEnter({ children, index = 0, step = STAGGER_MS, className, appear = true }: { children: ReactNode; index?: number; step?: number; className?: string; appear?: boolean }) {
  const reduced = useReducedMotion();
  const parent = useContext(Parent);
  const nested = parent !== null;
  const still = reduced || !appear || parent === "still";
  const delay = (Math.min(index, MAX_STAGGER) * step) / 1000 + (nested ? dur.enter * 0.25 : 0);
  return (
    <Parent.Provider value={still ? "still" : "enter"}>
      <motion.div
        className={className}
        initial={still ? false : { opacity: 0, y: nested ? 4 : 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{
          y: { duration: dur.enter, ease: ease.out, delay },
          opacity: { duration: dur.enter * 0.8, ease: ease.fade, delay },
        }}
      >
        {children}
      </motion.div>
    </Parent.Provider>
  );
}
