// Фикстуры = сид БД (CLAUDE.md). Числа open data — из data/ (см. generate.py), числа камеры — демо.
// Меняет только оркестратор. Каждая фикстура проходит zod-схему из @nuqta/contracts при импорте.
import { z } from "zod";
import {
  MeasureOption, MeasurementDetail, PassportDetail, PlaceDetail, ShortlistRequest, ShortlistResponse,
} from "@nuqta/contracts";
import shortlistJson from "../data/shortlist-coffee-chilonzor.json" with { type: "json" };
import placesJson from "../data/places.json" with { type: "json" };
import measurementJson from "../data/measurement-demo-evos.json" with { type: "json" };
import optionsJson from "../data/measure-options.json" with { type: "json" };
import passportJson from "../data/passport-katortol-12.json" with { type: "json" };
import usersJson from "../data/users.json" with { type: "json" };

export const shortlistCoffeeChilonzor = z
  .object({ request: ShortlistRequest, response: ShortlistResponse })
  .parse(shortlistJson);
export const places = z.array(PlaceDetail).parse(placesJson);
export const measurementDemoEvos = MeasurementDetail.parse(measurementJson);
export const measureOptions = z.array(MeasureOption).parse(optionsJson);
export const passportKatortol = z
  .object({ passport: PassportDetail, placeId: z.string(), shareToken: z.string(), ownerId: z.string() })
  .parse(passportJson);
export const users = z
  .array(z.object({ id: z.string(), name: z.string(), role: z.enum(["entrepreneur", "landlord"]) }))
  .parse(usersJson);

export const EVOS_PLACE_ID = "evos-chilanzar";

/** Источник итогового скора (а не отдельной компоненты) — для Fact «Скор» в compare. */
export const SCORE_SOURCE = { id: "nuqta-score", name: "Скоринг Nuqta по гриду 500 м", asOf: "2026-12-16" } as const;
