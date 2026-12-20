"use client";
import { motion } from "motion/react";
import { Button, cx, press, useT } from "@nuqta/ui-kit";
import type { Card } from "@nuqta/contracts";
import { CardEnter } from "@/components/motion";
import { useChatActions } from "../ChatActions";
import { factValue } from "../format";
import { CameraIcon, ChevronIcon } from "../icons";
import { CardShell } from "./Shell";

type O = Extract<Card, { type: "measure_offer" }>;

/** Предложение замера: сроки, что даёт, цена (Fact из API). Тап = order_measure {placeId, days}. */
export function MeasureOfferCard({ card }: { card: O }) {
  const t = useT();
  const { onAction, busy } = useChatActions();
  return (
    <CardShell label={t("chat.offer.title")} className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-row bg-accent-soft text-accent">
          <CameraIcon />
        </span>
        <p className="text-[20px] font-bold leading-tight">{t("chat.offer.title")}</p>
      </div>
      {card.pitch && card.pitch.length > 0 && (
        <ul className="flex flex-col gap-1 text-[15px] leading-snug text-ink-2">
          {card.pitch.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
      <ul className="flex flex-col gap-2">
        {card.options.map((o, i) => (
          <CardEnter key={o.days} index={i + 1}>
            <li>
              <motion.button
                type="button"
                disabled={busy}
                aria-label={t("chat.offer.choose", { label: o.label })}
                onClick={() => onAction({ kind: "order_measure", payload: card.measurementId ? { placeId: card.placeId, measurementId: card.measurementId, extendToDays: o.days } : { placeId: card.placeId, days: o.days } }, o.label)}
                className={cx("flex w-full items-center gap-3 rounded-row px-4 py-3 text-left transition-colors duration-150 disabled:opacity-60", o.recommended ? "bg-accent-soft ring-1 ring-accent hover:bg-accent-soft" : "bg-sunken hover:bg-line")}
                {...press}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  {o.recommended && (
                    <span className="mb-1 self-start whitespace-nowrap rounded-pill bg-accent px-2 py-0.5 text-[12px] font-medium text-on-accent">★ {t("chat.offer.recommended")}</span>
                  )}
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="text-[16px] font-medium">{o.label}</span>
                    <span className="shrink-0 whitespace-nowrap text-[17px] font-bold tabular-nums">{factValue(o.price)}</span>
                  </span>
                  <span className="text-[14px] leading-snug text-ink-2">{o.gives}</span>
                </span>
                <ChevronIcon className="shrink-0 text-ink-3" />
              </motion.button>
            </li>
          </CardEnter>
        ))}
      </ul>
      {!card.measurementId && <Button variant="ghost" onClick={() => onAction({ kind: "order_measure", payload: { placeId: card.placeId, open: true } })} className="self-center underline underline-offset-4">
        {t("chat.offer.order")}
      </Button>}
    </CardShell>
  );
}
