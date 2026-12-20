// Чат места (docs/09): тред на адрес/замер, без интервью; история и доступ — по треду. Плюс /api/geocode и «Мой адрес».
import { describe, expect, it } from "vitest";
import { Card, ChatHistoryResponse, ChatThreadsResponse, GeocodeResponse, type ChatContext, type Slots } from "@nuqta/contracts";
import * as fx from "@nuqta/fixtures";
import { createFixturesSource } from "@/lib/data/fixtures";
import { handleChat, handleGeocode, handleHistory, handleThreads } from "./handler";
import { createMemoryStore } from "./store";
import type { ChatDeps } from "./turn";

type Ev = { event: string; data: unknown };
async function sse(res: Response): Promise<Ev[]> {
  return (await res.text()).split("\n\n").filter(Boolean).map((f) => {
    const [e, d] = f.split("\n");
    return { event: e!.replace("event: ", ""), data: JSON.parse(d!.replace("data: ", "")) as unknown };
  });
}
const cardsOf = (ev: Ev[]) => ev.filter((e) => e.event === "card").map((e) => Card.parse((e.data as { card: unknown }).card));

function deps(): ChatDeps {
  let n = 0;
  const ds = createFixturesSource();
  return { llm: null, data: () => ds, store: createMemoryStore(), newId: () => `id-${++n}`, timeoutMs: 300, geocode: async () => ({ displayName: "x", lat: 41.27941, lon: 69.19804 }) };
}
const send = (d: ChatDeps, body: { sessionId: string; message: string; threadId?: string; context?: ChatContext; slots?: Slots }) =>
  handleChat(new Request("http://x/api/chat", { method: "POST", body: JSON.stringify(body) }), d).then(sse);

describe("чат места", () => {
  const ctx = { placeId: fx.EVOS_PLACE_ID, measurementId: fx.measurementDemoEvos.measurementId };

  it("первое сообщение: без интервью, доводы по месту без повтора карточки; вопрос про выходные — результат замера", async () => {
    const d = deps();
    let ev = await send(d, { sessionId: "s1", message: "стоит ли брать?", threadId: "th-1", context: { ...ctx, format: "coffee" } });
    expect(cardsOf(ev).map((c) => c.type)).toEqual([]); // место уже сводкой наверху треда
    expect(ev.filter((e) => e.event === "text").map((e) => (e.data as { delta: string }).delta).join("")).toMatch(/оценка \d+ из 100\. Сильнее всего здесь/);
    expect((ev.find((e) => e.event === "slots")!.data as { phase: string }).phase).toBe("analyze");
    expect(ev.at(-1)!.event).toBe("done");
    ev = await send(d, { sessionId: "s1", message: "что по выходным?", threadId: "th-1" }); // контекст сервер помнит
    const m = cardsOf(ev)[0]!;
    expect(m.type).toBe("measure_result");
    // ответ про выходные — вывод замера (разница будни/выходные), а не будний трафик
    const text = ev.filter((e) => e.event === "text").map((e) => (e.data as { delta: string }).delta).join("");
    expect(text).toMatch(/в выходные людей на 28% меньше/);
  });

  it("история треда отдельно от главного чата; чужая сессия не видит тред", async () => {
    const d = deps();
    await send(d, { sessionId: "s2", message: "кофейня на Чиланзаре, аренда до $700" });
    await send(d, { sessionId: "s2", message: "как там поток?", threadId: "th-2", context: ctx });
    const hist = (q: string) => handleHistory(new Request(`http://x/api/chat/history?${q}`), d);
    const main = ChatHistoryResponse.parse(await (await hist("sessionId=s2")).json());
    const thread = ChatHistoryResponse.parse(await (await hist("sessionId=s2&threadId=th-2")).json());
    expect(main.messages.map((x) => x.text)).not.toContain("как там поток?");
    expect(thread.messages[0]!.text).toBe("как там поток?");
    expect((await hist("sessionId=other&threadId=th-2")).status).toBe(404);
    const ev = await send(d, { sessionId: "other", message: "привет", threadId: "th-2" });
    expect(ev.map((e) => e.event)).toEqual(["error"]);
    const list = ChatThreadsResponse.parse(await (await handleThreads(new Request("http://x/api/chat/threads?sessionId=s2"), d)).json());
    expect(list.threads.map((x) => [x.threadId, x.placeId, x.title])).toEqual([["th-2", fx.EVOS_PLACE_ID, "EVOS Chilanzar"]]);
  });

  it("новый тред без context — ошибка, без выдуманного места", async () => {
    const ev = await send(deps(), { sessionId: "s3", message: "привет", threadId: "th-new" });
    expect(ev[0]!.event).toBe("error");
  });
});

