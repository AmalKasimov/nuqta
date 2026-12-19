// Карточки собирает бэкенд из результатов инструментов, не Claude из текста (docs/08 §1).
import type {
  Card, Format, MeasureOptionsResponse, MeasurementDetail, PassportDetail, ParseRequestResponse, PlaceDetail,
  PlaceSummary, ShortlistResponse, Fact,
} from "@nuqta/contracts";

import { measurementSummary } from "@nuqta/measure";

export type IdFn = () => string;

export const parsedCard = (id: string, r: ParseRequestResponse): Card => ({ type: "parsed", id, fields: r.fields, missing: r.missing });

export const questionCards = (newId: IdFn, r: ParseRequestResponse): Card[] =>
  r.missing.slice(0, 1).map((q) => ({ type: "question" as const, id: newId(), slot: q.key, text: q.text, options: q.options, allowFree: true }));

export const shortlistCard = (id: string, format: Format, r: ShortlistResponse): Card => ({
  type: "shortlist", id, requestId: r.requestId, format, map: r.map, places: r.places,
});

/** 3–4 факта: первый из «people», затем «nearby», «money», «district», «rent». */
export function pickFacts(d: PlaceDetail): Fact[] {
  const facts = (key: string) => d.sections.find((s) => s.key === key)?.facts ?? [];
  const head = facts("people").slice(0, 1);
  const rest = ["nearby", "money", "district", "rent"].flatMap(facts);
  return [...head, ...rest].slice(0, 4);
}

export function placeSummary(d: PlaceDetail, verdict = d.verdict): PlaceSummary {
  const placeActions: PlaceSummary["actions"] = [
    { kind: "offer_measure", payload: { placeId: d.placeId } },
    { kind: "compare", payload: { placeId: d.placeId } },
    { kind: "open_map", payload: { placeId: d.placeId } },
  ];
  return { placeId: d.placeId, title: d.title, score: d.score, verdict, facts: pickFacts(d), actions: placeActions };
}

export const placeCard = (id: string, d: PlaceDetail, verdict?: string): Card => ({ type: "place", id, place: placeSummary(d, verdict) });

export const measureOfferCard = (id: string, placeId: string, r: MeasureOptionsResponse): Card => ({
  type: "measure_offer", id, placeId, options: r.options,
});

/** Итог по стабильным ключам KPI (@nuqta/measure), не по позиции. */
export function measureResultCard(id: string, m: MeasurementDetail): Card {
  return { type: "measure_result", id, measurementId: m.measurementId, summary: measurementSummary(m) };
}

export const passportCard = (id: string, p: PassportDetail): Card => ({
  type: "passport", id,
  passport: { passportId: p.passportId, title: p.title, areaM2: p.areaM2, freeFrom: p.freeFrom, facts: p.facts, shareUrl: p.shareUrl },
});
