"use client";
// Поток POST /api/chat для ленты: копит text, карточки, слоты; ошибки (429, обрыв, нет сети) кладёт в сообщение бота с «Повторить».
import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatContext, ChatSlotsEvent, Slots } from "@nuqta/contracts";
import { NuqtaApiError } from "@/lib/api";
import { useApi } from "@/lib/app/ApiProvider";
import type { ChatError, ChatMsg, SendInput } from "./types";

export type UseChatOptions = {
  threadId?: string;
  /** Слоты интервью: шлём с каждым запросом (сервер без состояния). */
  getSlots?: () => Slots | undefined;
  /** Контекст треда — только пока в треде нет сообщений. */
  getContext?: () => ChatContext | undefined;
  onSlots?: (e: ChatSlotsEvent) => void;
  /** Реплика бота крупным вопросом (фаза интервью). */
  bigReply?: () => boolean;
};

const uid = () => crypto.randomUUID();

export function useChat(opts: UseChatOptions) {
  const api = useApi();
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [pending, setPending] = useState(false);
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const abortRef = useRef<AbortController | null>(null);
  const lastReq = useRef<SendInput | null>(null);
  const busy = useRef(false);
  const msgsRef = useRef<ChatMsg[]>([]);
  useEffect(() => {
    msgsRef.current = messages;
  }, [messages]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const patch = useCallback((id: string, f: (m: ChatMsg) => ChatMsg) => {
    setMessages((ms) => ms.map((m) => (m.id === id ? f(m) : m)));
  }, []);

  const run = useCallback(
    async (input: SendInput, botId: string, hasHistory: boolean) => {
      const o = optsRef.current;
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      busy.current = true;
      setPending(true);
      let got = false;
      let finished = false;
      const fail = (e: ChatError) => patch(botId, (m) => ({ ...m, streaming: false, error: e }));
      try {
        if (typeof navigator !== "undefined" && navigator.onLine === false) throw new TypeError("offline");
        const stream = api.chat(
          {
            message: input.message ?? "",
            ...(input.action ? { action: input.action } : {}),
            ...(o.getSlots ? { slots: o.getSlots() ?? {} } : {}),
            ...(o.threadId ? { threadId: o.threadId } : {}),
            ...(o.threadId && !hasHistory && o.getContext?.() ? { context: o.getContext() } : {}),
          },
          ctrl.signal,
        );
        for await (const ev of stream) {
          if (ev.event === "text") {
            got = true;
            const d = ev.data.delta;
            patch(botId, (m) => ({ ...m, text: m.text + d }));
          } else if (ev.event === "card") {
            got = true;
            const c = ev.data.card;
            patch(botId, (m) => (m.cards.some((x) => x.id === c.id) ? m : { ...m, cards: [...m.cards, c] }));
          } else if (ev.event === "slots") {
            optsRef.current.onSlots?.(ev.data);
          } else if (ev.event === "done") {
            finished = true;
            const scripted = ev.data.scripted;
            patch(botId, (m) => ({ ...m, streaming: false, scripted }));
          } else if (ev.event === "error") {
            finished = true;
            fail({ code: ev.data.code, message: ev.data.message });
          }
        }
        if (!finished && !ctrl.signal.aborted) fail({ code: "stream_cut", message: "" });
      } catch (err) {
        if (ctrl.signal.aborted) return;
        if (err instanceof NuqtaApiError) fail({ code: err.code, message: err.message, retryAfterS: err.retryAfterS });
        else fail({ code: got ? "stream_cut" : "offline", message: "", offline: !got });
      } finally {
        if (abortRef.current === ctrl) abortRef.current = null;
        busy.current = false;
        setPending(false);
      }
    },
    [api, patch],
  );

  /** Отправить сообщение или действие карточки. label — подпись пузыря пользователя (чипса). */
  const send = useCallback(
    (input: SendInput) => {
      if (busy.current) return;
      const text = (input.label ?? input.message ?? "").trim();
      const botId = uid();
      const big = optsRef.current.bigReply?.() ?? false;
      const hasHistory = msgsRef.current.some((m) => m.role === "bot" && !m.error);
      setMessages((ms) => {
        const out = [...ms];
        if (text) out.push({ id: uid(), role: "user", text, cards: [], live: true });
        out.push({ id: botId, role: "bot", text: "", cards: [], streaming: true, live: true, big });
        return out;
      });
      lastReq.current = input;
      void run(input, botId, hasHistory);
    },
    [run],
  );

  /** Повторить последний запрос: сообщение бота с ошибкой заменяется новым. */
  const retry = useCallback(() => {
    if (busy.current || !lastReq.current) return;
    const input = lastReq.current;
    const botId = uid();
    const hasHistory = msgsRef.current.some((m) => m.role === "bot" && !m.error);
    setMessages((ms) => {
      const out = ms.filter((m, i) => !(i === ms.length - 1 && m.role === "bot" && m.error));
      return [...out, { id: botId, role: "bot", text: "", cards: [], streaming: true, live: true, big: optsRef.current.bigReply?.() ?? false }];
    });
    void run(input, botId, hasHistory);
  }, [run]);

  return { messages, setMessages, pending, send, retry };
}
