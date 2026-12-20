// Детерминированный движок чата: интервью (docs/09) + действия по кнопкам. Работает без LLM (фолбэк и демо),
// live.ts добавляет поверх Haiku-извлечение слотов и текст Sonnet. Карточки — только из DataSource.
import type { Card, CardAction, ChatContext, ChatSlotsEvent, Format, Lang, Slots } from "@nuqta/contracts";
import { pointPlaceId } from "@nuqta/places";
import type { DataSource } from "@/lib/data";
import * as cards from "./cards";
import {
  applyAnswer, canAnalyze, extractRules, namedFormats, nextSlot, parsedFields, progress, questionCard, simulateCard, SKIP_VALUE, SKIPPABLE,
  startDateCard, toShortlistRequest, type SlotName,
} from "./interview";
import { orderOnce, orderProblem, ownMeasurement } from "./order";
import { DONT_KNOW_RE, normApostrophes, WHY_RE } from "./text";
import { MIN_DAYS } from "@nuqta/measure";
import { narrate, whyText } from "./narrate";
import type { Geocoder } from "./parse";
import { INTERVIEW } from "./prompts/interview-text";
import { INTENT, ordinalIndex } from "./prompts/lexicon";
import { detectDistricts } from "./parse";
import { landmarkPhrase } from "@/lib/geo/landmark";
import { fmtNum, t } from "./prompts/strings";
import type { StoredMessage } from "./store";
import { salesBotOn } from "@/lib/flags";
import * as sales from "./sales";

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
  /** КП на замер (amal-patch-02): turn.ts просит Sonnet переписать текст и pitch, числа проверяются. */
  sales?: { offer: sales.Offer; placeTitle?: string };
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
const INTERVIEW_SLOTS = new Set<string>(["format", "area", "address", "rentBudget", "sqm", "hours", "areaM2", "freeFrom"]);
/** Вопрос интервью, на который сейчас отвечают. Вопросы профиля, «соберу профиль?», даты замера — не интервью. */
const interviewPending = (history: StoredMessage[]): string | undefined => {
  const p = pendingSlot(history);
  return p && INTERVIEW_SLOTS.has(p) ? p : undefined;
};
/** Слоты, на которые человек ответил «не знаю» (текстом или чипсой) с последнего результата: второй раз не спрашиваем. */
export function skippedSlots(history: StoredMessage[]): Set<string> {
  const out = new Set<string>();
  let asked: string | undefined;
  for (const m of history) {
    if (m.role === "bot") {
      if (m.cards.some((c) => ANALYSIS_CARDS.has(c.type))) out.clear();
      const q = m.cards.find((c) => c.type === "question");
      asked = q?.type === "question" ? q.slot : undefined;
    } else if (asked && SKIPPABLE.has(asked as SlotName) && DONT_KNOW_RE.test(normApostrophes(m.text))) out.add(asked);
  }
  return out;
}
/** Формат, под который считаем место: тред → интервью → последний шорт-лист. Нет — undefined (не кофейня молча). */
export function formatOf(ctx: Pick<FlowCtx, "context" | "history">, slots: Slots): Format | undefined {
  if (ctx.context?.format) return ctx.context.format;
  if (slots.format && slots.format !== "other") return slots.format;
  return lastOf(ctx.history, "shortlist")?.format;
}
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
type InterviewFlags = { retryAddress?: boolean; found?: string; addressOptions?: string[]; skipped?: Set<string>; formatSkip?: boolean };
async function interview(ctx: FlowCtx, slots: Slots, force = false, flags: InterviewFlags = {}): Promise<FlowResult> {
  const r = await interviewInner(ctx, slots, force, flags);
  if (!flags.found) return r;
  const note = INTERVIEW[ctx.lang].addressFound.replace("{place}", flags.found);
  return { ...r, text: r.text ? `${note}\n\n${r.text}` : note };
}

async function interviewInner(ctx: FlowCtx, slots: Slots, force: boolean, flags: InterviewFlags): Promise<FlowResult> {
  const asked = askedSinceResult(ctx.history);
  const slot = force ? null : nextSlot(slots, asked, flags.skipped ?? skippedSlots(ctx.history));
  const mustAsk = !canAnalyze(slots);
  if (slot || mustAsk) {
    const which = slot ?? (slots.mode === "landlord" ? (!slots.address ? "address" : !slots.areaM2 ? "areaM2" : "freeFrom") : slots.mode === "address" && !slots.point ? "address" : "format");
    const card = questionCard(ctx.newId(), which, ctx.lang, ctx.today, {
      retryAddress: flags.retryAddress, addressOptions: flags.addressOptions, otherFormat: slots.format === "other",
      ...(flags.formatSkip && which === "format" ? { formatSkip: t(ctx.lang, "formatSkip") } : {}),
    });
    return { text: card.type === "question" ? card.text : "", cards: [card], slots: progress(slots, "collect") };
  }
  return analyze(ctx, slots);
}

