import type { Format } from "@nuqta/contracts";
import type { Agglomeration, FormatWeights } from "./types";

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
 * cluster: компонента = min(c, nSat)/nSat до насыщения, дальше 1 − (c − nSat)/nSat, не ниже 0; c — тот же формат в 500 м.
 * rival: компонента = 100 − перцентиль c по городу; c — тот же формат в 300 м. */
export const FORMAT_AGGLOMERATION: Record<Format, Agglomeration> = {
  coffee: { kind: "cluster", radiusM: 500, nSat: 8, cats: ["cafe", "coffee_shop"], unit: "кафе и кофеен в 500 м" },
  lavash: { kind: "cluster", radiusM: 500, nSat: 12, cats: ["fast_food_restaurant", "casual_eatery"], unit: "фастфуд-точек в 500 м" },
  pharmacy: { kind: "rival", radiusM: 300, cats: ["pharmacy_and_drug_store"], unit: "аптек в 300 м" },
  minimarket: { kind: "rival", radiusM: 300, cats: ["food_and_beverage_store", "convenience_store"], unit: "продуктовых магазинов в 300 м" },
};

/** Компонента кластера 0–1 по числу соседей того же формата. */
export function clusterValue(c: number, nSat: number): number {
  if (c <= nSat) return c / nSat;
  return Math.max(0, 1 - (c - nSat) / nSat);
}
