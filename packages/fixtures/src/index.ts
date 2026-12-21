// Фикстуры = сид БД (CLAUDE.md). Места и шорт-лист собирает @nuqta/places из data/ (живой расчёт, не копия),
// замеры и тариф — @nuqta/measure, паспорт и пользователи — data/*.json. Всё проходит zod-схемы при импорте.
import { z } from "zod";
import { EVOS_DEMO, KATORTOL_DEMO, measureOptions as renderOptions, renderMeasurement } from "@nuqta/measure";
import { buildPlace, buildShortlist, passportFacts } from "@nuqta/places";
import { loadWorld } from "@nuqta/places/node";
import { SCORE_AS_OF } from "@nuqta/score";
import {
  Fact, Format, Lang, MeasureOption, MeasurementDetail, PassportDetail, PlaceDetail, ShortlistRequest, ShortlistResponse,
} from "@nuqta/contracts";
import passportJson from "../data/passport-katortol-12.json" with { type: "json" };
import usersJson from "../data/users.json" with { type: "json" };

export const world = loadWorld();

/** Запрос демо (docs/08 §3): кофейня, Чиланзар, аренда до $700. */
export const DEMO_REQUEST: ShortlistRequest = { format: "coffee", districts: ["Chilonzor"], rentMaxUsd: 700 };
const built = buildShortlist(world, DEMO_REQUEST, "ru")!;
export const shortlistCoffeeChilonzor = z.object({ request: ShortlistRequest, response: ShortlistResponse }).parse({
  request: DEMO_REQUEST,
  response: { requestId: "req-demo-coffee-chilonzor", shortlistId: "sl-demo-coffee-chilonzor", places: built.places, map: built.map },
});
// EVOS — место демо-замера: его карточка в сиде есть всегда, даже если после PATCH-01 он не в шорт-листе.
const placeIds = [...new Set([...built.places.map((t) => t.placeId), "evos-chilanzar"])];
export const places = z.array(PlaceDetail).parse(placeIds.map((id) => buildPlace(world, id, "coffee", "ru")));

export const measurementDemoEvos = MeasurementDetail.parse(renderMeasurement(EVOS_DEMO, "ru"));
export const measurementDemoKatortol = MeasurementDetail.parse(renderMeasurement(KATORTOL_DEMO, "ru"));
export const measureOptions = z.array(MeasureOption).parse(renderOptions("ru"));

/** Паспорт в язык-нейтральном виде: факты и форматы считаются по точке при рендере. */
export const PassportRecord = z.object({
  passportId: z.string(), title: z.string(), areaM2: z.number().positive(), freeFrom: z.string(),
  lat: z.number().nullable(), lon: z.number().nullable(), shareToken: z.string(), ownerId: z.string(), placeId: z.string(),
  /** Сессия-владелец (проверка в GET /api/passports/:id). Нет — демо-паспорт сида (сессия "demo"). Наружу не уходит. */
  sessionId: z.string().optional(),
  measurementId: z.string().optional(), landlordSourceAsOf: z.string(),
  requests: PassportDetail.shape.requests,
});
export type PassportRecord = z.infer<typeof PassportRecord>;
export const passportKatortolRecord = PassportRecord.parse(passportJson);

/** Источник «данные арендодателя»: непрозрачный id, без владельца и сессии (аудит 20.12, п. 1: id утекал в публичный паспорт). */
export const LANDLORD_SOURCE_ID = "landlord";
const LANDLORD = { ru: { name: "Данные арендодателя", area: "Площадь", unit: "м²" }, uz: { name: "Ijaraga beruvchi ma'lumotlari", area: "Maydon", unit: "m²" }, en: { name: "Landlord's data", area: "Area", unit: "m²" } } as const;

/** Рендер паспорта на языке lang (без замера — его подставляет адаптер). */
export function renderPassport(r: PassportRecord, lang: Lang = "ru"): Omit<PassportDetail, "measurement"> {
  const l = LANDLORD[lang];
  const area = Fact.parse({ label: l.area, value: r.areaM2, unit: l.unit, source: { id: LANDLORD_SOURCE_ID, name: l.name, asOf: r.landlordSourceAsOf } });
  const around = r.lat !== null && r.lon !== null ? passportFacts(world, r.lat, r.lon, lang) : null;
  return {
    passportId: r.passportId, title: r.title, placeId: r.placeId, ...(around ? { areaLine: around.areaLine } : {}), areaM2: r.areaM2, freeFrom: r.freeFrom,
    facts: [area, ...(around?.facts ?? [])], shareUrl: `/p/${r.shareToken}`,
    formats: around?.formats ?? [], requests: r.requests,
  };
}

export const passportKatortol = {
  passport: PassportDetail.parse({ ...renderPassport(passportKatortolRecord, "ru"), measurement: measurementDemoKatortol }),
  placeId: passportKatortolRecord.placeId,
  shareToken: passportKatortolRecord.shareToken,
  ownerId: passportKatortolRecord.ownerId,
};
export const users = z
  .array(z.object({ id: z.string(), name: z.string(), role: z.enum(["entrepreneur", "landlord"]) }))
  .parse(usersJson);

export const EVOS_PLACE_ID = "evos-chilanzar";
export type { Format };

/** Источник итогового скора (а не отдельной компоненты) — для Fact «Скор» в compare. */
export const SCORE_SOURCE = { id: "nuqta-score", name: "Скоринг Nuqta по гриду 500 м", asOf: SCORE_AS_OF } as const;
