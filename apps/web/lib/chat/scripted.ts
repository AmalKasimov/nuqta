// Демо-режим: тот же сценарий v7 из @nuqta/fixtures без Claude и без БД.
// parsed → shortlist → place EVOS → measure_offer → measure_result → passport.
import type { Card, CardAction, Lang } from "@nuqta/contracts";
import * as fx from "@nuqta/fixtures";
import * as cards from "./cards";
import { narrate } from "./narrate";
import { parseRequest } from "./parse";
import { INTENT } from "./prompts/lexicon";
import type { StoredMessage } from "./store";

export type TurnResult = { text: string; cards: Card[] };
type Input = { message: string; action?: CardAction; history: StoredMessage[]; lang: Lang; newId: () => string };

const NEXT: Record<Card["type"], Card["type"]> = {
  parsed: "shortlist", question: "shortlist", shortlist: "place", place: "measure_offer",
  measure_offer: "measure_result", measure_result: "passport", passport: "passport",
};

function lastCardType(history: StoredMessage[]): Card["type"] | undefined {
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i];
    if (m?.role === "bot" && m.cards.length) return m.cards.at(-1)?.type;
  }
  return undefined;
}

function intent(message: string, action: CardAction | undefined, history: StoredMessage[]): Card["type"] | "start" {
  if (action) {
    switch (action.kind) {
      case "open_place": return "place";
      case "offer_measure": return "measure_offer";
      case "order_measure": case "open_measurement": return "measure_result";
      case "share_passport": return "passport";
    }
  }
  if (INTENT.passport.test(message)) return "passport";
  if (INTENT.order.test(message) && lastCardType(history) === "measure_offer") return "measure_result";
  if (INTENT.measure.test(message)) return "measure_offer";
  const last = lastCardType(history);
  if (!last) return "start";
  if (INTENT.place.test(message)) return "place";
  return NEXT[last];
}

export async function scriptedTurn({ message, action, history, lang, newId }: Input): Promise<TurnResult> {
  const step = intent(message, action, history);
  const out: Card[] = [];
  switch (step) {
    case "start": case "parsed": case "shortlist": case "question": {
      const parsed = await parseRequest(message, lang);
      const { request, response } = fx.shortlistCoffeeChilonzor;
      // Сценарий v7: чего нет в тексте, подставляем из фикстуры как «предложено».
      const have = new Set(parsed.fields.map((f) => f.key));
      const fields = [...parsed.fields.map((f) => ({ ...f, confirmed: true }))];
      if (!have.has("format")) fields.push({ key: "format", value: request.format, origin: "suggested", confirmed: true });
      if (!have.has("districts")) fields.push({ key: "districts", value: request.districts ?? [], origin: "suggested", confirmed: true });
      if (!have.has("rent_max_usd") && request.rentMaxUsd) fields.push({ key: "rent_max_usd", value: request.rentMaxUsd, origin: "suggested", confirmed: true });
      out.push(cards.parsedCard(newId(), { fields, missing: [] }), cards.shortlistCard(newId(), request.format, response));
      break;
    }
    case "place": {
      const wanted = typeof action?.payload.placeId === "string" ? action.payload.placeId : undefined;
      const d = fx.places.find((p) => p.placeId === wanted) ?? fx.places.find((p) => p.placeId === fx.EVOS_PLACE_ID);
      if (!d) throw new Error("fixtures: EVOS place missing");
      out.push(cards.placeCard(newId(), d));
      break;
    }
    case "measure_offer":
      out.push(cards.measureOfferCard(newId(), fx.EVOS_PLACE_ID, { options: fx.measureOptions }));
      break;
    case "measure_result":
      out.push(cards.measureResultCard(newId(), fx.measurementDemoEvos));
      break;
    case "passport":
      out.push(cards.passportCard(newId(), fx.passportKatortol.passport));
      break;
  }
  return { text: narrate(out, lang), cards: out };
}
