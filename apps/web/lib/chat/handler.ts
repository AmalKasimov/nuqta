// Обработчики роутов (тонкие route.ts вызывают их): тестируются без Next.
import Anthropic from "@anthropic-ai/sdk";
import { CHAT_MESSAGE_MAX, ChatRequest, GeocodeResponse, ParseRequestBody, type ChatHistoryResponse, type ChatThreadsResponse } from "@nuqta/contracts";
import { wallClockMs } from "@/lib/clock";
import { resolveKind } from "@/lib/data";
import { createSupabaseClient } from "@/lib/data/supabase";
import { apiError, errorResponse, langOf } from "@/lib/http";
import {
  CHAT_LIMITS, DEFAULT_DAILY_TOKEN_BUDGET, TURN_TOKEN_RESERVE, clientIpKey, createMemoryBudget, createSupabaseBudget,
  sessionCookie, sessionFromCookie, sharedLimiter, type RateLimiter, type RateResult, type TokenBudget,
} from "@/lib/rate-limit";
import type { LlmClient } from "./live";
import { nearestHouse, streetGeocoder, streetSuggest } from "@/lib/geo/geocode";
import { parseRequest, type GeoSuggest } from "./parse";
import { t } from "./prompts/strings";
import { plainText } from "./text";
import { chatTurn, defaultDeps, encodeSse, type ChatDeps } from "./turn";

export function createLlm(env: Record<string, string | undefined> = process.env): LlmClient | null {
  return env.ANTHROPIC_API_KEY ? (new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) as unknown as LlmClient) : null;
}

const g = globalThis as { __nuqtaChatBudget?: TokenBudget };
const chatLimiter = (): RateLimiter => sharedLimiter();
function chatBudget(env: Record<string, string | undefined> = process.env): TokenBudget {
  const limit = Number(env.CHAT_DAILY_TOKEN_BUDGET) || DEFAULT_DAILY_TOKEN_BUDGET;
  return (g.__nuqtaChatBudget ??= resolveKind() === "supabase" ? createSupabaseBudget(createSupabaseClient(), limit) : createMemoryBudget(limit, wallClockMs));
}

const gg = globalThis as { __nuqtaGeocoder?: ReturnType<typeof streetGeocoder> };
/** Один геокодер на процесс: кэш адресов и очередь к Nominatim (ориентиры) общие. */
const sharedGeocoder = () => (gg.__nuqtaGeocoder ??= streetGeocoder());

export function routeDeps(): ChatDeps {
  const d = defaultDeps();
  return { ...d, llm: createLlm(), geocode: sharedGeocoder(), limiter: chatLimiter(), budget: chatBudget() };
}

/** Модель с учётом токенов: каждый ответ Claude прибавляет input+output к дневному бюджету сервиса. */
export function meteredLlm(llm: LlmClient, budget: TokenBudget): LlmClient {
  return {
    messages: {
      async create(body, opts) {
        const r = await llm.messages.create(body, opts);
        const used = (r.usage?.input_tokens ?? 0) + (r.usage?.output_tokens ?? 0);
        void budget.add(used).catch((e: unknown) => console.error("token budget add failed", e));
        return r;
      },
    },
  };
}

/** Лимит недоступен (БД) — пропускаем: чат важнее, но пишем в лог. */
const failOpen = <T,>(p: Promise<T>, fallback: T, what: string) =>
  p.catch((e: unknown) => {
    console.error(`${what} unavailable`, e);
    return fallback;
  });

