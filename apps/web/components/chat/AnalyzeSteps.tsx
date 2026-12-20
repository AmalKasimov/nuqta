"use client";
import { useEffect, useState } from "react";
import { cx, useReducedMotion, useT } from "@nuqta/ui-kit";
import { CardEnter, Pulse, SkeletonCard } from "@/components/motion";
import { CheckIcon } from "./icons";

const STEPS = ["chat.analyze.step1", "chat.analyze.step2", "chat.analyze.step3", "chat.analyze.step4"] as const;
const STEP_MS = 900;
/** Высота скелетона = высоте карточки шорт-листа на 390 (карта 176 + 4 строки), чтобы карточка встала без сдвига. */
export const RESULT_SKELETON_H = 520;

/**
 * S4 «анализирую»: шаги с галочками ведёт фронт по таймеру (события step в API нет).
 * Последний шаг крутится, пока не пришла карточка — тогда компонент снимается.
 */
export function AnalyzeSteps() {
  const t = useT();
  const reduced = useReducedMotion();
  const [done, setDone] = useState(0);
  useEffect(() => {
    if (done >= STEPS.length - 1) return;
    const id = setTimeout(() => setDone((d) => d + 1), STEP_MS);
    return () => clearTimeout(id);
  }, [done]);
  return (
    <div data-block="analyze" className="flex flex-col gap-4" aria-live="polite">
      <div className="flex items-center gap-3">
        <Pulse size={14} />
        <p className="text-[19px] font-medium">{t("chat.analyze.title")}</p>
      </div>
      <ul className="flex flex-col">
        {STEPS.map((k, i) => {
          const state = i < done ? "done" : i === done ? "active" : "wait";
          return (
            <CardEnter key={k} index={i}>
              <li className={cx("flex items-center gap-3 py-2.5", i > 0 && "border-t border-line", state === "wait" && "opacity-40")}>
                <span className="relative flex size-9 shrink-0 items-center justify-center rounded-row bg-accent-soft text-accent">
                  <span className={cx("absolute transition-[opacity,transform] duration-200 ease-out", state === "done" ? "scale-100 opacity-100" : "scale-75 opacity-0")}>
                    <CheckIcon />
                  </span>
                  {state === "active" && !reduced && <span className="nq-spin size-4 rounded-pill border-2 border-accent border-t-transparent" aria-hidden="true" />}
                </span>
                <span className="text-[16px]">
                  {t(k)}
                  {state === "done" && <span className="text-ink-2"> — {t("chat.analyze.done")}</span>}
                </span>
              </li>
            </CardEnter>
          );
        })}
      </ul>
      <SkeletonCard height={RESULT_SKELETON_H} />
    </div>
  );
}
