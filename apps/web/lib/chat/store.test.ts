import { describe, expect, it } from "vitest";
import { createMemoryStore, createSupabaseStore, type ChatStore } from "./store";

const stores: [string, () => ChatStore][] = [["memory", createMemoryStore]];
if (process.env.NEXT_PUBLIC_SUPABASE_URL) stores.push(["supabase", () => createSupabaseStore()]);

describe.each(stores)("chat store [%s]", (_name, make) => {
  it("append + list in order, per session", async () => {
    const s = make();
    const sid = `store-test-${Math.random().toString(36).slice(2)}`;
    const card = { type: "question" as const, id: "q", slot: "format", text: "?", options: [{ label: "a", value: "coffee" }], allowFree: true };
    await s.append(sid, { id: `${sid}-1`, role: "user", text: "привет", cards: [], createdAt: "2026-12-20T10:00:00.000Z" });
    await s.append(sid, { id: `${sid}-2`, role: "bot", text: "вопрос", cards: [card], createdAt: "2026-12-20T10:00:01.000Z" });
    const list = await s.list(sid);
    expect(list.map((m) => m.role)).toEqual(["user", "bot"]);
    expect(list[1]!.cards).toEqual([card]);
    expect(await s.list(`${sid}-other`)).toEqual([]);
  });
});
