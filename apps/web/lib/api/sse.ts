// SSE-парсер ответа POST /api/chat: кадры `event:`/`data:` → события, каждое проверено схемой из packages/contracts.
// Без зависимостей от DOM: работает в браузере и в тестах (ReadableStream<Uint8Array>).
import { ChatEventSchemas, type ChatEventName } from "@nuqta/contracts";
import type { z } from "zod";

export type ChatEvent = { [K in ChatEventName]: { event: K; data: z.infer<(typeof ChatEventSchemas)[K]> } }[ChatEventName];

/** Один кадр SSE (без завершающей пустой строки) → событие или null (комментарий, пустой, неизвестный тип). */
export function parseFrame(frame: string): ChatEvent | null {
  let event = "message";
  const data: string[] = [];
  for (const line of frame.split(/\r?\n/)) {
    if (!line || line.startsWith(":")) continue;
    const i = line.indexOf(":");
    const field = i < 0 ? line : line.slice(0, i);
    const value = i < 0 ? "" : line.slice(i + 1).replace(/^ /, "");
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
  }
  if (!data.length || !(event in ChatEventSchemas)) return null;
  const schema = ChatEventSchemas[event as ChatEventName];
  return { event, data: schema.parse(JSON.parse(data.join("\n"))) } as ChatEvent;
}

/** Поток байтов → события по мере прихода. Кадры, разрезанные между чанками, собираются. */
export async function* readChatEvents(body: ReadableStream<Uint8Array>, signal?: AbortSignal): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  try {
    for (;;) {
      if (signal?.aborted) return;
      const { value, done } = await reader.read();
      buf += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const frames = buf.split(/\r?\n\r?\n/);
      buf = done ? "" : frames.pop()!;
      for (const f of frames) {
        const e = parseFrame(f);
        if (e) yield e;
      }
      if (done) return;
    }
  } finally {
    reader.releaseLock();
  }
}
