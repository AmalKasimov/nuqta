"use client";
// S1–S5: главный чат-интервью. Старт (режим, подсказки, поле) → вопросы с чипсами и прогрессом → «анализирую» → карточки результата.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Chip, ease, useReducedMotion, useT, useToast } from "@nuqta/ui-kit";
import { Format, type CardAction, type ChatSlotsEvent, type GeocodeHit, type Slots } from "@nuqta/contracts";
import { Composer, Glow, Header, HeroOrb, HeroTitle, ModeSwitch, type Mode } from "@/components/shell";
import { SkeletonCard } from "@/components/motion";
import { useApi } from "@/lib/app/ApiProvider";
import { useShell } from "@/app/(app)/AppShell";
import { ChatActionsProvider } from "./ChatActions";
import { ChatDock } from "./ChatDock";
import { ChatFeed } from "./ChatFeed";
import { AddressSuggest, useGeocode, withHouse } from "./AddressSuggest";
import { saveCheck } from "@/lib/app/checks";
import { AttachMenu, currentPosition, shrinkPhoto, type AttachKind } from "./AttachMenu";
import { ProgressBar } from "./ProgressBar";
import { districtLabel } from "./format";
import { actionHref, withFormat } from "./navigate";
import { loadFeed, loadMain, loadStash, saveFeed, saveMain, saveStash, type MainState } from "./storage";
import { rememberFormat, seedSlotsFromProfile } from "./profileSync";
import { useAutoScroll } from "./useAutoScroll";
import { useChat } from "./useChat";
import { useOpenThread } from "./useOpenThread";
import type { ChatMsg, Progress } from "./types";

const EXAMPLES = ["chat.examples.pick1", "chat.examples.pick2", "chat.examples.pick3", "chat.examples.pick4"] as const;
/** Без карточки дольше этого — показываем шаги «анализирую» (свободный текст мог закрыть все слоты). */
const ANALYZE_FALLBACK_MS = 1500;

