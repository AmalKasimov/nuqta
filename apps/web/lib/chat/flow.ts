// Детерминированный движок чата: интервью (docs/09) + действия по кнопкам. Работает без LLM (фолбэк и демо),
// live.ts добавляет поверх Haiku-извлечение слотов и текст Sonnet. Карточки — только из DataSource.
import type { Card, CardAction, ChatContext, ChatSlotsEvent, Format, Lang, Slots } from "@nuqta/contracts";
import { pointPlaceId } from "@nuqta/places";
import type { DataSource } from "@/lib/data";
import * as cards from "./cards";
import {
  applyAnswer, canAnalyze, extractRules, nextSlot, parsedFields, progress, questionCard, simulateCard, startDateCard,
  toShortlistRequest,
} from "./interview";
import { narrate } from "./narrate";
import type { Geocoder } from "./parse";
import { INTERVIEW } from "./prompts/interview-text";
import { INTENT, ordinalIndex } from "./prompts/lexicon";
import { fmtNum, t } from "./prompts/strings";
import type { StoredMessage } from "./store";

export type FlowCtx = {
  data: DataSource; sessionId: string; lang: Lang; newId: () => string; today: Date; history: StoredMessage[];
  geocode?: Geocoder;
  /** Чат места: тред про конкретный адрес/замер — без интервью, сразу ответы по месту. */
  context?: ChatContext;
  /** Haiku: дополнить слоты из текста (только незаполненные). */
  extract?: (text: string, slots: Slots, pending?: string) => Promise<Slots>;
};
export type FlowResult = {
  text: string; cards: Card[]; slots: ChatSlotsEvent;
  /** Что анализировали: live.ts пишет по этому текст Sonnet. */
  analyzed?: unknown;
  /** Свободный текст после анализа — отдать Sonnet с инструментами. */
  freeform?: boolean;
};

const ANALYSIS_CARDS = new Set<Card["type"]>(["shortlist", "place", "passport", "measure_result", "measure_offer"]);
const cardsOf = (h: StoredMessage[]) => h.filter((m) => m.role === "bot").flatMap((m) => m.cards);

/** Вопросы, заданные после последнего результата: считаем до 4 (docs/09). */
export function askedSinceResult(history: StoredMessage[]): number {
  let n = 0;
  for (const c of cardsOf(history).reverse()) {
    if (ANALYSIS_CARDS.has(c.type)) break;
    if (c.type === "question") n++;
  }
  return n;
}
export const pendingSlot = (history: StoredMessage[]): string | undefined => {
  const last = [...history].reverse().find((m) => m.role === "bot");
  const q = last?.cards.find((c) => c.type === "question");
  return q?.type === "question" ? q.slot : undefined;
};
const hadResult = (history: StoredMessage[]) => cardsOf(history).some((c) => ANALYSIS_CARDS.has(c.type));
function lastOf<T extends Card["type"]>(history: StoredMessage[], type: T): Extract<Card, { type: T }> | undefined {
  return cardsOf(history).reverse().find((c): c is Extract<Card, { type: T }> => c.type === type);
}
const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

/** Короткая подпись найденного места: улица, дом, район — чтобы человек видел, какую точку взяли. */
const shortPlace = (displayName: string) => displayName.split(",").map((x) => x.trim()).filter((x) => x && !/^\d{6}$/.test(x)).slice(0, 4).join(", ");

async function locate(slots: Slots, geocode?: Geocoder): Promise<{ slots: Slots; failed: boolean; found?: string; options?: string[] }> {
  if (!slots.address || slots.point || !geocode) return { slots, failed: false };
  const hit = await geocode(slots.address).catch(() => null);
  if (hit?.lat === undefined || hit.lon === undefined) return { slots, failed: true, ...(hit?.options?.length ? { options: hit.options } : {}) };
  const found = shortPlace(hit.displayName) + (hit.approx ? " ≈" : "");
  return { slots: { ...slots, point: { lat: hit.lat, lon: hit.lon } }, failed: false, found };
}

/** Фаза анализа: карточки по слотам. */
async function analyze(ctx: FlowCtx, slots: Slots): Promise<FlowResult> {
  const { data, sessionId, lang, newId } = ctx;
  const mode = slots.mode ?? "pick";
  const done = progress(slots, "analyze");
  if (mode === "landlord") {
    const started = await data.startPassport(sessionId, {
      address: slots.address!, areaM2: slots.areaM2!, freeFrom: slots.freeFrom!, ...(slots.point ?? {}),
    });
    const p = await data.getPassport(started.passportId, lang);
    const out = [cards.passportCard(newId(), p)];
    return { text: narrate(out, lang), cards: out, slots: done, analyzed: p };
  }
  const format = slots.format as Format;
  if (mode === "address" && slots.point) {
    const d = await data.getPlace(pointPlaceId(slots.point.lat, slots.point.lon), format, lang).catch(() => null);
    if (d) {
      const out = [cards.placeCard(newId(), { ...d, title: slots.address ?? d.title })];
      return { text: narrate(out, lang), cards: out, slots: done, analyzed: d };
    }
  }
  const req = toShortlistRequest({ ...slots, mode: "pick" })!;
  const r = await data.findShortlist(sessionId, req, lang).catch(() => null);
  if (!r) return { text: t(lang, "notFound"), cards: [], slots: done };
  const out = [cards.parsedCard(newId(), { fields: parsedFields(slots), missing: [] }), cards.shortlistCard(newId(), format, r)];
  const text = r.relaxed ? `${t(lang, "relaxedIntro", { rent: fmtNum(r.relaxed.rentMaxUsd) })} ${narrate(out, lang)}` : narrate(out, lang);
  return { text, cards: out, slots: done, analyzed: r };
}