export async function flowTurn(ctx: FlowCtx, rawMessage: string, action: CardAction | undefined, incoming: Slots): Promise<FlowResult> {
  // Узбекский апостроф (ʻ ’ …) → ' до любых регулярок (аудит #23).
  const message = normApostrophes(rawMessage);
  if (!salesBotOn()) return baseTurn(ctx, message, action, incoming);
  const s = await salesTurn(ctx, message, action, incoming);
  if (s) return s;
  return offerProfileAfterResult(ctx, await baseTurn(ctx, message, action, incoming));
}

// ── amal-patch-02: бот-консультант (docs/11), только при SALES_BOT ──────────────────────────────────────────

/** Где ставить камеру: место из чата места, последняя карточка места или первое место шорт-листа. */
function targetPlace(ctx: FlowCtx): { placeId: string; title?: string } | undefined {
  if (ctx.context?.placeId) return { placeId: ctx.context.placeId };
  const pl = lastOf(ctx.history, "place");
  if (pl) return { placeId: pl.place.placeId, title: pl.place.title };
  const sl = lastOf(ctx.history, "shortlist");
  const top = sl?.places[0];
  return top ? { placeId: top.placeId, title: top.title } : undefined;
}
const askedProfileOffer = (h: StoredMessage[]) => cardsOf(h).some((c) => c.type === "question" && c.slot === sales.OFFER_SLOT);
const extensionOffered = (h: StoredMessage[], measurementId: string) =>
  cardsOf(h).some((c) => c.type === "measure_offer" && c.measurementId === measurementId);

/** После первого результата один раз спросить «соберу профиль?». Отказ — больше сам не предлагает. */
function offerProfileAfterResult(ctx: FlowCtx, r: FlowResult): FlowResult {
  const result = r.cards.some((c) => c.type === "shortlist" || c.type === "place");
  if (!result || askedProfileOffer(ctx.history) || !sales.nextProfileKey(r.slots.slots.profile)) return r;
  return { ...r, cards: [...r.cards, sales.profileOfferCard(ctx.newId(), ctx.lang)] };
}

async function salesTurn(ctx: FlowCtx, message: string, action: CardAction | undefined, incoming: Slots): Promise<FlowResult | null> {
  const { lang, newId } = ctx;
  let slots: Slots = { ...incoming };
  const ev = () => progress(slots, "analyze");
  const ask = (key: sales.ProfileKey): FlowResult => {
    const card = sales.profileQuestionCard(newId(), key, lang);
    return { text: card.type === "question" ? card.text : "", cards: [card], slots: ev() };
  };
  const step = async (): Promise<FlowResult> => {
    const key = sales.nextProfileKey(slots.profile);
    return key ? ask(key) : finishProfile(ctx, slots);
  };
  const p = action?.payload ?? {};
  const simId = action?.kind === "simulate_measure" ? str(p.measurementId) : action?.kind === "answer" && str(p.slot) === "simulate" ? str(p.value) : undefined;
  if (simId) return simulateWithUpsell(ctx, simId, slots);
  if (action?.kind === "answer") {
    const slot = str(p.slot), value = str(p.value);
    if (slot === sales.OFFER_SLOT) {
      if (value === "yes") return step();
      return { text: sales.profileLaterText(lang), cards: [], slots: ev() };
    }
    if (slot?.startsWith(`${sales.PROFILE_SLOT}.`) && value) {
      slots = sales.applyProfileAnswer(slots, slot.slice(sales.PROFILE_SLOT.length + 1), value, lang);
      return step();
    }
    return null;
  }
  if (action?.kind === "edit_field" && str(p.key) === "profile") {
    slots = { ...slots, profile: undefined };
    return step();
  }
  if (action?.kind === "offer_measure" && p.profile) return finishProfile(ctx, slots);
  if (action?.kind === "order_measure" && str(p.measurementId) && Number(p.extendToDays) === 7) {
    // Продление: сохранить его в данных из чата нельзя — честно говорим, а не «принято» (аудит #7). Чужой id — не наш замер.
    if (!(await ownMeasurement(ctx.data, ctx.sessionId, str(p.measurementId)!))) return { text: t(lang, "measurementNotFound"), cards: [], slots: ev() };
    return { text: sales.extensionDoneText(lang), cards: [], slots: ev() };
  }
  if (action) return null;
  // Свободный текст: ответ на вопрос профиля или «сколько стоит замер / профиль бизнеса».
  const pending = pendingSlot(ctx.history);
  if (pending?.startsWith(`${sales.PROFILE_SLOT}.`) && message.trim()) {
    slots = sales.applyProfileAnswer(slots, pending.slice(sales.PROFILE_SLOT.length + 1), message, lang);
    return step();
  }
  // «Соберу профиль?» — ответ текстом «да» / «потом». Другой текст — обычный вопрос, не интервью (аудит #24).
  if (pending === sales.OFFER_SLOT) {
    if (sales.OFFER_YES_RE.test(message)) return step();
    if (sales.OFFER_LATER_RE.test(message)) return { text: sales.profileLaterText(lang), cards: [], slots: ev() };
  }
  // Чат места — уже результат (место на экране): «профиль бизнеса» сразу в профиль.
  if ((hadResult(ctx.history) || ctx.context) && sales.SALES_INTENT.test(message)) return step();
  return null;
}

