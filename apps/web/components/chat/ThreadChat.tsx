"use client";
// S8: чат места. Тред threadId, контекст {placeId, measurementId?, format?} из query уходит с первым сообщением (docs/09).
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Chip, IconButton, Skeleton, cx, useT, useToast } from "@nuqta/ui-kit";
import type { CardAction, ChatContext, ChatSlotsEvent, Format, MeasurementDetail, PlaceDetail, Slots } from "@nuqta/contracts";
import { initialThreadSlots, saveThreadSlots } from "@/lib/chat/threadSlots";
import { Composer, Glow } from "@/components/shell";
import { BackIcon } from "@/components/icons";
import { NuqtaApiError } from "@/lib/api";
import { useApi } from "@/lib/app/ApiProvider";
import { useBack } from "@/lib/app/back";
import { routes } from "@/lib/app/routes";
import { usePlaceLabels } from "@/components/place/usePlaceLabels";
import { ChatActionsProvider } from "./ChatActions";
import { ChatDock } from "./ChatDock";
import { ChatFeed } from "./ChatFeed";
import { ErrorRow } from "./ErrorRow";
import { PlaceSummary } from "./PlaceSummary";
import { measurementDay } from "@/components/measure/stats";
import { actionHref, withFormat } from "./navigate";
import { useAutoScroll } from "./useAutoScroll";
import { useChat } from "./useChat";
import type { ChatError } from "./types";

const QUESTIONS = ["chat.thread.q1", "chat.thread.q2", "chat.thread.q3", "chat.thread.q4"] as const;
type Head = { title: string; sub?: string; status?: string; from?: string; days?: number };