const SSE_HEADERS = { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive" };

/** Формат из старого фронта: «fastfood» и подобные — это наш lavash, а не 400 (QA 20.12). */
const FORMAT_ALIAS: Record<string, string> = { fastfood: "lavash", fast_food: "lavash", "fast-food": "lavash", cafe: "coffee", shop: "minimarket" };
/** Управляющие символы (NUL и т.п.) в id ломают запись в Postgres: такой запрос — 400, а не внутренняя ошибка в SSE. */
const CONTROL_RE = /[\u0000-\u001f\u007f]/;
function normalizeChatBody(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const b = { ...(raw as Record<string, unknown>) };
  for (const k of ["context", "slots"] as const) {
    const o = b[k];
    if (o && typeof o === "object" && typeof (o as { format?: unknown }).format === "string") {
      const f = (o as { format: string }).format.toLowerCase();
      if (FORMAT_ALIAS[f]) b[k] = { ...(o as object), format: FORMAT_ALIAS[f] };
    }
  }
  if (typeof b.message === "string") b.message = b.message.replace(/\u0000/g, "");
  return b;
}

export async function handleChat(req: Request, deps: ChatDeps = routeDeps()): Promise<Response> {
  const raw: unknown = normalizeChatBody(await req.json().catch(() => null));
  const rawLang = (raw as { lang?: unknown } | null)?.lang === "uz" ? "uz" : "ru";
  const ids = raw && typeof raw === "object" ? [(raw as { sessionId?: unknown }).sessionId, (raw as { threadId?: unknown }).threadId] : [];
  if (ids.some((v) => typeof v === "string" && CONTROL_RE.test(v))) {
    return Response.json({ error: { code: "bad_request", message: t(rawLang, "errorBadRequest") } }, { status: 400 });
  }
  const parsed = ChatRequest.safeParse(raw);
  if (!parsed.success) {
    const tooLong = parsed.error.issues.some((i) => i.path[0] === "message" && i.code === "too_big");
    return tooLong
      ? Response.json({ error: { code: "too_long", message: t(rawLang, "errorTooLong", { max: CHAT_MESSAGE_MAX }) } }, { status: 400 })
      : Response.json({ error: { code: "bad_request", message: t(rawLang, "errorBadRequest") } }, { status: 400 });
  }
  const lang = parsed.data.lang ?? "ru";
  const { sid, isNew } = sessionFromCookie(req);
  const extra: Record<string, string> = isNew ? { "set-cookie": sessionCookie(sid) } : {};
  let body = parsed.data;
  if (deps.limiter) {
    const open: RateResult = { allowed: true, retryAfterS: 0 };
    const hit = (key: string, l: { limit: number; windowS: number }) => failOpen(deps.limiter!.hit(key, l.limit, l.windowS), open, "rate limit");
    const ip = clientIpKey(req);
    // Без cookie каждый запрос получал бы новую сессию и свежие 20 ходов: такие запросы считаем вместе по IP.
    const checks = [hit(`sid:${sid}`, CHAT_LIMITS.session), hit(ip, CHAT_LIMITS.ip), ...(isNew ? [hit(`nosid:${ip}`, CHAT_LIMITS.cookieless)] : [])];
    const blocked = (await Promise.all(checks)).find((r) => !r.allowed);
    if (blocked) {
      const min = Math.ceil(blocked.retryAfterS / 60);
      return Response.json(
        { error: { code: "rate_limited", message: t(lang, "errorRateLimited", { min }) } },
        { status: 429, headers: { "retry-after": String(blocked.retryAfterS), ...extra } },
      );
    }
    // deep (Sonnet) — только с настоящей сессией и в пределах своего лимита; сверх — обычный ход на Haiku.
    if (body.deep && (isNew || !(await hit(`deep:${sid}`, CHAT_LIMITS.deep)).allowed)) body = { ...body, deep: false };
  }
  // Дневной бюджет токенов: резерв до хода (параллельные ходы не проскакивают лимит), после хода резерв снимается.
  // Бюджета нет — отвечаем правилами, без модели.
  let turnDeps = deps;
  let reserved = 0;
  if (deps.llm && deps.budget) {
    const want = body.deep ? TURN_TOKEN_RESERVE.deep : TURN_TOKEN_RESERVE.normal;
    const ok = await failOpen(deps.budget.reserve(want), true, "token budget");
    if (ok) reserved = want;
    turnDeps = { ...deps, llm: ok ? meteredLlm(deps.llm, deps.budget) : null };
  }
  const release = () => {
    if (reserved && deps.budget) void deps.budget.add(-reserved).catch((e: unknown) => console.error("token budget release failed", e));
    reserved = 0;
  };
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const e of chatTurn(turnDeps, body)) controller.enqueue(enc.encode(encodeSse(e)));
      } catch {
        controller.enqueue(enc.encode(encodeSse({ event: "error", data: { code: "internal", message: t(lang, "errorInternal") } })));
      } finally {
        release();
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { ...SSE_HEADERS, ...extra } });
}

/** id из query: есть, не длиннее 100 и без управляющих символов. */
const okId = (v: string | null | undefined): v is string => !!v && v.length <= 100 && !CONTROL_RE.test(v);

