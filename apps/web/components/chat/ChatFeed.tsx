"use client";
import { forwardRef, useRef } from "react";
import { Badge, cx, useT } from "@nuqta/ui-kit";
import { CardEnter, Pulse, StreamText } from "@/components/motion";
import { AnalyzeSteps } from "./AnalyzeSteps";
import { ErrorRow } from "./ErrorRow";
import { CardView } from "./cards/CardView";
import type { ChatMsg } from "./types";

export type ChatFeedProps = {
  messages: ChatMsg[];
  /** Ждём результат анализа (S4) — у последнего сообщения бота шаги вместо «печатает». */
  analyzing?: boolean;
  /** Фаза интервью: под активным вопросом «Хватит, покажи». */
  collecting?: boolean;
  onRetry: () => void;
  /** Живой ответ принёс крупную карточку — экран показывает её начало. */
  onReveal?: (el: HTMLElement) => void;
  /** Отступ сверху при показе карточки (высота липкой шапки). */
  revealOffsetClass?: string;
  /** Чат места (S8): ответ с графиком — карточка сверху, текст под ней (как на рефе). */
  cardsFirst?: boolean;
};

const BIG = new Set(["shortlist", "place", "measure_result", "measure_offer", "passport", "business_profile"]);

/** Лента: пузыри пользователя справа, бот — текст StreamText с кареткой и карточки (CardEnter). */
export const ChatFeed = forwardRef<HTMLDivElement, ChatFeedProps>(function ChatFeed({ messages, analyzing, collecting, onRetry, onReveal, revealOffsetClass = "scroll-mt-36", cardsFirst = false }, ref) {
  const t = useT();
  const lastBot = [...messages].reverse().find((m) => m.role === "bot")?.id;
  return (
    <div ref={ref} className="flex flex-col gap-5" aria-live="polite" aria-busy={messages.some((m) => m.streaming)}>
      {messages.map((m) =>
        m.role === "user" ? (
          <CardEnter key={m.id} className="flex justify-end" appear={!!m.live}>
            {m.image ? (
              <figure data-block="user-photo" className="flex max-w-[60%] flex-col items-end gap-1.5">
                <img src={m.image} alt={m.text} className="max-h-64 w-auto rounded-card rounded-br-[8px] object-cover" />
                <figcaption className="text-[14px] text-ink-2">{m.text}</figcaption>
              </figure>
            ) : (
              <p data-block="user-msg" className="max-w-[60%] whitespace-pre-wrap rounded-card rounded-br-[8px] bg-accent-soft px-5 py-2.5 text-[17px] leading-[1.25]">{m.text}</p>
            )}
          </CardEnter>
        ) : (
          <BotMessage key={m.id} m={m} last={m.id === lastBot} analyzing={!!analyzing && m.id === lastBot} collecting={!!collecting} onRetry={onRetry} demoLabel={t("chat.demo")} onReveal={onReveal} revealClass={revealOffsetClass} cardsFirst={cardsFirst} />
        ),
      )}
    </div>
  );
});

function BotMessage({ m, last, analyzing, collecting, onRetry, demoLabel, onReveal, revealClass, cardsFirst }: { m: ChatMsg; last: boolean; analyzing: boolean; collecting: boolean; onRetry: () => void; demoLabel: string; onReveal?: (el: HTMLElement) => void; revealClass: string; cardsFirst: boolean }) {
  const t = useT();
  const revealed = useRef(false);
  const firstBig = m.cards.find((c) => BIG.has(c.type))?.id;
  const live = !!m.live;
  const hasResult = m.cards.some((c) => c.type !== "question" && c.type !== "parsed");
  const waiting = !!m.streaming && !m.text && m.cards.length === 0 && !analyzing;
  const text = (
    <>
      {m.text && (
        <div data-block={m.big ? "question" : "bot-text"} className={cx("flex items-start gap-3", !m.big ? "max-w-[89%] text-[17px] leading-[1.45]" : last ? "text-[24px] font-semibold leading-[1.2] tracking-[-0.015em]" : "text-[17px] font-medium leading-[1.4] text-ink-2")}>
          {m.big && <Pulse size={last ? 12 : 8} pulse={!!m.streaming} className={cx("shrink-0", last ? "mt-[0.45em]" : "mt-[0.55em] opacity-50")} />}
          <StreamText mode="stream" text={m.text} streaming={!!m.streaming && m.cards.length === 0} className="min-w-0 flex-1" />
        </div>
      )}
    </>
  );
  const cards = (
    <>
      {m.cards.map((c, i) => (
        <CardEnter key={c.id} index={i} appear={live}>
          <div
            data-block={`card-${c.type}`}
            className={revealClass}
            ref={(el) => {
              if (el && live && onReveal && c.id === firstBig && !revealed.current) {
                revealed.current = true;
                onReveal(el);
              }
            }}
          >
            <CardView card={c} active={last} botText={m.text} showStop={collecting} />
          </div>
        </CardEnter>
      ))}
    </>
  );
  // Карточка с графиком в чате места идёт перед текстом (реф S8); вопросы и прочее — как обычно.
  const cardFirst = cardsFirst && m.cards.some((c) => c.type === "measure_result");
  return (
    <div className="flex flex-col gap-4">
      {waiting && (
        <div className="flex h-7 items-center gap-2" aria-label={t("chat.typing")}>
          <Pulse size={12} />
        </div>
      )}
      {cardFirst ? cards : text}
      {cardFirst ? text : cards}
      {analyzing && m.streaming && !hasResult && <AnalyzeSteps onShow={live ? onReveal : undefined} className={revealClass} />}
      {m.error && <ErrorRow error={m.error} onRetry={onRetry} />}
      {last && m.scripted && !m.streaming && (
        <Badge variant="neutral" className="self-start">
          {demoLabel}
        </Badge>
      )}
    </div>
  );
}
