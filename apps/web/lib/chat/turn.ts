// Один ход чата (docs/09): детерминированный flow (интервью → анализ) + поверх Haiku (слоты) и Sonnet/Opus (текст, инструменты).
// Модель недоступна или вышел таймаут — ответ flow как есть, done.scripted = true. Отдаёт готовые SSE-события.
import { randomUUID } from "node:crypto";
import { ChatEventSchemas, type ChatContext, type ChatEventName, type ChatRequest, type PlaceDetail } from "@nuqta/contracts";
import { t } from "./prompts/strings";
import { getData, type DataSource } from "@/lib/data";
import { now } from "@/lib/clock";
import { flowTurn, formatOf, type FlowCtx, type FlowResult } from "./flow";
import type { RateLimiter, TokenBudget } from "../rate-limit";
import { HAIKU, SONNET, composeLive, haikuSlots, liveTurn, modelSales, modelSay, modelVerdict, newProgress, type LlmClient } from "./live";
import { fixPlurals, fixUzScale, normApostrophes, plainText, WHY_RE } from "./text";
import type { Geocoder } from "./parse";
import { getChatStore, type ChatStore } from "./store";
import { placeForModel } from "./tools";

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

/** Тред чата места: найти свой или создать по context. Чужой или без контекста — null. */
async function resolveThread(deps: ChatDeps, req: ChatRequest): Promise<ChatContext | null> {
  const t = await deps.store.getThread(req.threadId!);
  if (t) {
    if (t.sessionId !== req.sessionId) return null;
    // Старый тред без формата: формат из context клиента (тред открыт из шорт-листа под этот формат).
    const format = t.format ?? req.context?.format;
    return { placeId: t.placeId, ...(t.measurementId ? { measurementId: t.measurementId } : {}), ...(format ? { format } : {}) };
  }
  if (!req.context) return null;
  const data = deps.data();
  const d = await data.getPlace(req.context.placeId, req.context.format, req.lang ?? "ru").catch(() => null);
  if (!d) return null;
  // Замер в контексте — только существующий: выдуманный id не попадает в тред (аудит #7).
  const { measurementId, ...rest } = req.context;
  // Замер чужой сессии в новый тред не берём: getMeasurement с сессией → not_found (демо видны всем) (QA API 20.12).
  const ctx: ChatContext = measurementId && (await data.getMeasurement(measurementId, req.lang ?? "ru", req.sessionId).catch(() => null)) ? req.context : rest;
  const at = now().toISOString();
  await deps.store.createThread({ threadId: req.threadId!, sessionId: req.sessionId, ...ctx, title: d.title, createdAt: at, updatedAt: at });
  return ctx;
}

