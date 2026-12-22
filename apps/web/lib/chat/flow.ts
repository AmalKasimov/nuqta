// Детерминированный движок чата: интервью (docs/09) + действия по кнопкам. Работает без LLM (фолбэк и демо),
// live.ts добавляет поверх Haiku-извлечение слотов и текст Sonnet. Карточки — только из DataSource.
import type { Card, CardAction, ChatContext, ChatSlotsEvent, Format, Lang, MeasureOptionsResponse, MeasurementDetail, Slots } from "@nuqta/contracts";
import { pointPlaceId } from "@nuqta/places";
import type { DataSource } from "@/lib/data";
import * as cards from "./cards";
import {
  addressInText, applyAnswer, canAnalyze, extractRules, namedFormats, nextSlot, parsedFields, progress, questionCard, simulateCard, SKIP_VALUE, SKIPPABLE,
  startDateCard, toShortlistRequest, type SlotName,
} from "./interview";
import { orderOnce, orderProblem, ownMeasurement } from "./order";
import { DONT_KNOW_RE, normApostrophes, WHY_RE } from "./text";
import { EXTEND_3_TO_7_UZS, MIN_DAYS } from "@nuqta/measure";
import { narrate, whyText } from "./narrate";
import type { Geocoder } from "./parse";
import { INTERVIEW } from "./prompts/interview-text";
import { DISTRICT_LABEL, EXTEND_RE, HOUR_WINDOWS, INTENT, ONE_DAY_RE, PICK_INTENT_RE, PRICE_RE, RESCHEDULE_RE, ordinalIndex, otherCity } from "./prompts/lexicon";
import { detectDistricts } from "./parse";
import { knownLandmark, landmarkPhrase } from "@/lib/geo/landmark";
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
    } else if (asked && SKIPPABLE.has(asked as SlotName)) {
      // На вопрос ответили (чипсой, «не знаю» или словами, которые не легли в слот) — повторно не спрашиваем (QA 20.12, M2).
      // Заполненный слот nextSlot и так пропускает; пустой после ответа — «неизвестно».
      out.add(asked);
    }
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
/** Район и город в подписи — на языке чата: «Mirobod Tumani» → «Мирабадский район», «Toshkent» → «Ташкент» (QA 20.12, M3). */
const shortPlace = (displayName: string, lang: Lang = "ru") => displayName.split(",").map((x) => x.trim()).filter((x) => x && !/^\d{6}$/.test(x)).slice(0, 4)
  .map((x) => {
    const d = /tumani|район|district/i.test(x) ? detectDistricts(x)[0] : undefined;
    if (d) return DISTRICT_LABEL[lang][d] ?? x;
    return lang === "ru" && /^(?:toshkent|tashkent)(?:\s+shahri)?$/i.test(x) ? "Ташкент" : lang === "en" && /^toshkent(?:\s+shahri)?$/i.test(x) ? "Tashkent" : x;
  }).join(", ");