export function MainChat() {
  const t = useT();
  const api = useApi();
  const router = useRouter();
  const toast = useToast();
  const reduced = useReducedMotion();
  const { openMenu } = useShell();
  const openThread = useOpenThread();

  const state = useRef<MainState>({ slots: { mode: "pick" }, since: null });
  const [mode, setModeState] = useState<Mode>("pick");
  const [progress, setProgress] = useState<Progress | undefined>();
  const [restoring, setRestoring] = useState(false);
  const [input, setInput] = useState("");
  const [focused, setFocused] = useState(false);
  const [interacted, setInteracted] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [attachBusy, setAttachBusy] = useState<AttachKind | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const predicted = useRef(false);

  const persist = useCallback(() => saveMain(state.current), []);
  const onSlots = useCallback(
    (e: ChatSlotsEvent) => {
      state.current = { ...state.current, slots: { ...e.slots, mode: e.slots.mode ?? state.current.slots.mode }, progress: { filled: e.filled, total: e.total, phase: e.phase } };
      setProgress(state.current.progress);
      rememberFormat(state.current.slots);
      persist();
    },
    [persist],
  );

  const chat = useChat({
    getSlots: () => state.current.slots,
    onSlots,
    bigReply: () => state.current.progress?.phase !== "analyze" && !predicted.current,
  });
  const { messages, setMessages, pending, send, retry } = chat;
  const { ref: feedRef, toBottom, reveal } = useAutoScroll<HTMLDivElement>();

  // Восстановление: перезагрузка вкладки — лента из sessionStorage (иначе из истории после since); новая вкладка — чистый старт.
  useEffect(() => {
    const saved = loadMain();
    if (!saved) {
      state.current = { slots: seedSlotsFromProfile({ mode: "pick" }), since: new Date(Date.now() - 2000).toISOString() };
      persist();
      setRestoring(false);
      return;
    }
    state.current = saved.progress ? saved : { ...saved, slots: seedSlotsFromProfile(saved.slots) };
    setModeState(saved.slots.mode === "address" ? "address" : "pick");
    setProgress(saved.progress);
    // Лента из вкладки (с ответами чипсами — в истории сервера их текста нет); оборванный ответ догружаем из истории.
    const feed = loadFeed();
    const tail = feed?.[feed.length - 1];
    const cut = !!tail && tail.role === "bot" && (tail.streaming || (!tail.text && !tail.cards.length && !tail.error));
    if (feed?.length && !cut) {
      setMessages(feed);
      requestAnimationFrame(() => window.scrollTo({ top: document.documentElement.scrollHeight }));
      return;
    }
    if (!saved.progress && !feed?.length) return;
    setRestoring(true);
    let alive = true;
    api.chatHistory().then(
      (h) => {
        if (!alive) return;
        const toMsg = (m: (typeof h.messages)[number]): ChatMsg => ({ id: m.id, role: m.role, text: m.text, cards: m.cards, big: m.role === "bot" && m.cards.some((c) => c.type === "question") });
        if (feed?.length) {
          // оборванный ответ: берём последний ответ бота из истории, если его ещё нет в ленте
          const known = feed.slice(0, -1);
          const lastBot = [...known].reverse().find((m) => m.role === "bot");
          const end = h.messages[h.messages.length - 1];
          const add = end && end.role === "bot" && end.createdAt > (saved.since ?? "") && end.text !== lastBot?.text ? [toMsg(end)] : [];
          setMessages([...known, ...add]);
        } else {
          const since = saved.since ?? "";
          setMessages(h.messages.filter((m) => m.createdAt > since && (m.role === "bot" || m.text.trim())).map(toMsg));
        }
        setRestoring(false);
        requestAnimationFrame(() => window.scrollTo({ top: document.documentElement.scrollHeight }));
      },
      () => {
        if (!alive) return;
        if (feed?.length) setMessages(feed.slice(0, -1));
        setRestoring(false);
      },
    );
    return () => {
      alive = false;
    };
  }, [api, persist, setMessages]);

  // Лента в sessionStorage: перезагрузка не теряет ответы пользователя.
  const loaded = useRef(false);
  useEffect(() => {
    if (!loaded.current) {
      loaded.current = true;
      return;
    }
    saveFeed(messages);
  }, [messages]);

  // Меню «+» закрывается по Esc и по тапу мимо (кнопка «+» сама переключает меню).
  useEffect(() => {
    if (!attachOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setAttachOpen(false);
    const onDown = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (el?.closest?.('[data-block="attach"], [data-composer-add]')) return;
      setAttachOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [attachOpen]);

  // Нет сети — тост (ответ при этом покажет «Повторить» у сообщения).
  useEffect(() => {
    const off = () => toast.show({ message: t("toast.offline") });
    window.addEventListener("offline", off);
    return () => window.removeEventListener("offline", off);
  }, [toast, t]);

  // S4: шаги «анализирую» — сразу, если ждём результат, или через паузу без карточки.
  const last = messages[messages.length - 1];
  // «Мой адрес»: готовая карточка места = проверка адреса → в «Мои места» (lib/app/checks; оценку сайдбар считает заново).
  useEffect(() => {
    if (!last || last.role !== "bot" || last.streaming || !last.live) return;
    const s = state.current.slots;
    if (s.mode !== "address") return;
    for (const c of last.cards) {
      if (c.type !== "place") continue;
      const f = Format.safeParse(s.format).data;
      // район подписан второй строкой строки сайдбара — из подписи адреса его убираем
      const title = (s.address ?? c.place.title).replace(/,\s*[^,]+(?:р-н|tumani)$/u, "") || c.place.title;
      saveCheck({ placeId: c.place.placeId, title, at: new Date().toISOString(), ...(f ? { format: f } : {}) });
    }
  }, [last]);
  const waitingCard = pending && last?.role === "bot" && last.cards.length === 0;
  useEffect(() => {
    if (!pending) {
      setAnalyzing(false);
      return;
    }
    if (predicted.current) {
      setAnalyzing(true);
      return;
    }
    if (state.current.progress?.phase === "analyze") return;
    const id = setTimeout(() => setAnalyzing(true), ANALYZE_FALLBACK_MS);
    return () => clearTimeout(id);
  }, [pending]);

  const setMode = (m: Mode) => {
    if (pending) return;
    setInteracted(true);
    const switched = m !== mode;
    setModeState(m);
    if (switched && (messages.length > 0 || loadStash(m))) {
      // У каждого режима свой диалог: текущий прячем, диалог другого режима возвращаем (или начинаем новый).
      saveStash(mode, messages.length ? { state: state.current, messages } : null);
      const back = loadStash(m);
      saveStash(m, null);
      state.current = back?.state ?? { slots: seedSlotsFromProfile({ mode: m }), since: new Date().toISOString() };
      setMessages(back?.messages ?? []);
      setProgress(back?.state.progress);
      setInput("");
      setAttachOpen(false);
    } else state.current = { ...state.current, slots: { ...state.current.slots, mode: m } };
    persist();
  };

  const dispatch = useCallback(
    (args: { message?: string; action?: CardAction; label?: string }) => {
      const p = state.current.progress;
      predicted.current =
        args.action?.kind === "show_results" ||
        (!!p && p.phase === "collect" && p.filled >= p.total - 1 && (args.action?.kind === "answer" || !!args.message));
      setAttachOpen(false);
      setInteracted(true);
      send(args);
      toBottom();
    },
    [send, toBottom],
  );

  const onAction = useCallback(
    (raw: CardAction, label?: string) => {
      const a = withFormat(raw, Format.safeParse(state.current.slots.format).data);
      if (a.kind === "open_place" && a.payload.thread && typeof a.payload.placeId === "string") {
        // формат из слотов интервью (кроме «другое») — под него смотрели место
        const f = Format.safeParse(a.payload.format ?? state.current.slots.format).data;
        void openThread(a.payload.placeId, undefined, f);
        return;
      }
      const href = actionHref(a);
      if (href) router.push(href);
      else dispatch({ action: a, label });
    },
    [dispatch, openThread, router],
  );

  const submit = (text: string) => {
    if (pending) return;
    setInput("");
    dispatch({ message: text });
  };

  // Геопозиция: точка телефона → ближайший дом из справочника → тот же путь, что выбор подсказки адреса.
  const sendGeo = async () => {
    setAttachOpen(false);
    setAttachBusy("geo");
    try {
      const pos = await currentPosition();
      const hit = (await api.reverseGeocode(pos.lat, pos.lon).catch(() => null))?.results[0];
      const text = hit?.label ?? t("chat.attach.geoHere");
      const point = hit ? { lat: hit.lat, lon: hit.lon } : pos;
      setModeState("address");
      state.current = { ...state.current, slots: { ...state.current.slots, mode: "address", address: text, point } };
      persist();
      setAttachOpen(false);
      dispatch({ message: text });
    } catch (e) {
      toast.show({ message: t((e as Error).message === "denied" ? "chat.attach.geoDenied" : "chat.attach.geoFailed") });
    } finally {
      setAttachBusy(null);
    }
  };

  // Фото: сжать в браузере → /api/photo → ответ бота в ленте. Точка и формат из интервью — контекстом.
  const sendPhoto = async (file: File) => {
    setAttachOpen(false);
    setAttachBusy("photo");
    const botId = crypto.randomUUID();
    try {
      const img = await shrinkPhoto(file);
      setMessages((ms) => [
        ...ms,
        { id: crypto.randomUUID(), role: "user", text: t("chat.attach.photoCaption"), cards: [], image: img.url, live: true },
        { id: botId, role: "bot", text: "", cards: [], streaming: true, live: true },
      ]);
      toBottom();
      const s = state.current.slots;
      const f = s.format && s.format !== "other" ? s.format : undefined;
      const res = await api.photo({ image: img.data, mediaType: img.mediaType, ...(s.point ? { point: s.point } : {}), ...(f ? { format: f } : {}) });
      setMessages((ms) => ms.map((m) => (m.id === botId ? { ...m, text: res.text, streaming: false } : m)));
    } catch (e) {
      const msg = e instanceof Error && e.message && e.name === "NuqtaApiError" ? e.message : t("chat.attach.photoFailed");
      setMessages((ms) => (ms.some((m) => m.id === botId) ? ms.map((m) => (m.id === botId ? { ...m, text: msg, streaming: false } : m)) : ms));
      if (!messages.length) toast.show({ message: msg });
    } finally {
      setAttachBusy(null);
    }
  };
  // Выбор в «+» сразу закрывает меню: тост об ошибке и ответ не ложатся поверх него (QA 20.12).
  const onAttach = (k: AttachKind) => {
    setAttachOpen(false);
    if (k === "geo") void sendGeo();
    else fileRef.current?.click();
  };

  const slots: Slots = state.current.slots;
  const started = messages.length > 0;
  const wantsAddress = mode === "address" && !slots.point && !pending;
  const geo = useGeocode(input, wantsAddress);
  const suggesting = !!geo && input.trim().length >= 3;
  const collecting = progress?.phase === "collect";
  // S1: до диалога режим внизу над полем (как на рефе); в диалоге и при подсказках адреса — под шапкой (S2–S4).
  const switchTop = started || suggesting;
  // Переключатель «летит» вниз ↔ под шапку только от действий человека; восстановление ленты после перезагрузки —
  // мгновенно, иначе он пролетал поверх чипсов (QA 20.12).
  const switchMove = reduced || !interacted ? { duration: 0 } : { duration: 0.25, ease: ease.out };
  // Примеры — только при фокусе пустого поля в режиме «Подобрать место», над переключателем.
  const showExamples = !started && mode === "pick" && focused && !input.trim();
  const lastQuestion = useMemo(() => [...messages].reverse().find((m) => m.role === "bot")?.cards.some((c) => c.type === "question"), [messages]);

  const placeholder = !started
    ? mode === "pick"
      ? t("shell.composer.placeholderPick")
      : t("shell.composer.placeholderAddress")
    : !progress || collecting || lastQuestion
      ? t("chat.composer.free")
      : t("chat.composer.afterResult");

  // Тап по подсказке сразу отправляет адрес (docs/01 S2): точка подсказки идёт в слоты, текст — с районом.
  const pick = (h: GeocodeHit) => {
    if (pending) return;
    const { text: street, exact } = withHouse(h.label, input);
    const text = [street, districtLabel(t, h.district)].filter(Boolean).join(", ");
    const { point: _old, ...rest } = state.current.slots;
    state.current = { ...state.current, slots: { ...rest, mode: "address", address: text, ...(exact ? { point: { lat: h.lat, lon: h.lon } } : {}) } };
    persist();
    setInput("");
    dispatch({ message: text });
  };

  return (
    <ChatActionsProvider value={{ onAction, busy: pending, format: Format.safeParse(slots.format).data }}>
      <div className="relative mx-auto flex min-h-dvh w-full max-w-[560px] flex-col">
        <Glow active={focused} />
        <div className="sticky top-0 z-10 flex flex-col gap-3 bg-bg/85 pb-3 backdrop-blur-md">
          <Header onMenu={openMenu} />
          {switchTop && (
            <motion.div layoutId="mode-switch" transition={switchMove} data-block="mode-switch" className="px-[var(--screen-pad)]">
              <ModeSwitch value={mode} onChange={setMode} />
            </motion.div>
          )}
          {started && collecting && progress && (
            <div className="px-[var(--screen-pad)] pt-1">
              <ProgressBar filled={progress.filled} total={progress.total} />
            </div>
          )}
        </div>

        <main className="relative z-[1] flex flex-1 flex-col px-[var(--screen-pad)] pb-44">
          {restoring ? (
            <div className="pt-4">
              <SkeletonCard height={240} />
            </div>
          ) : !started ? (
            <AnimatePresence initial={false}>
              {!suggesting && (
                <motion.div
                  key="hero"
                  data-block="hero"
                  className="flex flex-1 flex-col items-center justify-center gap-9 text-center"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduced ? 0 : 0.2, ease: ease.out }}
                >
                  <HeroOrb size={48} active={focused} />
                  <HeroTitle text={t("shell.title")} className="max-w-[8.5em] text-balance text-[38px] font-medium leading-[1.18]" />
                </motion.div>
              )}
            </AnimatePresence>
          ) : (
            <div className="pt-4">
              <ChatFeed ref={feedRef} messages={messages} analyzing={analyzing && waitingCard} collecting={collecting && (progress?.filled ?? 0) >= 2} onRetry={retry} onReveal={reveal} />
            </div>
          )}
        </main>
      </div>

      <ChatDock
        fade={started}
        above={
          attachOpen ? (
            <AttachMenu onPick={onAttach} busy={attachBusy} />
          ) : suggesting && geo ? (
            <AddressSuggest hits={geo.hits} onPick={pick} />
          ) : !started ? (
            <>
              <AnimatePresence initial={false}>
                {showExamples && (
                  <motion.div
                    key="examples"
                    data-block="examples"
                    role="group"
                    aria-label={t("chat.examples.label")}
                    // поле не теряет фокус при нажатии на пример (иначе строка исчезнет до клика)
                    onMouseDown={(e) => e.preventDefault()}
                    className="nq-hscroll -mx-[var(--screen-pad)] flex gap-2 px-[var(--screen-pad)]"
                    initial={{ opacity: 0, y: reduced ? 0 : 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: reduced ? 0 : 0.2, ease: ease.out }}
                  >
                    {EXAMPLES.map((k) => (
                      <Chip key={k} label={t(k)} className="bg-surface shadow-[0_0_0_1px_var(--color-line)]" onClick={() => submit(t(k))} />
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
              {!switchTop && (
                <motion.div layoutId="mode-switch" transition={switchMove} data-block="mode-switch">
                  <ModeSwitch value={mode} onChange={setMode} />
                </motion.div>
              )}
            </>
          ) : null
        }
      >
        <Composer
          dock={false}
          value={input}
          onChange={setInput}
          onSubmit={submit}
          onAdd={() => setAttachOpen((o) => !o)}
          placeholder={placeholder}
          onFocusChange={(f) => {
            setFocused(f);
            if (f) setInteracted(true);
          }}
        />
      </ChatDock>
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void sendPhoto(f);
        }}
      />
    </ChatActionsProvider>
  );
}
