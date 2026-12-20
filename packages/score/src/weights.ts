import type { Format } from "@nuqta/contracts";
import type { Agglomeration, Anchors, FormatWeights } from "./types";

/** Таблица format_weights (docs/03 §4). Сумма = 1. coffee — из kb/product.md; остальные — предложение be-data.
 * competition — «конкуренты/кластер» по FORMAT_AGGLOMERATION (PATCH-01, решение Амаля 20.12). */
export const FORMAT_WEIGHTS: Record<Format, FormatWeights> = {
  coffee: {
    weights: { resident: 0.15, daytime: 0.3, pyatak: 0.15, wealth: 0.25, momentum: 0.05, competition: 0.1 },
  },
  lavash: {
    weights: { resident: 0.25, daytime: 0.2, pyatak: 0.15, wealth: 0.1, momentum: 0.1, competition: 0.2 },
  },
  pharmacy: {
    weights: { resident: 0.35, daytime: 0.15, pyatak: 0.05, wealth: 0.15, momentum: 0.1, competition: 0.2 },
  },
  minimarket: {
    weights: { resident: 0.35, daytime: 0.1, pyatak: 0.05, wealth: 0.15, momentum: 0.1, competition: 0.25 },
  },
};

/** Таблица format_agglomeration (PATCH-01, редактируемая). Категории — Overture places.
 * Счёт соседей с весом по расстоянию (решение 20.12: «анализировать соседние квадраты»): до radiusM — 1, к ringM — 0.
 * cluster: компонента = min(c, nSat)/nSat до насыщения, дальше 1 − (c − nSat)/nSat, не ниже 0.
 * rival: компонента = 100 − перцентиль c по городу. */
export const FORMAT_AGGLOMERATION: Record<Format, Agglomeration> = {
  coffee: { kind: "cluster", radiusM: 500, ringM: 1000, nSat: 8, cats: ["cafe", "coffee_shop"], unit: "кафе и кофеен рядом (до 500 м — полностью, до 1 км — с весом)" },
  lavash: { kind: "cluster", radiusM: 500, ringM: 1000, nSat: 12, cats: ["fast_food_restaurant", "casual_eatery"], unit: "фастфуд-точек рядом (до 500 м — полностью, до 1 км — с весом)" },
  pharmacy: { kind: "rival", radiusM: 300, ringM: 800, cats: ["pharmacy_and_drug_store"], unit: "аптек рядом (до 300 м — полностью, до 800 м — с весом)" },
  minimarket: { kind: "rival", radiusM: 300, ringM: 800, cats: ["food_and_beverage_store", "convenience_store"], unit: "продуктовых магазинов рядом (до 300 м — полностью, до 800 м — с весом)" },
};

/** Таблица format_anchors (20.12, предложение оркестратора, не калибровалась): кто приносит клиентов формату.
 * Индекс = Σ вес категории × вес расстояния (до 300 м — 1, к 1 км — 0). Заменяет общий «дневной поток» на формат-зависимый. */
const OFFICE = { corporate_or_business_office: 1, b2b_office_and_professional_service: 1, government_office: 0.5 };
const STUDY = { college_university: 1.5, specialty_school: 0.5, high_school: 0.5, middle_school: 0.3 };
const MEDICAL = { health_care: 1, specialized_health_care: 1, dental_clinic: 0.5, primary_care_or_general_clinic: 1, pediatric_clinic: 1, medical_service: 0.5, walk_in_clinic: 0.5, specialized_medical_facility: 1, behavioral_or_mental_health_clinic: 0.5, vision_or_eye_care_clinic: 0.5 };
const TRANSIT = { train_station: 2, travel_and_transportation: 0.5 };
export const FORMAT_ANCHORS: Record<Format, Anchors> = {
  coffee: { radiusM: 300, ringM: 1000, cats: { ...OFFICE, ...STUDY, ...TRANSIT, shopping_mall: 2, bank_or_credit_union: 0.5, hotel: 0.5, sport_or_fitness_facility: 0.3 }, unit: "якорей спроса рядом: офисы, вузы, ТЦ, вокзалы (с весом по расстоянию)" },
  lavash: { radiusM: 300, ringM: 1000, cats: { ...STUDY, ...TRANSIT, college_university: 2, shopping_mall: 1, farmers_market: 2, corporate_or_business_office: 0.5, stadium_arena: 1, hospital: 0.5 }, unit: "якорей спроса рядом: вузы, школы, вокзалы, рынки (с весом по расстоянию)" },
  pharmacy: { radiusM: 300, ringM: 1000, cats: { ...MEDICAL, hospital: 2, preschool: 0.3 }, unit: "якорей спроса рядом: больницы и клиники (с весом по расстоянию)" },
  minimarket: { radiusM: 300, ringM: 1000, cats: { preschool: 0.5, elementary_school: 0.5, middle_school: 0.5, high_school: 0.5, corporate_or_business_office: 0.3, sport_or_fitness_facility: 0.3 }, unit: "якорей спроса рядом: школы, садики, офисы (с весом по расстоянию)" },
};

/** Категории общепита Overture для «пятака» (аудит 20.12, п. 13): одна таблица на оценку и факт «Общепит в 500 м». */
export const FOOD_CATS: ReadonlySet<string> = new Set(["restaurant", "cafe", "coffee_shop", "fast_food_restaurant", "casual_eatery", "bar", "lounge"]);
/** Радиус «пятака», м: общепит считается без веса до 500 м — тот же круг, что у факта в карточке. */
export const PYATAK_RADIUS_M = 500;

/** Площадь помещения по умолчанию, м², если в запросе её нет (аудит 20.12, п. 9): бюджет аренды сравниваем с
 * медианой $/м² рядом × площадь. Допущение оркестратора, не калибровалось; запрос может передать свою areaM2. */
export const FORMAT_DEFAULT_AREA_M2: Record<Format, number> = { coffee: 60, lavash: 60, pharmacy: 50, minimarket: 80 };

/** Вес точки по расстоянию: до r — 1, дальше линейно до 0 на ring. */
export function distanceWeight(d: number, r: number, ring: number): number {
  if (d <= r) return 1;
  if (d >= ring) return 0;
  return (ring - d) / (ring - r);
}

/** Компонента кластера 0–1 по числу соседей того же формата. */
export function clusterValue(c: number, nSat: number): number {
  if (c <= nSat) return c / nSat;
  return Math.max(0, 1 - (c - nSat) / nSat);
}