async function locate(slots: Slots, geocode?: Geocoder, lang: Lang = "ru"): Promise<{ slots: Slots; failed: boolean; found?: string; options?: string[] }> {
  if (!slots.address || slots.point || !geocode) return { slots, failed: false };
  const hit = await geocode(slots.address).catch(() => null);
  if (hit?.lat === undefined || hit.lon === undefined) return { slots, failed: true, ...(hit?.options?.length ? { options: hit.options } : {}) };
  const found = shortPlace(hit.displayName, lang) + (hit.approx ? " ≈" : "");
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
        const loc = await locate(slots, ctx.geocode, lang);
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
        // Только замер этой сессии (или демо): чужой id — «не нашёл» (QA API 20.12).
        const m = await data.getMeasurement(id, lang, ctx.sessionId).catch(() => null);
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
  const before: Slots = JSON.parse(JSON.stringify(slots)) as Slots;
  // Считаем только Ташкент: «кофейня в Самарканде» — честно, а не подбор в Ташкенте молча (QA 20.12).
  if (!inPlace && otherCity(message) && detectDistricts(message).length === 0) return reply([], t(lang, "onlyTashkent"));
  slots = extractRules(message, slots, pending);
  // Haiku-слоты — только в интервью главного чата: в чате места и на вопросы после результата хватает правил (аудит #25).
  if (ctx.extract && !inPlace && (pending || !hadResult(ctx.history))) slots = await ctx.extract(message, slots, pending).catch(() => slots);
  // Чат места: слоты интервью не меняем — «сколько людей в обед?» не ответ на вопрос о часах работы (QA 20.12, M6). Только формат.
  if (inPlace) return followUp(ctx, message, { ...before, ...(slots.format !== before.format && slots.format ? { format: slots.format } : {}) });

  // «Не знаю» на пропускаемый вопрос — ответ «неизвестно» на ЭТОТ вопрос, а не «подберите район» или что-то ещё (QA 20.12, M2).
  const dontKnow = !!pending && DONT_KNOW_RE.test(message) && message.trim().length <= 40;
  if (dontKnow && SKIPPABLE.has(pending as SlotName) && pending !== "area") slots = { ...before };

  // Адрес текстом («нет, у меня свой адрес: Амира Темура 15») и «подберите места в Юнусабаде» — смена режима (QA 20.12, C1, M4).
  const addr = pending !== "address" ? addressInText(message) : undefined;
  const wasOwn = before.mode === "address" || before.mode === "landlord";
  const wantsPick = !addr && PICK_INTENT_RE.test(message) && (wasOwn || slots.mode === "address");
  if (wantsPick) {
    slots = { ...slots, mode: "pick" };
    delete slots.address; delete slots.point;
  } else if (addr) {
    slots = { ...slots, mode: "address", address: addr };
    delete slots.point;
  }

  // Ориентир («у метро Ойбек», «рядом с рынком Чорсу», «возле Tashkent City») в подборе — район (и подпись на языке чата),
  // а не «мой адрес» (QA 20.12, M3). Только явный ориентир: «у меня бюджет…» в Nominatim не уходит.
  let found: string | undefined;
  const known = knownLandmark(message);
  const where = known ? undefined : landmarkPhrase(message);
  const pickMode = !wasOwn && !addr && pending !== "address";
  if ((known || where) && pickMode && detectDistricts(known ? message.replace(known.phrase, " ") : message).length === 0) {
    // Haiku видел ориентир как «адрес» и ставил режим «мой адрес» — в подборе это район, не точка.
    if (slots.mode === "address") {
      slots = { ...slots };
      if (before.mode) slots.mode = before.mode; else delete slots.mode;
      delete slots.address; delete slots.point;
    }
    const district = known?.district ?? (where && ctx.geocode ? detectDistricts((await ctx.geocode(where).catch(() => null))?.district ?? "")[0] : undefined);
    if (district) {
      slots = { ...slots, area: [district] };
      found = t(lang, "landmarkFound", { place: known ? (lang === "en" ? known.uz.replace(/ bozori$/, " market").replace(/ metrosi$/, " metro") : known[lang]) : where!, district: DISTRICT_LABEL[lang][district] ?? district });
    }
  } else if (known && slots.mode === "address" && slots.address && !slots.point && knownLandmark(slots.address)) {
    // «Мой адрес» = ориентир из таблицы: точка своя, подпись на языке чата, а не «Oybek metrosi… Mirobod Tumani».
    slots = { ...slots, point: { lat: known.lat, lon: known.lon } };
  }
  // «Почему кофейня?» — вопрос про формат, а не смена формата: прежний формат не трогаем.
  if (WHY_RE.test(message) && hadResult(ctx.history)) slots = { ...slots, format: before.format };
  if (!slots.format) delete slots.format;

  const sameArea = JSON.stringify(slots.area) === JSON.stringify(before.area);
  const newRequest = slots.format !== before.format || !sameArea || wantsPick || !!addr;
  if (hadResult(ctx.history) && !pending && !newRequest) {
    // После результата «на улице…» не переключает режим сам по себе: режим меняют адрес или «подберите».
    const keep: Slots = { ...slots };
    if (before.mode) keep.mode = before.mode; else delete keep.mode;
    return followUp(ctx, message, keep);
  }
  const loc = await locate(slots, ctx.geocode, lang);
  slots = loc.failed ? { ...loc.slots, address: undefined } : loc.slots;
  const knownAddr = slots.mode === "address" && slots.address ? knownLandmark(slots.address) : undefined;
  // Вопрос, на который сейчас ответили, второй раз не задаём — ответ «не знаю» или не распознан (QA 20.12, M2).
  const skipped = skippedSlots(ctx.history);
  if (pending && SKIPPABLE.has(pending as SlotName) && slots[pending as SlotName] === undefined) skipped.add(pending);
  const r = await interview(ctx, slots, false, {
    retryAddress: loc.failed, found: knownAddr ? knownAddr[lang] : loc.found, addressOptions: loc.options, skipped,
    formatSkip: dontKnow && pending === "format" && !slots.format,
  });
  return found ? { ...r, text: r.text ? `${found}\n\n${r.text}` : found } : r;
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

/** Место, о котором спрашивают: тред → последний результат (карточка места новее шорт-листа — она) → шорт-лист по номеру. */
function placeInFocus(ctx: FlowCtx, message: string): string | undefined {
  if (ctx.context?.placeId) return ctx.context.placeId;
  const sl = lastOf(ctx.history, "shortlist");
  const idx = ordinalIndex(message);
  const named = idx > 0 || /перв|birinchi|\bfirst\b/i.test(message);
  const latest = cardsOf(ctx.history).reverse().find((c) => c.type === "place" || c.type === "shortlist");
  // «Мой адрес» после старого шорт-листа: вопрос про свой адрес, а не про первое место прежнего подбора (QA 20.12, M10).
  if (latest?.type === "place" && !named) return latest.place.placeId;
  return sl?.places[Math.max(0, idx)]?.placeId ?? lastOf(ctx.history, "place")?.place.placeId;
}

const MEASURE_WORD_RE = /замер|камер|o'lchov|kamera|measure|camera/i;
const HOW_MANY_RE = /сколько|скольк|людей|человек|поток|проход|qancha|nechta|odam|oqim|how many|people|traffic/i;

/** «Сколько людей проходит в обед?» — почасовые значения окна из замера, а не дневной итог (QA 20.12, M6). */
function hourWindowText(m: MeasurementDetail, w: (typeof HOUR_WINDOWS)[number], lang: Lang): string {
  const unit = lang === "uz" ? "kishi/soat" : lang === "en" ? "people/h" : "чел./ч";
  const row = (r: (number | null)[]) => {
    const vals: string[] = [];
    for (let h = w.from; h < w.to; h++) {
      const v = r[h - 7];
      if (typeof v === "number") vals.push(`${String(h).padStart(2, "0")}:00 — ${fmtNum(v)} ${unit}`);
    }
    return vals.join(", ");
  };
  const wd = row(m.hourly.weekday), we = row(m.hourly.weekend);
  if (!wd && !we) return t(lang, "measureNoWindow", { window: w[lang] });
  const parts = [wd ? `${lang === "uz" ? "ish kunlari" : lang === "en" ? "on weekdays" : "в будни"} ${wd}` : "", we ? `${lang === "uz" ? "dam olish kunlari" : lang === "en" ? "on weekends" : "в выходные"} ${we}` : ""].filter(Boolean);
  return t(lang, "measureWindow", { window: w[lang], hours: parts.join("; ") });
}

/** Тарифы замера одной строкой: «3 дня — 490 000 сум, неделя — 790 000 сум». Цены — из getMeasureOptions. */
function priceListText(r: MeasureOptionsResponse, lang: Lang): string {
  const cur = lang === "uz" ? "so'm" : lang === "en" ? "UZS" : "сум";
  // С SALES_BOT цены в сумах (priceUzs), без него — Fact price в $ (тариф из БД): показываем то, что есть.
  const list = r.options
    .map((o) => typeof o.priceUzs === "number" ? `${o.label} — ${fmtNum(o.priceUzs)} ${cur}`
      : o.price.unit === "$" ? `${o.label} — $${fmtNum(Number(o.price.value))}` : `${o.label} — ${fmtNum(Number(o.price.value))} ${o.price.unit ?? ""}`.trim())
    .join(", ");
  return t(lang, "priceList", { list, min: MIN_DAYS });
}

/** После результата: правила по словам (фолбэк); live.ts вместо этого зовёт модель с инструментами. */
async function followUp(ctx: FlowCtx, message: string, slots: Slots): Promise<FlowResult> {
  const { data, lang, newId, sessionId } = ctx;
  const ev = progress(slots, "analyze");
  const placeId = placeInFocus(ctx, message);
  const base: FlowResult = { text: "", cards: [], slots: ev, freeform: true };
  // Точный ответ из данных — модели не отдаём: она отвечала дневным итогом и шаблонами (QA 20.12, M6, M7, мелочи).
  // analyzed не передаём: иначе turn.ts отдаёт точный ответ в modelSay, и модель пересказывает его дневным итогом.
  const exact = (text: string, out: Card[] = [], _analyzed?: unknown): FlowResult => ({ ...base, text, cards: out, freeform: false });
  const mId = ctx.context?.measurementId;
  const measured = !!mId || cardsOf(ctx.history).some((c) => c.type === "measure_result");

  // «Можно перенести замер на 26 декабря?» — перенос в чате не поддерживается: честно, без второго заказа (QA 20.12, M7).
  if (RESCHEDULE_RE.test(message) && (MEASURE_WORD_RE.test(message) || /\d/.test(message))) {
    const list = await data.listMeasurements(sessionId).catch(() => ({ items: [] }));
    const own = list.items.filter((m) => m.status === "scheduled" && (!placeId || m.placeId === placeId)).at(-1);
    if (own) return exact(t(lang, "rescheduleNo", { date: own.day }));
  }
  if (mId) {
    const m = await data.getMeasurement(mId, lang, sessionId).catch(() => null);
    if (!m) return exact(t(lang, "measurementNotFound"));
    const w = HOUR_WINDOWS.find((x) => x.re.test(message));
    if (w && HOW_MANY_RE.test(message)) return exact(hourWindowText(m, w, lang), [], m);
    // «Стоит ли продлевать?» — из данных замера: выходные есть или нет, и предложение продления (QA 20.12, M6).
    if (EXTEND_RE.test(message)) {
      const noWeekend = m.hourly.weekend.every((v) => v === null);
      if (m.days < 7 && noWeekend) {
        return exact(t(lang, "extendYes", { days: m.days, price: fmtNum(EXTEND_3_TO_7_UZS) }), [sales.extensionCard(newId(), placeId ?? m.placeId ?? "", m.measurementId, lang)], m);
      }
      return exact(t(lang, "extendNo", { days: m.days }), [], m);
    }
    // Чат места с замером: вопрос про поток/людей/выходные — карточка результата замера.
    if ((INTENT.measure.test(message) || INTENT.flow.test(message)) && !WHY_RE.test(message) && !PRICE_RE.test(message)) {
      const out = [cards.measureResultCard(newId(), m)];
      // Про выходные и пик отвечает вывод замера (пик и разница будни/выходные из данных), а не будний трафик.
      const text = m.verdict && INTENT.weekendOrPeak.test(message) ? `${m.verdict}.` : narrate(out, lang);
      return { ...base, cards: out, text, analyzed: m };
    }
  }
  if (INTENT.passport.test(message)) {
    const pp = lastOf(ctx.history, "passport");
    if (pp) return { ...base, cards: [cards.passportCard(newId(), await data.getPassport(pp.passport.passportId, lang))], text: narrate([], lang) };
  }
  if ((MEASURE_WORD_RE.test(message) || INTENT.measure.test(message)) && placeId) {
    const opts = await data.getMeasureOptions(placeId, lang);
    const out = [cards.measureOfferCard(newId(), placeId, opts)];
    // «Сколько стоит замер камерой?» — цены тарифов, а не вопрос профиля (QA 20.12).
    if (PRICE_RE.test(message)) return exact(priceListText(opts, lang), out);
    // «Замер на 1 день» — меньше 3 дней не ставим, объясняем почему.
    if (ONE_DAY_RE.test(message)) return exact(t(lang, "orderMinDays", { min: MIN_DAYS }), out);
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
      return { ...base, cards: out, text: whyText(d, lang, format, namedFormats(message).length > 0, { measured }), analyzed: d };
    }
    const out = [cards.placeCard(newId(), d)];
    return { ...base, cards: out, text: narrate(out, lang), analyzed: d };
  }
  return { ...base, text: t(lang, "genericIntro") };
}