export async function handleHistory(req: Request, deps: ChatDeps = defaultDeps()): Promise<Response> {
  const lang = langOf(req);
  try {
    const q = new URL(req.url).searchParams;
    const sessionId = q.get("sessionId");
    const threadId = q.get("threadId") ?? undefined;
    if (!okId(sessionId) || (threadId !== undefined && !okId(threadId))) return apiError("bad_request", lang);
    if (threadId) {
      const th = await deps.store.getThread(threadId);
      // Новый тред (ещё ни одного сообщения) — пустая история; чужой тред — 404.
      if (!th) return Response.json({ messages: [] });
      if (th.sessionId !== sessionId) return apiError("not_found", lang);
    }
    // Старые ответы могли сохраниться с markdown (**3 дня**): отдаём простым текстом (QA 20.12).
    const messages = (await deps.store.list(sessionId, threadId)).map((m) => (m.role === "bot" ? { ...m, text: plainText(m.text) } : m));
    const body: ChatHistoryResponse = { messages };
    return Response.json(body);
  } catch (e) {
    return errorResponse(e, lang);
  }
}

/** GET /api/chat/threads?sessionId= — чаты мест сессии для сайдбара (S7), свежие сверху. */
export async function handleThreads(req: Request, deps: Pick<ChatDeps, "store"> = defaultDeps()): Promise<Response> {
  const lang = langOf(req);
  try {
    const sessionId = new URL(req.url).searchParams.get("sessionId");
    if (!okId(sessionId)) return apiError("bad_request", lang);
    const body: ChatThreadsResponse = { threads: await deps.store.listThreads(sessionId) };
    return Response.json(body);
  } catch (e) {
    return errorResponse(e, lang);
  }
}

/** GET /api/geocode?q= — до 3 подсказок адреса в Ташкенте (S2). Короче 3 символов — пусто, без запроса наружу. */
export async function handleGeocode(req: Request, suggest: GeoSuggest = defaultSuggest()): Promise<Response> {
  const sp = new URL(req.url).searchParams;
  const lang = langOf(req);
  // Обратный поиск: геопозиция телефона → ближайший дом из справочника OSM.
  if (sp.has("lat") && sp.has("lon")) {
    const lat = Number(sp.get("lat")), lon = Number(sp.get("lon"));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return apiError("bad_request", lang);
    const h = nearestHouse(lat, lon);
    return Response.json(GeocodeResponse.parse({ results: h ? [h] : [] }));
  }
  const q = (sp.get("q") ?? "").trim();
  if (q.length > 200) return apiError("bad_request", lang);
  if (q.length < 3) return Response.json({ results: [] } satisfies GeocodeResponse);
  const results = await suggest(q).catch(() => []);
  return Response.json(GeocodeResponse.parse({ results }), { headers: { "cache-control": "public, max-age=3600" } });
}
const gs = globalThis as { __nuqtaSuggest?: GeoSuggest };
const defaultSuggest = () => (gs.__nuqtaSuggest ??= streetSuggest());

export async function handleParse(req: Request, deps: Pick<ChatDeps, "geocode"> = { geocode: sharedGeocoder() }): Promise<Response> {
  const lang = langOf(req);
  try {
    const { text } = ParseRequestBody.parse(await req.json().catch(() => null));
    // Длинный текст — до геокодера: тот же предел, что у сообщения чата (QA API 20.12).
    if (text.length > CHAT_MESSAGE_MAX) {
      return Response.json({ error: { code: "too_long", message: t(lang, "errorTooLong", { max: CHAT_MESSAGE_MAX }) } }, { status: 400 });
    }
    return Response.json(await parseRequest(text, lang, deps.geocode));
  } catch (e) {
    return errorResponse(e, lang);
  }
}

/** Разбор фото: тот же лимитер (ключи photo:…) и тот же дневной бюджет токенов, что у чата. */
export async function photoDeps(): Promise<{ llm: LlmClient | null; limiter: RateLimiter }> {
  const llm = createLlm();
  const budget = chatBudget();
  const ok = llm ? await failOpen(budget.available(), true, "token budget") : false;
  return { llm: llm && ok ? meteredLlm(llm, budget) : null, limiter: chatLimiter() };
}