export function ThreadChat({ threadId, placeId: qPlace, measurementId: qMeasure, format: qFormat }: { threadId: string; placeId?: string; measurementId?: string; format?: Format }) {
  const t = useT();
  const api = useApi();
  const router = useRouter();
  const toast = useToast();
  const [ctx, setCtx] = useState<ChatContext | undefined>(qPlace ? { placeId: qPlace, ...(qMeasure ? { measurementId: qMeasure } : {}), ...(qFormat ? { format: qFormat } : {}) } : undefined);
  const [head, setHead] = useState<Head | null>(null);
  const [load, setLoad] = useState<"loading" | "ready" | "missing" | ChatError>("loading");
  const [focused, setFocused] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [summary, setSummary] = useState<{ place: PlaceDetail; measurement: MeasurementDetail | null; format?: Format } | null>(null);

  // Слоты треда (формат, профиль бизнеса) ходят туда-обратно с каждым сообщением: сервер без состояния (аудит #4).
  const slotsRef = useRef<Slots>({});
  const storage = () => (typeof window !== "undefined" ? window.sessionStorage : null);
  useEffect(() => {
    slotsRef.current = initialThreadSlots(threadId, qFormat, storage());
  }, [threadId, qFormat]);
  const onSlots = useCallback((e: ChatSlotsEvent) => {
    slotsRef.current = e.slots;
    saveThreadSlots(threadId, e.slots, storage());
  }, [threadId]);
  const chat = useChat({ threadId, getContext: () => ctx, getSlots: () => slotsRef.current, onSlots });
  const { messages, setMessages, pending, send, retry } = chat;
  const { ref: feedRef, toBottom, reveal } = useAutoScroll<HTMLDivElement>();

  // История треда + заголовок (тред из списка или место из query) + статус замера.
  useEffect(() => {
    let alive = true;
    setLoad("loading");
    (async () => {
      try {
        // место и замер из query грузятся сразу, вместе с историей (без цепочки запросов)
        const early = qPlace ? api.place(qPlace, qFormat).catch(() => null) : null;
        const earlyMeas = qMeasure ? api.measurement(qMeasure).catch(() => null) : null;
        const [hist, threads] = await Promise.all([
          api.chatHistory(threadId).catch((e: unknown) => {
            if (e instanceof NuqtaApiError && e.status === 404) return { messages: [] };
            throw e;
          }),
          api.chatThreads().catch(() => ({ threads: [] })),
        ]);
        if (!alive) return;
        const th = threads.threads.find((x) => x.threadId.toLowerCase() === threadId.toLowerCase());
        const placeId = th?.placeId ?? qPlace;
        const measurementId = th?.measurementId ?? qMeasure;
        if (!placeId) {
          setLoad("missing");
          return;
        }
        // Формат треда уходит на сервер: без него место считалось бы кофейней (аудит #3).
        const threadFormat = th?.format ?? qFormat;
        setCtx({ placeId, ...(measurementId ? { measurementId } : {}), ...(threadFormat ? { format: threadFormat } : {}) });
        if (threadFormat && !slotsRef.current.format) slotsRef.current = { ...slotsRef.current, format: threadFormat };
        setMessages(hist.messages.filter((m) => m.role === "bot" || m.text.trim()).map((m) => ({ id: m.id, role: m.role, text: m.text, cards: m.cards })));
        setLoad("ready");
        requestAnimationFrame(() => window.scrollTo({ top: document.documentElement.scrollHeight }));
        // формат треда — тот, под который смотрели место: оценка и вывод в сводке считаются под него
        const format = th?.format ?? qFormat;
        const samePlace = placeId === qPlace && format === qFormat;
        const sameMeas = measurementId === qMeasure;
        const [place, meas] = await Promise.all([
          samePlace && early ? early : api.place(placeId, format).catch(() => null),
          measurementId ? (sameMeas && earlyMeas ? earlyMeas : api.measurement(measurementId).catch(() => null)) : null,
        ]);
        if (!alive) return;
        setHead({
          title: th?.title ?? place?.title ?? "",
          sub: place ? place.areaLine : undefined,
          status: meas?.status,
          from: meas?.from,
          days: meas?.days,
        });
        setSummary(place ? { place, measurement: meas, format } : null);
      } catch (e) {
        if (!alive) return;
        setLoad(e instanceof NuqtaApiError ? { code: e.code, message: e.message, retryAfterS: e.retryAfterS } : { code: "offline", message: "", offline: true });
      }
    })();
    return () => {
      alive = false;
    };
    // язык меняет подписи адреса — перечитываем
  }, [api, threadId, qPlace, qMeasure, qFormat, setMessages, t, attempt]);

  useEffect(() => {
    const off = () => toast.show({ message: t("toast.offline") });
    window.addEventListener("offline", off);
    return () => window.removeEventListener("offline", off);
  }, [toast, t]);

  const ask = useCallback(
    (args: { message?: string; action?: CardAction; label?: string }) => {
      send(args);
      toBottom();
    },
    [send, toBottom],
  );
  const threadFormat = ctx?.format ?? summary?.format;
  const onAction = useCallback(
    (raw: CardAction, label?: string) => {
      const a = withFormat(raw, threadFormat);
      const href = actionHref(a);
      if (href) router.push(href);
      else ask({ action: a, label });
    },
    [ask, router, threadFormat],
  );
  // «назад»: шаг истории; без истории (вход по ссылке, перезагрузка) — на карту этого места, а не на главную
  const fallbackPlace = ctx?.placeId ?? summary?.place.placeId;
  const back = useBack(fallbackPlace ? routes.map({ ids: [fallbackPlace], focus: fallbackPlace, format: threadFormat }) : undefined);
  const L = usePlaceLabels();
  const ready = load === "ready";
  const statusOk = head?.status === "running" || head?.status === "done";

  return (
    <ChatActionsProvider value={{ onAction, busy: pending, inThread: true, format: threadFormat }}>
      <div className="relative mx-auto flex min-h-dvh w-full max-w-[560px] flex-col">
        <Glow active={focused} />
        <header data-block="thread-header" className="sticky top-0 z-10 grid min-h-16 grid-cols-[44px_1fr_44px] py-1.5 items-center gap-2 bg-bg/85 px-[calc(var(--screen-pad)-6px)] backdrop-blur-md">
          <IconButton icon={<BackIcon />} label={t("chat.thread.back")} onClick={back} />
          <div className="flex min-w-0 flex-col items-center text-center">
            {head ? (
              <>
                <h1 data-block="thread-title" className="line-clamp-2 w-full text-balance text-[18px] font-bold leading-[22px]">{L.title(head.title)}</h1>
                <p data-block="thread-status" className="flex w-full items-center justify-center gap-1.5 truncate text-[14px] leading-5 text-ink-2">
                  {head.status && <span aria-hidden="true" className={cx("size-2 shrink-0 rounded-pill", statusOk ? "bg-success" : "bg-ink-3")} />}
                  <span className="truncate">
                    {head.status ? t(`chat.thread.status.${head.status}`) : L.area(head.sub)}
                    {head.status === "running" && head.from && head.days ? ` · ${t("chat.thread.day", { day: measurementDay(head.from, head.days), days: head.days })}` : null}
                  </span>
                </p>
              </>
            ) : load === "missing" ? null : (
              <div className="flex w-full flex-col items-center gap-1.5">
                <Skeleton width="60%" height={16} />
                <Skeleton width="45%" />
              </div>
            )}
          </div>
          <span />
        </header>

        <main className="relative z-[1] flex flex-1 flex-col px-[var(--screen-pad)] pt-3 pb-44">
          {load === "loading" && (
            <div className="flex flex-col gap-4">
              <Skeleton shape="block" height={56} />
              <Skeleton shape="block" height={200} />
            </div>
          )}
          {load === "missing" && <p className="pt-10 text-center text-[17px] text-ink-2">{t("chat.thread.notFound")}</p>}
          {typeof load === "object" && <ErrorRow error={load} onRetry={() => setAttempt((n) => n + 1)} />}
          {ready && head?.sub && head.status && <p className="pb-3 text-center text-[13px] text-ink-3">{L.area(head.sub)}</p>}
          {ready && summary && (
            <div data-block="thread-summary" className="pb-4">
              <PlaceSummary place={summary.place} measurement={summary.measurement} format={summary.format} />
            </div>
          )}
          {ready && messages.length === 0 && <p className="pt-6 text-[17px] leading-[1.45] text-ink-2">{t("chat.thread.empty")}</p>}
          {ready && <ChatFeed ref={feedRef} messages={messages} onRetry={retry} onReveal={reveal} revealOffsetClass="scroll-mt-20" cardsFirst />}
        </main>
      </div>

      {ready && (
        <ChatDock
          above={
            !pending && (
              <div className="nq-hscroll -mx-[var(--screen-pad)] flex gap-2 px-[var(--screen-pad)]">
                {QUESTIONS.map((k) => (
                  <Chip key={k} label={t(k)} className="bg-surface shadow-[0_0_0_1px_var(--color-line)]" onClick={() => ask({ message: t(k) })} />
                ))}
              </div>
            )
          }
        >
          <Composer dock={false} placeholder={t("chat.composer.place")} onSubmit={(v) => !pending && ask({ message: v })} onFocusChange={setFocused} />
        </ChatDock>
      )}
    </ChatActionsProvider>
  );
}