/** Интервью: обновить слоты, задать следующий вопрос или перейти к анализу. */
async function interview(ctx: FlowCtx, slots: Slots, force = false, flags: { retryAddress?: boolean; found?: string; addressOptions?: string[] } = {}): Promise<FlowResult> {
  const r = await interviewInner(ctx, slots, force, flags);
  if (!flags.found) return r;
  const note = INTERVIEW[ctx.lang].addressFound.replace("{place}", flags.found);
  return { ...r, text: r.text ? `${note}\n\n${r.text}` : note };
}

async function interviewInner(ctx: FlowCtx, slots: Slots, force: boolean, flags: { retryAddress?: boolean; addressOptions?: string[] }): Promise<FlowResult> {
  const asked = askedSinceResult(ctx.history);
  const slot = force ? null : nextSlot(slots, asked);
  const mustAsk = !canAnalyze(slots);
  if (slot || mustAsk) {
    const which = slot ?? (slots.mode === "landlord" ? (!slots.address ? "address" : !slots.areaM2 ? "areaM2" : "freeFrom") : slots.mode === "address" && !slots.point ? "address" : "format");
    const card = questionCard(ctx.newId(), which, ctx.lang, ctx.today, { retryAddress: flags.retryAddress, addressOptions: flags.addressOptions, otherFormat: slots.format === "other" });
    return { text: card.type === "question" ? card.text : "", cards: [card], slots: progress(slots, "collect") };
  }
  return analyze(ctx, slots);
}

export async function flowTurn(ctx: FlowCtx, message: string, action: CardAction | undefined, incoming: Slots): Promise<FlowResult> {
  const { data, lang, newId } = ctx;
  let slots: Slots = { ...incoming };
  const inPlace = !!ctx.context;
  const phase = (): ChatSlotsEvent => progress(slots, inPlace || hadResult(ctx.history) ? "analyze" : "collect");
  const reply = (out: Card[], text?: string, analyzed?: unknown): FlowResult => ({ text: text ?? narrate(out, lang), cards: out, slots: phase(), analyzed });

  if (action) {
    const p = action.payload;
    switch (action.kind) {
      case "answer": {
        const slot = str(p.slot), value = str(p.value);
        if (!slot || !value) break;
        if (slot === "startDate") {
          const [date, placeId, days] = value.split("|");
          return orderMeasure(ctx, placeId!, Number(days), date!, phase());
        }
        if (slot === "simulate") return simulate(ctx, value, phase());
        slots = applyAnswer(slots, slot, value);
        const loc = await locate(slots, ctx.geocode);
        slots = loc.failed ? { ...loc.slots, address: undefined } : loc.slots;
        return interview(ctx, slots, false, { retryAddress: loc.failed, found: loc.found, addressOptions: loc.options });
      }
      case "show_results": return interview(ctx, slots, true);
      case "edit_field": {
        const key = str(p.key) === "districts" ? "area" : str(p.key) === "rent_max_usd" ? "rentBudget" : "format";
        const card = questionCard(newId(), key, lang, ctx.today);
        return { text: card.type === "question" ? card.text : "", cards: [card], slots: progress(slots, "collect") };
      }
      case "open_place": {
        const id = str(p.placeId);
        if (!id) break;
        const d = await data.getPlace(id, slots.format && slots.format !== "other" ? slots.format : undefined, lang);
        return reply([cards.placeCard(newId(), d)], undefined, d);
      }
      case "offer_measure": {
        const id = str(p.placeId);
        if (!id) break;
        return reply([cards.measureOfferCard(newId(), id, await data.getMeasureOptions(id, lang))]);
      }
      case "order_measure": {
        const id = str(p.placeId), days = Number(p.days), date = str(p.startDate);
        if (!id || !days) break;
        if (date) return orderMeasure(ctx, id, days, date, phase());
        return reply([startDateCard(newId(), lang, ctx.today, { placeId: id, days })], INTERVIEW[lang].startDate.text);
      }
      case "simulate_measure": {
        const id = str(p.measurementId);
        if (id) return simulate(ctx, id, phase());
        break;
      }
      case "open_measurement": {
        const id = str(p.measurementId);
        if (!id) break;
        const m = await data.getMeasurement(id, lang);
        return reply([cards.measureResultCard(newId(), m)], undefined, m);
      }
      case "compare": {
        const sl = lastOf(ctx.history, "shortlist");
        const ids = sl?.places.map((x) => x.placeId) ?? [];
        if (ids.length < 2) break;
        const c = await data.compare(ids, sl!.format, lang);
        const best = sl!.places[c.bestIndex]!;
        return reply([], t(lang, "compareIntro", { title: best.title, score: best.score }), c);
      }
      case "share_passport": {
        const pp = lastOf(ctx.history, "passport");
        if (!pp) return reply([], t(lang, "noPassport"));
        return reply([cards.passportCard(newId(), await data.getPassport(pp.passport.passportId, lang))]);
      }
      case "open_map": return reply([], t(lang, "mapIntro"));
    }
  }

  // Свободный текст.
  const pending = pendingSlot(ctx.history);
  const before = JSON.stringify(slots);
  slots = extractRules(message, slots, pending);
  if (ctx.extract) slots = await ctx.extract(message, slots, pending).catch(() => slots);
  const changed = JSON.stringify(slots) !== before;

  if (inPlace) return followUp(ctx, message, slots);
  if (hadResult(ctx.history) && !pending && !(changed && (slots.format !== JSON.parse(before).format || JSON.stringify(slots.area) !== JSON.stringify(JSON.parse(before).area)))) {
    return followUp(ctx, message, slots);
  }
  const loc = await locate(slots, ctx.geocode);
  slots = loc.failed ? { ...loc.slots, address: undefined } : loc.slots;
  return interview(ctx, slots, false, { retryAddress: loc.failed, found: loc.found, addressOptions: loc.options });
}


