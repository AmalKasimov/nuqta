// Один ход чата (docs/09): детерминированный flow (интервью → анализ) + поверх Haiku (слоты) и Sonnet/Opus (текст, инструменты).
// Модель недоступна или вышел таймаут — ответ flow как есть, done.scripted = true. Отдаёт готовые SSE-события.
import { randomUUID } from "node:crypto";
import { ChatEventSchemas, type ChatEventName, type ChatRequest, type PlaceDetail } from "@nuqta/contracts";
import { getData, type DataSource } from "@/lib/data";
import { now } from "@/lib/clock";
import { flowTurn, type FlowCtx, type FlowResult } from "./flow";
import type { RateLimiter, TokenBudget } from "../rate-limit";
import { HAIKU, OPUS, SONNET, haikuSlots, liveTurn, modelSay, modelVerdict, type LlmClient } from "./live";
import type { Geocoder } from "./parse";
import { getChatStore, type ChatStore } from "./store";

export type ChatDeps = {
  llm?: LlmClient | null;
  data: () => DataSource;
  store: ChatStore;
  newId: () => string;
  timeoutMs: number;
  geocode?: Geocoder;
  /** Лимит запросов по IP; нет — без лимита (тесты, скрипты). */
  limiter?: RateLimiter;
  /** Дневной бюджет токенов сервиса; нет — без бюджета. */
  budget?: TokenBudget;
};

export type SseEvent = { [K in ChatEventName]: { event: K; data: import("zod").infer<(typeof ChatEventSchemas)[K]> } }[ChatEventName];

export function defaultDeps(env: Record<string, string | undefined> = process.env): ChatDeps {
  return {
    llm: null, // создаётся лениво в route через createLlm(env)
    data: getData,
    store: getChatStore(),
    newId: randomUUID,
    timeoutMs: Number(env.CHAT_TIMEOUT_MS ?? 15000),
  };
}

/** Вызов модели с таймаутом; ошибка/таймаут → undefined (остаётся детерминированный ответ). */
async function withTimeout<T>(ms: number, fn: (signal: AbortSignal) => Promise<T>): Promise<T | undefined> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  try {
    const aborted = new Promise<never>((_, rej) => ac.signal.addEventListener("abort", () => rej(new Error("timeout"))));
    return await Promise.race([fn(ac.signal), aborted]);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

function chunks(text: string): string[] {
  return text.match(/\S+\s*/g) ?? [text];
}

export async function* chatTurn(deps: ChatDeps, req: ChatRequest): AsyncGenerator<SseEvent> {
  const lang = req.lang ?? "ru";
  const history = await deps.store.list(req.sessionId);
  await deps.store.append(req.sessionId, { id: deps.newId(), role: "user", text: req.message, cards: [], createdAt: now().toISOString() });
  const llm = deps.llm ?? null;
  let usedModel = false;
  const extractMs = Math.min(deps.timeoutMs, 6000);

  const ctx: FlowCtx = {
    data: deps.data(), sessionId: req.sessionId, lang, newId: deps.newId, today: now(), history, geocode: deps.geocode,
    ...(llm ? {
      extract: async (text, slots, pending) => {
        const r = await withTimeout(extractMs, (signal) => haikuSlots(llm, text, slots, pending, lang, signal));
        if (r) usedModel = true;
        return r ?? slots;
      },
    } : {}),
  };
  let result: FlowResult = await flowTurn(ctx, req.message, req.action, req.slots ?? {});
  const model = req.deep ? OPUS : SONNET; // свободный вопрос с инструментами; короткие тексты — Haiku (или Opus при deep)

  if (llm && result.freeform) {
    // После результата свободный вопрос — Sonnet с инструментами (docs/09 фаза 2).
    const live = await withTimeout(deps.timeoutMs, (signal) => liveTurn(
      llm,
      { message: req.message, history, lang, signal, model, slots: result.slots.slots },
      { data: ctx.data, sessionId: req.sessionId, lang, newId: deps.newId, geocode: deps.geocode, verdict: (d) => modelVerdict(llm, d, lang, signal).catch(() => undefined) },
    ));
    if (live && (live.text || live.cards.length)) {
      usedModel = true;
      result = { ...result, text: live.text, cards: live.cards.length ? live.cards : result.cards };
    }
  } else if (llm && result.analyzed !== undefined) {
    const text = await withTimeout(deps.timeoutMs, (signal) => modelSay(llm, result.analyzed, result.text, lang, req.deep ? OPUS : HAIKU, signal));
    const place = result.cards.find((c) => c.type === "place");
    if (place?.type === "place" && result.analyzed && typeof result.analyzed === "object" && "components" in result.analyzed) {
      const v = await withTimeout(deps.timeoutMs, (signal) => modelVerdict(llm, result.analyzed as PlaceDetail, lang, signal));
      if (v) place.place.verdict = v;
    }
    if (text) {
      usedModel = true;
      result = { ...result, text };
    }
  }

  const messageId = deps.newId();
  for (const delta of chunks(result.text)) yield { event: "text", data: { delta } };
  for (const card of result.cards) yield { event: "card", data: { card } };
  yield { event: "slots", data: result.slots };
  await deps.store.append(req.sessionId, { id: messageId, role: "bot", text: result.text, cards: result.cards, createdAt: now().toISOString() });
  yield { event: "done", data: usedModel ? { messageId } : { messageId, scripted: true } };
}

/** Кодирует событие в SSE-кадр, валидируя payload схемой из контрактов. */
export function encodeSse(e: SseEvent): string {
  const data = ChatEventSchemas[e.event].parse(e.data);
  return `event: ${e.event}\ndata: ${JSON.stringify(data)}\n\n`;
}
