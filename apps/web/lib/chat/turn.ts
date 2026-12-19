// Один ход чата: live (если есть клиент) с таймаутом 15 с → иначе/при сбое scripted. Отдаёт готовые SSE-события.
import { randomUUID } from "node:crypto";
import { ChatEventSchemas, type ChatEventName, type ChatRequest, type Lang } from "@nuqta/contracts";
import { getData, type DataSource } from "@/lib/data";
import { now } from "@/lib/clock";
import { haikuVerdict, liveTurn, type LlmClient } from "./live";
import type { Geocoder } from "./parse";
import { scriptedTurn, type TurnResult } from "./scripted";
import { getChatStore, type ChatStore } from "./store";

export type ChatDeps = {
  llm?: LlmClient | null;
  data: () => DataSource;
  store: ChatStore;
  newId: () => string;
  timeoutMs: number;
  geocode?: Geocoder;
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

async function runLive(deps: ChatDeps, req: ChatRequest, lang: Lang, history: Awaited<ReturnType<ChatStore["list"]>>): Promise<TurnResult> {
  const llm = deps.llm!;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), deps.timeoutMs);
  try {
    const run = liveTurn(
      llm,
      { message: req.message, action: req.action, history, lang, signal: ac.signal },
      {
        data: deps.data(), sessionId: req.sessionId, lang, newId: deps.newId, geocode: deps.geocode,
        verdict: (d) => haikuVerdict(llm, d, lang, ac.signal).catch(() => undefined),
      },
    );
    const aborted = new Promise<never>((_, rej) => ac.signal.addEventListener("abort", () => rej(new Error("chat timeout"))));
    return await Promise.race([run, aborted]);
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

  let result: TurnResult;
  let scripted = false;
  try {
    if (!deps.llm) throw new Error("no llm");
    result = await runLive(deps, req, lang, history);
  } catch {
    scripted = true;
    result = await scriptedTurn({ message: req.message, action: req.action, history, lang, newId: deps.newId });
  }

  const messageId = deps.newId();
  for (const delta of chunks(result.text)) yield { event: "text", data: { delta } };
  for (const card of result.cards) yield { event: "card", data: { card } };
  await deps.store.append(req.sessionId, { id: messageId, role: "bot", text: result.text, cards: result.cards, createdAt: now().toISOString() });
  yield { event: "done", data: scripted ? { messageId, scripted: true } : { messageId } };
}

/** Кодирует событие в SSE-кадр, валидируя payload схемой из контрактов. */
export function encodeSse(e: SseEvent): string {
  const data = ChatEventSchemas[e.event].parse(e.data);
  return `event: ${e.event}\ndata: ${JSON.stringify(data)}\n\n`;
}