describe("мой адрес: доспрашивает аренду, площадь, часы (docs/09)", () => {
  it("после формата — вопрос про аренду, потом площадь", async () => {
    const d = deps();
    let ev = await send(d, { sessionId: "a1", message: "аптека, мой адрес" });
    let slots = (ev.find((e) => e.event === "slots")!.data as { slots: Slots }).slots;
    const q0 = cardsOf(ev)[0]!;
    expect(q0.type === "question" && q0.slot).toBe("address");
    ev = await send(d, { sessionId: "a1", message: "Катортол, 12", slots });
    slots = (ev.find((e) => e.event === "slots")!.data as { slots: Slots }).slots;
    expect(slots.point).toBeDefined();
    const q1 = cardsOf(ev)[0]!;
    expect(q1.type === "question" && q1.slot).toBe("rentBudget");
    ev = await send(d, { sessionId: "a1", message: "до $500", slots });
    slots = (ev.find((e) => e.event === "slots")!.data as { slots: Slots }).slots;
    const q2 = cardsOf(ev)[0]!;
    expect(q2.type === "question" && q2.slot).toBe("sqm");
  });
});

describe("GET /api/geocode", () => {
  const stub = async (q: string) => [1, 2, 3].map((i) => ({ label: `${q} ${i}`, district: "Chilonzor", lat: 41.28, lon: 69.2 }));
  it("короткий запрос — пусто без обращения наружу; иначе ≤ 3 подсказки с районом", async () => {
    let called = false;
    const short = await handleGeocode(new Request("http://x/api/geocode?q=ул"), async () => { called = true; return []; });
    expect(GeocodeResponse.parse(await short.json()).results).toEqual([]);
    expect(called).toBe(false);
    const r = GeocodeResponse.parse(await (await handleGeocode(new Request("http://x/api/geocode?q=Катартал"), stub)).json());
    expect(r.results).toHaveLength(3);
    expect(r.results[0]!.district).toBe("Chilonzor");
  });
});

describe.skipIf(!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY)("supabase store: треды", () => {
  it("создать тред, писать в него, список и история отдельно от главного чата", async () => {
    const { createSupabaseStore } = await import("./store");
    const s = createSupabaseStore();
    const sid = `test-${Date.now()}`, tid = `th-${Date.now()}`, at = new Date().toISOString();
    await s.createThread({ threadId: tid, sessionId: sid, placeId: fx.EVOS_PLACE_ID, title: "EVOS Chilanzar", createdAt: at, updatedAt: at });
    await s.append(sid, { id: `${tid}-m1`, role: "user", text: "в треде", cards: [], createdAt: at }, tid);
    await s.append(sid, { id: `${tid}-m0`, role: "user", text: "главный", cards: [], createdAt: at });
    expect((await s.list(sid, tid)).map((m) => m.text)).toEqual(["в треде"]);
    expect((await s.list(sid)).map((m) => m.text)).toEqual(["главный"]);
    expect((await s.listThreads(sid)).map((t) => t.threadId)).toEqual([tid]);
    expect((await s.getThread(tid))?.sessionId).toBe(sid);
  });
});
