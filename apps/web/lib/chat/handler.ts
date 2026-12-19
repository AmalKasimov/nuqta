// Обработчики роутов (тонкие route.ts вызывают их): тестируются без Next.
import Anthropic from "@anthropic-ai/sdk";
import { CHAT_MESSAGE_MAX, ChatRequest, ParseRequestBody, type ChatHistoryResponse } from "@nuqta/contracts";
import { wallClockMs } from "@/lib/clock";
import { resolveKind } from "@/lib/data";
import { createSupabaseClient } from "@/lib/data/supabase";
import { errorResponse } from "@/lib/http";
import { CHAT_RATE, clientKey, createMemoryLimiter, createSupabaseLimiter, type RateLimiter } from "@/lib/rate-limit";
import type { LlmClient } from "./live";
import { nominatimGeocoder, parseRequest } from "./parse";
import { t } from "./prompts/strings";
import { chatTurn, defaultDeps, encodeSse, type ChatDeps } from "./turn";

export function createLlm(env: Record<string, string | undefined> = process.env): LlmClient | null {
  return env.ANTHROPIC_API_KEY ? (new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) as unknown as LlmClient) : null;
}

const g = globalThis as { __nuqtaChatLimiter?: RateLimiter };
function chatLimiter(): RateLimiter {
  return (g.__nuqtaChatLimiter ??= resolveKind() === "supabase"
    ? createSupabaseLimiter(createSupabaseClient(), CHAT_RATE.limit, CHAT_RATE.windowS)
    : createMemoryLimiter(CHAT_RATE.limit, CHAT_RATE.windowS, wallClockMs));
}

export function routeDeps(): ChatDeps {
  const d = defaultDeps();
  return { ...d, llm: createLlm(), geocode: nominatimGeocoder(), limiter: chatLimiter() };
}

const SSE_HEADERS = { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive" };

export async function handleChat(req: Request, deps: ChatDeps = routeDeps()): Promise<Response> {
  const raw: unknown = await req.json().catch(() => null);
  const rawLang = (raw as { lang?: unknown } | null)?.lang === "uz" ? "uz" : "ru";
  const parsed = ChatRequest.safeParse(raw);
  if (!parsed.success) {
    const tooLong = parsed.error.issues.some((i) => i.path[0] === "message" && i.code === "too_big");
    return tooLong
      ? Response.json({ error: { code: "too_long", message: t(rawLang, "errorTooLong", { max: CHAT_MESSAGE_MAX }) } }, { status: 400 })
      : Response.json({ error: { code: "bad_request", message: t(rawLang, "errorBadRequest") } }, { status: 400 });
  }
  const body = parsed.data;
  if (deps.limiter) {
    // База лимита недоступна — пропускаем (чат важнее), но пишем в лог.
    const r = await deps.limiter.hit(clientKey(req)).catch((e: unknown) => {
      console.error("rate limit unavailable", e);
      return { allowed: true, retryAfterS: 0 };
    });
    if (!r.allowed) {
      const min = Math.ceil(r.retryAfterS / 60);
      return Response.json(
        { error: { code: "rate_limited", message: t(body.lang ?? "ru", "errorRateLimited", { min }) } },
        { status: 429, headers: { "retry-after": String(r.retryAfterS) } },
      );
    }
  }
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const e of chatTurn(deps, body)) controller.enqueue(enc.encode(encodeSse(e)));
      } catch {
        controller.enqueue(enc.encode(encodeSse({ event: "error", data: { code: "internal", message: t(body.lang ?? "ru", "errorInternal") } })));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: SSE_HEADERS });
}

export async function handleHistory(req: Request, deps: ChatDeps = defaultDeps()): Promise<Response> {
  const sessionId = new URL(req.url).searchParams.get("sessionId");
  if (!sessionId) return Response.json({ error: { code: "bad_request", message: "sessionId is required" } }, { status: 400 });
  const messages = await deps.store.list(sessionId);
  const body: ChatHistoryResponse = { messages };
  return Response.json(body);
}

export async function handleParse(req: Request, deps: Pick<ChatDeps, "geocode"> = { geocode: nominatimGeocoder() }): Promise<Response> {
  try {
    const { text } = ParseRequestBody.parse(await req.json().catch(() => null));
    const lang = new URL(req.url).searchParams.get("lang") === "uz" ? "uz" : "ru";
    return Response.json(await parseRequest(text, lang, deps.geocode));
  } catch (e) {
    return errorResponse(e);
  }
}
