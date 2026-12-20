"use client";
import { motion } from "motion/react";
import { cx, press, useT } from "@nuqta/ui-kit";
import type { Card } from "@nuqta/contracts";
import { CardEnter } from "@/components/motion";
import { useChatActions } from "../ChatActions";
import { ScissorsIcon, optionIcon } from "../icons";

type Q = Extract<Card, { type: "question" }>;

/**
 * Вопрос интервью (S3): чипсы-ответы крупные, тап = action answer {slot, value}.
 * showHeading — если текст бота не совпал с вопросом карточки. Неактивный (прошлый) вопрос — без чипсов.
 */
export function QuestionCard({ card, active, showHeading, showStop }: { card: Q; active: boolean; showHeading: boolean; showStop: boolean }) {
  const t = useT();
  const { onAction, busy } = useChatActions();
  const withIcons = card.options.some((o) => optionIcon(card.slot, o.value, o.icon));
  const grid = card.options.length > 1;
  return (
    <div className="flex flex-col gap-4">
      {showHeading && <p className="text-[18px] font-medium leading-snug">{card.text}</p>}
      {active && card.options.length > 0 && (
        <div data-block="chips" className={cx("grid gap-2.5", grid ? "grid-cols-2" : "grid-cols-1")}>
          {card.options.map((o, i) => {
            // два ответа «other» (салон красоты, другое): у первого — ножницы
            const twin = o.value === "other" && card.options.slice(i + 1).some((x) => x.value === "other");
            const icon = twin ? <ScissorsIcon /> : optionIcon(card.slot, o.value, o.icon);
            return (
              <CardEnter key={`${o.value}-${i}`} index={i}>
                <motion.button
                  type="button"
                  disabled={busy}
                  onClick={() => onAction({ kind: "answer", payload: { slot: card.slot, value: o.value } }, o.label)}
                  className={cx(
                    "flex min-h-[52px] w-full items-center gap-2.5 rounded-row bg-surface px-4 py-3 text-left text-[15px] font-medium leading-snug",
                    "shadow-[0_0_0_1px_var(--color-line),0_1px_2px_color-mix(in_srgb,var(--color-ink)_4%,transparent)] transition-[background-color,box-shadow] duration-150 hover:bg-sunken hover:shadow-[0_0_0_1px_var(--color-bar)] disabled:opacity-60",
                  )}
                  {...press}
                >
                  {withIcons && <span className="flex size-5 shrink-0 items-center justify-center text-accent">{icon}</span>}
                  <span className="min-w-0">{o.label}</span>
                </motion.button>
              </CardEnter>
            );
          })}
        </div>
      )}
      {active && showStop && (
        <button
          type="button"
          disabled={busy}
          onClick={() => onAction({ kind: "show_results", payload: {} }, t("chat.stop"))}
          className="self-start rounded-pill bg-sunken px-4 py-2 text-[14px] font-medium text-ink-2 transition-colors duration-150 hover:bg-bar hover:text-ink active:scale-[0.97] disabled:opacity-60"
        >
          {t("chat.stop")}
        </button>
      )}
    </div>
  );
}