/** Результат замера; 3 будних дня, а выходные важны — одно предложение продлить (не чаще раза на замер). */
async function simulateWithUpsell(ctx: FlowCtx, measurementId: string, slots: Slots): Promise<FlowResult> {
  const { lang, newId } = ctx;
  const m = await ctx.data.simulateMeasurement(ctx.sessionId, measurementId, lang).catch(() => null);
  if (!m) return { text: t(lang, "measurementNotFound"), cards: [], slots: progress(slots, "analyze") };
  const out: Card[] = [cards.measureResultCard(newId(), m)];
  const placeId = m.placeId ?? targetPlace(ctx)?.placeId;
  const upsell = !!placeId && sales.shouldOfferExtension(m, slots) && !extensionOffered(ctx.history, m.measurementId);
  if (!upsell) return { text: narrate(out, lang), cards: out, slots: progress(slots, "analyze"), analyzed: m };
  const res = out[0]!;
  const peakText = res.type === "measure_result" ? res.summary.peak.value : undefined;
  out.push(sales.extensionCard(newId(), placeId!, m.measurementId, lang));
  return { text: sales.extensionText(lang, peakText ? String(peakText) : "—"), cards: out, slots: progress(slots, "analyze") };
}

/** Профиль готов: карточка профиля + КП (measure_offer с ★ и pitch). Текст — шаблон, turn.ts отдаёт его Sonnet. */
function finishProfile(ctx: FlowCtx, slots: Slots): FlowResult {
  const { lang, newId } = ctx;
  const place = targetPlace(ctx);
  const offer = sales.offerMeasurement(slots, lang);
  const out: Card[] = [sales.businessProfileCard(newId(), slots, lang, place?.title ?? "", place?.placeId)];
  if (place) out.push(sales.offerCard(newId(), place.placeId, offer, sales.templatePitch(slots, offer, lang, place.title)));
  return { text: sales.templateOfferText(offer, lang), cards: out, slots: progress(slots, "analyze"), sales: { offer, placeTitle: place?.title } };
}