async function orderMeasure(ctx: FlowCtx, placeId: string, days: number, date: string, slots: ChatSlotsEvent): Promise<FlowResult> {
  const { data, sessionId, lang, newId } = ctx;
  const d = await data.getPlace(placeId, undefined, lang);
  const o = await data.orderMeasurement(sessionId, { placeId, days: days as 1 | 3 | 7 | 30, startDate: date });
  const card = simulateCard(newId(), lang, o.measurementId);
  return { text: t(lang, "scheduledIntro", { title: d.title, days, date }), cards: [card], slots, analyzed: o };
}

async function simulate(ctx: FlowCtx, measurementId: string, slots: ChatSlotsEvent): Promise<FlowResult> {
  const m = await ctx.data.simulateMeasurement(ctx.sessionId, measurementId, ctx.lang);
  const out = [cards.measureResultCard(ctx.newId(), m)];
  return { text: narrate(out, ctx.lang), cards: out, slots, analyzed: m };
}

/** После результата: правила по словам (фолбэк); live.ts вместо этого зовёт Sonnet с инструментами. */
async function followUp(ctx: FlowCtx, message: string, slots: Slots): Promise<FlowResult> {
  const { data, lang, newId } = ctx;
  const ev = progress(slots, "analyze");
  const sl = lastOf(ctx.history, "shortlist");
  const place = lastOf(ctx.history, "place");
  const idx = ordinalIndex(message);
  const placeId = ctx.context?.placeId ?? sl?.places[Math.max(0, idx)]?.placeId ?? place?.place.placeId;
  const base: FlowResult = { text: "", cards: [], slots: ev, freeform: true };
  const mId = ctx.context?.measurementId;
  // Чат места с замером: вопрос про поток/людей/выходные — карточка результата замера.
  if (mId && (INTENT.measure.test(message) || INTENT.flow.test(message))) {
    const m = await data.getMeasurement(mId, lang);
    const out = [cards.measureResultCard(newId(), m)];
    // Про выходные и пик отвечает вывод замера (пик и разница будни/выходные из данных), а не будний трафик.
    const text = m.verdict && INTENT.weekendOrPeak.test(message) ? `${m.verdict}.` : narrate(out, lang);
    return { ...base, cards: out, text, analyzed: m };
  }
  if (INTENT.passport.test(message)) {
    const pp = lastOf(ctx.history, "passport");
    if (pp) return { ...base, cards: [cards.passportCard(newId(), await data.getPassport(pp.passport.passportId, lang))], text: narrate([], lang) };
  }
  if (INTENT.measure.test(message) && placeId) {
    const out = [cards.measureOfferCard(newId(), placeId, await data.getMeasureOptions(placeId, lang))];
    return { ...base, cards: out, text: narrate(out, lang) };
  }
  if (placeId) {
    const d = await data.getPlace(placeId, ctx.context?.format ?? sl?.format, lang);
    const out = [cards.placeCard(newId(), d)];
    return { ...base, cards: out, text: narrate(out, lang), analyzed: d };
  }
  return { ...base, text: t(lang, "genericIntro") };
}
