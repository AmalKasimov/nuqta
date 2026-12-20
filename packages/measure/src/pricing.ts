// Тарифы замера в сумах (amal-patch-02, решение Ilian 20.12). Единственный источник цен: промпт и фронт берут отсюда.
export const MEASURE_TARIFFS = [
  { id: "d3", days: 3, priceUzs: 490_000 },
  { id: "w1", days: 7, priceUzs: 790_000, recommended: true },
  { id: "m1", days: 30, priceUzs: 1_990_000 },
] as const;
export const FINALISTS_TARIFF = { id: "f3", days: 7, points: 3, priceUzs: 1_890_000 } as const;
export const CHAIN_TARIFF = { id: "chain", days: 30, priceUzs: 3_490_000, period: "month" } as const;
/** Доплата с 3 дней до недели: камера уже стоит, повторного монтажа нет. */
export const EXTEND_3_TO_7_UZS = 790_000 - 490_000;
/** Меньше 3 дней не продаём: монтаж и демонтаж окупаются только с 3 дней. */
export const MIN_DAYS = 3;
export const PRICING_AS_OF = "2026-12-20";
/** Курс ЦБ (cbu.uz), сум за $1 — тот же, что взят при загрузке OLX 19.12 (data/rent_snapshot_2026-12-19.json). */
export const USD_RATE_UZS = 12_118.67;
export const USD_RATE_AS_OF = "2026-12-19";

export type TariffId = (typeof MEASURE_TARIFFS)[number]["id"] | typeof FINALISTS_TARIFF.id | typeof CHAIN_TARIFF.id;