async function baseTurn(ctx: FlowCtx, message: string, action: CardAction | undefined, incoming: Slots): Promise<FlowResult> {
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
        // Чат места: выбрали формат — сразу место под этот формат, без интервью.
        if (inPlace) return followUp(ctx, "", slots);
        const loc = await locate(slots, ctx.geocode);
        slots = loc.failed ? { ...loc.slots, address: undefined } : loc.slots;
        const skipped = skippedSlots(ctx.history);
        if (value === SKIP_VALUE) skipped.add(slot);
        return interview(ctx, slots, false, { retryAddress: loc.failed, found: loc.found, addressOptions: loc.options, skipped });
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
        const d = await data.getPlace(id, formatOf(ctx, slots), lang);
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
        if (days < MIN_DAYS) return reply([cards.measureOfferCard(newId(), id, await data.getMeasureOptions(id, lang))], t(lang, "orderMinDays", { min: MIN_DAYS }));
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
        const m = await data.getMeasurement(id, lang).catch(() => null);
        if (!m) return reply([], t(lang, "measurementNotFound"));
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
  const pending = interviewPending(ctx.history);
  const before = JSON.stringify(slots);
  slots = extractRules(message, slots, pending);
  // Haiku-слоты — только в интервью главного чата: в чате места и на вопросы после результата хватает правил (аудит #25).
  if (ctx.extract && !inPlace && (pending || !hadResult(ctx.history))) slots = await ctx.extract(message, slots, pending).catch(() => slots);
  // Ориентир вместо района («у метро Ойбек», «рядом с рынком Чорсу»): район берём у геокодера, а не оставляем прежний.
  // Только явный ориентир: «у меня бюджет…» в Nominatim не уходит.
  const where = landmarkPhrase(message);
  if (where && (slots.mode ?? "pick") === "pick" && ctx.geocode && detectDistricts(message).length === 0) {
    const hit = await ctx.geocode(where).catch(() => null);
    const area = hit?.district ? detectDistricts(hit.district) : [];
    if (area.length) slots = { ...slots, area };
  }
  // «Почему кофейня?» — вопрос про формат, а не смена формата: прежний формат не трогаем.
  if (WHY_RE.test(message) && hadResult(ctx.history)) slots = { ...slots, format: (JSON.parse(before) as Slots).format };
  const changed = JSON.stringify(slots) !== before;

  if (inPlace) return followUp(ctx, message, slots);
  if (hadResult(ctx.history) && !pending && !(changed && (slots.format !== JSON.parse(before).format || JSON.stringify(slots.area) !== JSON.stringify(JSON.parse(before).area)))) {
    return followUp(ctx, message, slots);
  }
  const loc = await locate(slots, ctx.geocode);
  slots = loc.failed ? { ...loc.slots, address: undefined } : loc.slots;
  // «Не знаю» на вопрос интервью: пропускаемый слот пропускаем (с чипсой), формат — спрашиваем другими словами (аудит #22).
  const skipped = skippedSlots(ctx.history);
  const dontKnow = !!pending && JSON.stringify(slots) === before && DONT_KNOW_RE.test(message);
  if (dontKnow && SKIPPABLE.has(pending as SlotName)) skipped.add(pending!);
  return interview(ctx, slots, false, { retryAddress: loc.failed, found: loc.found, addressOptions: loc.options, skipped, formatSkip: dontKnow && pending === "format" });
}


/** Заказ по кнопкам: срок от MIN_DAYS, дата настоящая и не в прошлом, повтор (двойной клик, «Повторить») — тот же заказ. */
async function orderMeasure(ctx: FlowCtx, placeId: string, days: number, date: string, slots: ChatSlotsEvent): Promise<FlowResult> {
  const { data, sessionId, lang, newId } = ctx;
  const problem = orderProblem(days, date, ctx.today);
  if (problem === "minDays") {
    return { text: t(lang, "orderMinDays", { min: MIN_DAYS }), cards: [cards.measureOfferCard(newId(), placeId, await data.getMeasureOptions(placeId, lang))], slots };
  }
  if (problem === "badDate") return { text: t(lang, "orderBadDate"), cards: [startDateCard(newId(), lang, ctx.today, { placeId, days })], slots };
  const d = await data.getPlace(placeId, ctx.context?.format, lang);
  const o = await orderOnce(data, sessionId, { placeId, days: days as 3 | 7 | 30, startDate: date });
  const card = simulateCard(newId(), lang, o.measurementId);
  const text = t(lang, o.duplicate ? "orderDuplicate" : "scheduledIntro", { title: d.title, days, date });
  return { text, cards: [card], slots, analyzed: { measurementId: o.measurementId, status: o.status } };
}

async function simulate(ctx: FlowCtx, measurementId: string, slots: ChatSlotsEvent): Promise<FlowResult> {
  const m = await ctx.data.simulateMeasurement(ctx.sessionId, measurementId, ctx.lang).catch(() => null);
  if (!m) return { text: t(ctx.lang, "measurementNotFound"), cards: [], slots };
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
  if (mId && (INTENT.measure.test(message) || INTENT.flow.test(message)) && !WHY_RE.test(message)) {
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
    const format = formatOf(ctx, slots);
    // Формат неизвестен — не считаем молча под кофейню, а спрашиваем (аудит #3).
    if (!format) {
      const card = questionCard(newId(), "format", lang, ctx.today);
      return { ...base, cards: [{ ...card, text: t(lang, "formatAsk") } as Card], text: t(lang, "formatAsk"), freeform: false };
    }
    const d = await data.getPlace(placeId, format, lang);
    // «Почему кофейня?», «почему?» — доводы из компонентов оценки, а не повтор карточки (аудит #20).
    if (WHY_RE.test(message)) {
      const shown = !!ctx.context || cardsOf(ctx.history).some((c) => c.type === "place" && c.place.placeId === d.placeId);
      const out = shown ? [] : [cards.placeCard(newId(), d)];
      return { ...base, cards: out, text: whyText(d, lang, format, namedFormats(message).length > 0), analyzed: d };
    }
    const out = [cards.placeCard(newId(), d)];
    return { ...base, cards: out, text: narrate(out, lang), analyzed: d };
  }
  return { ...base, text: t(lang, "genericIntro") };
}
