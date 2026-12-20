// amal-patch-02: бот-консультант замера за флагом SALES_BOT (docs/11). Флаг выключен — поток как раньше.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Card, CardAction, Slots } from "@nuqta/contracts";
import { createFixturesSource } from "@/lib/data/fixtures";
import { flowTurn, type FlowCtx } from "./flow";
import { fmt, offerMeasurement, recommendTariff, shouldOfferExtension } from "./sales";
import type { StoredMessage } from "./store";

describe("recommendTariff (docs/11 §5)", () => {
  it("rules in order", () => {
    expect(recommendTariff({ stage: "few", peak: "evening" }, "coffee")).toBe("f3");
    expect(recommendTariff({ stage: "many" })).toBe("chain");
    expect(recommendTariff({ openBy: "later", capexUsd: 50_000 })).toBe("m1");
    expect(recommendTariff({ peak: "weekend" })).toBe("w1");
    expect(recommendTariff({}, "coffee")).toBe("w1");
    expect(recommendTariff({ peak: "morning" }, "pharmacy")).toBe("d3");
  });
  it("offer: no 1-day option, prices in sums, one recommended", () => {
    const o = offerMeasurement({ format: "coffee", profile: { stage: "few" } }, "ru");
    expect(o.options.map((x) => x.days)).not.toContain(1);
    expect(o.options.filter((x) => x.recommended).map((x) => x.id)).toEqual(["f3"]);
    expect(o.options.find((x) => x.id === "d3")!.priceUzs).toBe(490_000);
    expect(fmt(790_000)).toBe("790\u00a0000");
  });
  it("extension only for 3 weekday days when weekends matter", () => {
    const m = { days: 3, hourly: { weekend: [null, null] } };
    expect(shouldOfferExtension(m, { format: "coffee" })).toBe(true);
    expect(shouldOfferExtension(m, { format: "pharmacy", profile: { peak: "morning" } })).toBe(false);
    expect(shouldOfferExtension({ days: 7, hourly: { weekend: [1] } }, { format: "coffee" })).toBe(false);
  });
});

describe("sales flow (demo script, docs/11 §7)", () => {
  beforeEach(() => { vi.stubEnv("SALES_BOT", "1"); });
  afterEach(() => { vi.unstubAllEnvs(); });

  function chat() {
    const data = createFixturesSource();
    const history: StoredMessage[] = [];
    let slots: Slots = {};
    let n = 0;
    const turn = async (message: string, action?: CardAction) => {
      const ctx: FlowCtx = { data, sessionId: "sales-t", lang: "ru", newId: () => `id${++n}`, today: new Date("2026-12-20T09:00:00Z"), history: [...history] };
      const r = await flowTurn(ctx, message, action, slots);
      slots = r.slots.slots;
      history.push({ id: `u${n}`, role: "user", text: message, cards: [], createdAt: "" } as StoredMessage);
      history.push({ id: `b${n}`, role: "bot", text: r.text, cards: r.cards, createdAt: "" } as StoredMessage);
      return r;
    };
    const answer = (slot: string, value: string) => turn(value, { kind: "answer", payload: { slot, value } });
    const q = (cards: Card[]) => cards.find((c) => c.type === "question") as Extract<Card, { type: "question" }> | undefined;
    return { turn, answer, q, get slots() { return slots; } };
  }

  it("result → offer profile → 5 questions → profile card + f3 offer → 3 days → extension upsell", async () => {
    const c = chat();
    let r = await c.turn("кофейня на Чиланзаре до $10k");
    for (let i = 0; i < 6 && !r.cards.some((x) => x.type === "shortlist" || x.type === "place"); i++) {
      const qq = c.q(r.cards);
      if (!qq) break;
      r = await c.answer(qq.slot, qq.options[0]!.value);
    }
    expect(r.cards.some((x) => x.type === "shortlist" || x.type === "place")).toBe(true);
    expect(c.q(r.cards)?.slot).toBe("profileOffer");

    r = await c.answer("profileOffer", "yes");
    for (const [slot, v] of [["concept", "own"], ["avgCheck", "30_60"], ["audience", "office"], ["peak", "morning"], ["stage", "few"]]) {
      expect(c.q(r.cards)?.slot).toBe(`profile.${slot}`);
      r = await c.answer(`profile.${slot}`, v!);
    }
    const prof = r.cards.find((x) => x.type === "business_profile");
    const offer = r.cards.find((x) => x.type === "measure_offer");
    expect(prof).toBeDefined();
    expect(offer?.type === "measure_offer" && offer.options.find((o) => o.recommended)?.id).toBe("f3");
    expect(r.text).toContain("1\u00a0890\u00a0000");

    if (offer?.type !== "measure_offer") throw new Error("no offer");
    r = await c.turn("3 дня", { kind: "order_measure", payload: { placeId: offer.placeId, days: 3, startDate: "2026-12-21" } });
    const sim = c.q(r.cards);
    expect(sim?.slot).toBe("simulate");
    const mId = sim!.options[0]!.value;
    expect(mId).toBeTruthy();
    r = await c.answer("simulate", mId);
    const result = r.cards.find((x) => x.type === "measure_result");
    expect(result).toBeDefined();
    const ext = r.cards.find((x) => x.type === "measure_offer");
    expect(ext?.type === "measure_offer" && ext.measurementId).toBe(mId);
    expect(r.text).toContain("300\u00a0000");

    // один раз на замер
    r = await c.turn("ещё раз", { kind: "simulate_measure", payload: { measurementId: mId } });
    expect(r.cards.some((x) => x.type === "measure_offer")).toBe(false);
  });

  it("«Потом» — больше не предлагает", async () => {
    const c = chat();
    let r = await c.turn("аптека на Юнусабаде, бюджет $5k");
    for (let i = 0; i < 6 && !r.cards.some((x) => x.type === "shortlist" || x.type === "place"); i++) {
      const qq = c.q(r.cards);
      if (!qq) break;
      r = await c.answer(qq.slot, qq.options[0]!.value);
    }
    r = await c.answer("profileOffer", "later");
    expect(r.cards).toHaveLength(0);
  });
});

describe("flag off", () => {
  it("no profile offer after result", async () => {
    vi.stubEnv("SALES_BOT", "");
    vi.stubEnv("NEXT_PUBLIC_SALES_BOT", "");
    const data = createFixturesSource();
    const ctx: FlowCtx = { data, sessionId: "off", lang: "ru", newId: () => "x", today: new Date(), history: [] };
    const r = await flowTurn(ctx, "кофейня на Чиланзаре до $10k", undefined, { format: "coffee", area: "any", budgetUsd: 10_000 } as Slots);
    expect(r.cards.some((x) => x.type === "question" && x.slot === "profileOffer")).toBe(false);
    vi.unstubAllEnvs();
  });
});
