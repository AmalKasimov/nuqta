// Обработчики роутов (тонкие route.ts вызывают их): тестируются без Next.
import Anthropic from "@anthropic-ai/sdk";
import { ChatRequest, ParseRequestBody, type ChatHistoryResponse } from "@nuqta/contracts";
import { errorResponse } from "@/lib/http";
import type { LlmClient } from "./live";
import { nominatimGeocoder, parseRequest } from "./parse";
import { t } from "./prompts/strings";
import { chatTurn, defaultDeps, encodeSse, type ChatDeps } from "./turn";

export function createLlm(env: Record<string, string | undefined> = process.env): LlmClient | null {
  return env.ANTHROPIC_API_KEY ? (new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) as unknown as LlmClient) : null;
}

export function routeDeps(): ChatDeps {
  const d = defaultDeps();
  return { ...d, llm: createLlm(), geocode: nominatimGeocoder() };
}

const SSE_HEADERS = { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive" };

export async function handleChat(req: Request, deps: ChatDeps = routeDeps()): Promise<Response> {
  const parsed = ChatRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: { code: "bad_request", message: t("ru", "errorBadRequest") } }, { status: 400 });
  }
  const body = parsed.data;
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
