// Клиент API и SSE-парсер: кадры, разрезанные между чанками, валидация схемами, ошибки API; чат — через настоящий handleChat.
import { describe, expect, it } from "vitest";
import { createFixturesSource } from "@/lib/data/fixtures";
import { handleChat, handleGeocode } from "@/lib/chat/handler";
import { createMemoryStore } from "@/lib/chat/store";
import { createApi, NuqtaApiError, parseFrame, readChatEvents, type ChatEvent } from "./index";

const stream = (chunks: string[]) => new ReadableStream<Uint8Array>({
  start(c) {
    const enc = new TextEncoder();
    for (const ch of chunks) c.enqueue(enc.encode(ch));
    c.close();
  },
});
async function all(it: AsyncIterable<ChatEvent>) {
  const out: ChatEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

describe("SSE-парсер", () => {
  it("собирает кадры, разрезанные посреди строки и UTF-8, пропускает комментарии и неизвестные события", async () => {
    const text = 'event: text\ndata: {"delta":"Привет, "}\n\n';
    const bytes = new TextEncoder().encode(text);
    const cut = 30; // посреди кириллицы
    const s = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(bytes.slice(0, cut));
        c.enqueue(bytes.slice(cut));
        c.enqueue(new TextEncoder().encode(': ping\n\nevent: weird\ndata: {}\n\nevent: done\r\ndata: {"messageId":"m1"}\r\n\r\n'));
        c.close();
      },
    });
    const ev = await all(readChatEvents(s));
    expect(ev).toEqual([{ event: "text", data: { delta: "Привет, " } }, { event: "done", data: { messageId: "m1" } }]);
  });
  it("последний кадр без пустой строки в конце тоже читается", async () => {
    expect(await all(readChatEvents(stream(['event: done\ndata: {"messageId":"x"}'])))).toHaveLength(1);
  });
  it("форма не по контракту — ошибка, а не тихий пропуск", () => {
    expect(() => parseFrame('event: slots\ndata: {"filled":1}')).toThrow();
  });
});

describe("клиент", () => {
  let n = 0;
  const ds = createFixturesSource();
  const deps = { llm: null, data: () => ds, store: createMemoryStore(), newId: () => `id-${++n}`, timeoutMs: 300 };
  const fakeFetch: typeof fetch = async (input, init) => {
    const u = new URL(String(input), "http://x");
    const req = new Request(u, init as RequestInit);
    if (u.pathname === "/api/chat") return handleChat(req, deps);
    if (u.pathname === "/api/geocode") return handleGeocode(req, async () => [{ label: "ул. Катартал, 12", district: "Chilonzor", lat: 41.28, lon: 69.2 }]);
    if (u.pathname === "/api/places/nope") return Response.json({ error: { code: "not_found", message: "Место не найдено" } }, { status: 404 });
    if (u.pathname === "/api/shortlists") return Response.json({ error: { code: "rate_limited", message: "Подождите" } }, { status: 429, headers: { "retry-after": "60" } });
    throw new Error(`unexpected ${u.pathname}`);
  };
  const api = createApi({ sessionId: "api-test", fetch: fakeFetch });

  it("чат: события text → card → slots → done, шорт-лист из данных", async () => {
    const ev = await all(api.chat({ message: "кофейня на Чиланзаре, аренда до $700" }));
    expect(ev.map((e) => e.event)).toEqual(expect.arrayContaining(["text", "card", "slots", "done"]));
    expect(ev.at(-1)!.event).toBe("done");
    const sl = ev.flatMap((e) => (e.event === "card" && e.data.card.type === "shortlist" ? [e.data.card] : []))[0]!;
    expect(sl.places.length).toBe(4);
  });
  it("geocode и ошибки API с кодом, текстом и Retry-After", async () => {
    expect((await api.geocode("Катартал")).results[0]!.label).toBe("ул. Катартал, 12");
    await expect(api.place("nope")).rejects.toMatchObject({ code: "not_found", status: 404, message: "Место не найдено" });
    const e = await api.shortlist({ format: "coffee" }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(NuqtaApiError);
    expect((e as NuqtaApiError).retryAfterS).toBe(60);
  });
});
