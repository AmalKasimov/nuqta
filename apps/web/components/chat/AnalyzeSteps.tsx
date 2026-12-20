"use client";
import { useEffect, useRef, useState } from "react";
import { cx, useReducedMotion, useT } from "@nuqta/ui-kit";
import { CardEnter, Pulse, SkeletonCard } from "@/components/motion";
import { CheckIcon } from "./icons";

/** Три шага, как на рефе S4: население → конкуренты → оценка. */
const STEPS = ["chat.analyze.step1", "chat.analyze.step2", "chat.analyze.step3"] as const;
const STEP_MS = 900;
/**
 * Высота скелетона = высоте итоговой карточки на 390 (README рефов: «скелетон той же высоты, что карточка»).
 * Шорт-лист и карточка места на демо-данных обе ≈ 890 px; карточка встаёт на место скелетона без сдвига ленты.
 */
export const RESULT_SKELETON_H = 890;

/**
 * S4 «анализирую»: шаги с галочками ведёт фронт по таймеру (события step в API нет).
 * Последний шаг крутится, пока не пришла карточка — тогда компонент снимается.
 */
export function AnalyzeSteps({ onShow, className }: { onShow?: (el: HTMLElement) => void; className?: string } = {}) {
  const t = useT();
  // Лента держит низ, а низ — это конец скелетона 890 px: шаги уезжали за верх экрана (QA 20.12).
  // При появлении показываем начало блока (под шапкой) и отпускаем низ — тот же путь, что у крупной карточки.
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current || !box.current || !onShow) return;
    shown.current = true;
    onShow(box.current);
  }, [onShow]);
  const reduced = useReducedMotion();
  const [done, setDone] = useState(0);
  useEffect(() => {
    if (done >= STEPS.length - 1) return;
    const id = setTimeout(() => setDone((d) => d + 1), STEP_MS);
    return () => clearTimeout(id);
  }, [done]);
  return (
    <div ref={box} data-block="analyze" className={cx("flex flex-col gap-3", className)} aria-live="polite">
      <div className="flex items-center gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-pill bg-accent-soft">
          <Pulse size={16} />
        </span>
        <p className="text-[19px] font-semibold">{t("chat.analyze.title")}</p>
      </div>
      <ul className="flex flex-col">
        {STEPS.map((k, i) => {
          const state = i < done ? "done" : i === done ? "active" : "wait";
          return (
            <CardEnter key={k} index={i}>
              <li className={cx("flex items-center gap-4 py-1.5 pl-1", state === "wait" && "opacity-40")}>
                <span className="relative flex size-10 shrink-0 items-center justify-center rounded-row bg-accent-soft text-accent">
                  <span className={cx("absolute transition-[opacity,transform] duration-200 ease-out", state === "done" ? "scale-100 opacity-100" : "scale-75 opacity-0")}>
                    <CheckIcon />
                  </span>
                  {state === "active" && !reduced && <span className="nq-spin size-4 rounded-pill border-2 border-accent border-t-transparent" aria-hidden="true" />}
                </span>
                <span className={cx("flex min-h-10 flex-1 items-center self-stretch text-[17px] font-medium", i > 0 && "-mt-1.5 border-t border-line pt-1.5")}>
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