export async function* chatTurn(deps: ChatDeps, req: ChatRequest): AsyncGenerator<SseEvent> {
  const lang = req.lang ?? "ru";
  const threadId = req.threadId;
  let context: ChatContext | undefined;
  if (threadId) {
    const c = await resolveThread(deps, req);
    if (!c) {
      yield { event: "error", data: { code: "thread_not_found", message: t(lang, "errorThread") } };
      return;
    }
    context = c;
  }
  const history = await deps.store.list(req.sessionId, threadId);
  await deps.store.append(req.sessionId, { id: deps.newId(), role: "user", text: req.message, cards: [], createdAt: now().toISOString() }, threadId);
  const llm = deps.llm ?? null;
  let usedModel = false;
  const extractMs = Math.min(deps.timeoutMs, 6000);

  const ctx: FlowCtx = {
    data: deps.data(), sessionId: req.sessionId, lang, newId: deps.newId, today: now(), history, geocode: deps.geocode, context,
    ...(llm ? {
      extract: async (text, slots, pending) => {
        const r = await withTimeout(extractMs, (signal) => haikuSlots(llm, text, slots, pending, lang, signal));
        if (r) usedModel = true;
        return r ?? slots;
      },
    } : {}),
  };
  // Формат треда — в слоты: интервью-профиль и ответы в чате места считают под него, а не под кофейню.
  const incoming = context?.format && !req.slots?.format ? { ...req.slots, format: context.format } : (req.slots ?? {});
  let result: FlowResult = await flowTurn(ctx, req.message, req.action, incoming);
  const model = req.deep ? SONNET : HAIKU; // свободный вопрос с инструментами: Haiku; deep — Sonnet (Opus убран 20.12)

  if (llm && result.sales) {
    const s = result.sales;
    const text = await withTimeout(deps.timeoutMs, (signal) => modelSales(llm, { profile: result.slots.slots.profile ?? {}, offer: s.offer }, result.text, lang, signal));
    if (text) {
      usedModel = true;
      result = { ...result, text };
    }
  } else if (llm && result.freeform) {
    // После результата свободный вопрос — Sonnet с инструментами (docs/09 фаза 2).
    // Таймаут обрывает ход, но собранное (карточки, заказ) не выбрасывается: progress живёт снаружи (аудит #16).
    const progress = newProgress();
    const format = formatOf(ctx, result.slots.slots);
    // deep (Sonnet с раздумьями) дольше: в обычный таймаут не укладывался и падал в шаблон (QA 20.12, M8).
    await withTimeout(req.deep ? deps.timeoutMs * 2 : deps.timeoutMs, (signal) => liveTurn(
      llm,
      { message: req.message, history, lang, signal, model, slots: result.slots.slots, context, today: ctx.today.toISOString().slice(0, 10) },
      { data: ctx.data, sessionId: req.sessionId, lang, newId: deps.newId, geocode: deps.geocode, today: ctx.today, ...(format ? { format } : {}) },
      progress,
    ));
    const live = composeLive(progress, result, { lang, history, context, why: WHY_RE.test(normApostrophes(req.message)) });
    if (live.fromModel) usedModel = true;
    result = { ...result, text: live.text, cards: live.cards };
  } else if (llm && result.analyzed !== undefined) {
    // Текст и вывод карточки — параллельно: два коротких вызова Haiku укладываются в один таймаут.
    const place = result.cards.find((c) => c.type === "place");
    const detail = result.analyzed && typeof result.analyzed === "object" && "components" in result.analyzed ? (result.analyzed as PlaceDetail) : undefined;
    const [text, v] = await Promise.all([
      // Факты соседей помечены: счёт в радиусе или взвешенное значение — иначе «в 500 м конкурентов нет» при 16 в карточке (QA 20.12, M5).
      withTimeout(deps.timeoutMs, (signal) => modelSay(llm, detail ? placeForModel(detail) : result.analyzed, result.text, lang, req.deep ? SONNET : HAIKU, signal)),
      place?.type === "place" && detail ? withTimeout(deps.timeoutMs, (signal) => modelVerdict(llm, detail, lang, signal)) : Promise.resolve(undefined),
    ]);
    if (v && place?.type === "place") place.place.verdict = v;
    if (text) {
      usedModel = true;
      result = { ...result, text };
    }
  }

  // Markdown (**, «- », «# ») модели — не для чата: простой текст в любом пути (аудит #19).
  // «34 конкурентов» → «34 конкурента», «76 dan 100» → «100 dan 76» — и в тексте, и в выводе карточки места (QA 20.12).
  const fixText = (x: string) => fixUzScale(fixPlurals(x));
  result = {
    ...result,
    text: fixText(plainText(result.text)),
    cards: result.cards.map((c) => (c.type === "place" && c.place.verdict ? { ...c, place: { ...c.place, verdict: fixText(c.place.verdict) } } : c)),
  };
  const messageId = deps.newId();
  for (const delta of chunks(result.text)) yield { event: "text", data: { delta } };
  for (const card of result.cards) yield { event: "card", data: { card } };
  yield { event: "slots", data: result.slots };
  await deps.store.append(req.sessionId, { id: messageId, role: "bot", text: result.text, cards: result.cards, createdAt: now().toISOString() }, threadId);
  yield { event: "done", data: usedModel ? { messageId } : { messageId, scripted: true } };
}

/** Кодирует событие в SSE-кадр, валидируя payload схемой из контрактов. */
export function encodeSse(e: SseEvent): string {
  const data = ChatEventSchemas[e.event].parse(e.data);
  return `event: ${e.event}\ndata: ${JSON.stringify(data)}\n\n`;
}
