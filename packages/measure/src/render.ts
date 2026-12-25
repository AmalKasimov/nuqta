import { incomeIndexOf } from "./carPrices";
import type { Fact, Lang, MeasureOption, MeasureSummary, MeasurementDetail, SourceRef } from "@nuqta/contracts";
import { DICT } from "./i18n";
import { CHAIN_TARIFF, FINALISTS_TARIFF, MEASURE_TARIFFS, MIN_DAYS, PRICING_AS_OF, USD_RATE_UZS, type TariffId } from "./pricing";
import { MIN_DAY_HOURS } from "./camera";
import { HOURS, type MeasurementData } from "./types";

/** Цены в $ — производные от единственного прайса в сумах (MEASURE_TARIFFS, pricing.ts) по курсу ЦБ USD_RATE_UZS (аудит 20.12, п. 15).
 * Отдельного долларового прайса нет; меньше MIN_DAYS дней не продаём. */
export const TARIFF_USD: Readonly<Record<3 | 7 | 30, number>> = Object.fromEntries(
  MEASURE_TARIFFS.filter((t) => t.days >= MIN_DAYS).map((t) => [t.days, Math.round(t.priceUzs / USD_RATE_UZS)]),
) as Record<3 | 7 | 30, number>;
export const TARIFF_AS_OF = PRICING_AS_OF;
const ZONES = ["line-sidewalk", "zone-entrance", "zone-food", "zone-stop"] as const;
const ZONE_KIND = { "line-sidewalk": "line", "zone-entrance": "zone", "zone-food": "zone", "zone-stop": "zone" } as const;

/** Стабильные ключи KPI — порядок в MeasurementDetail.kpis. */
export const KPI_KEYS = ["passersWeekday", "passersWeekend", "peak", "foodCluster", "carsPerDay"] as const;
export type KpiKey = (typeof KPI_KEYS)[number];

/** Сумма за день — только если измерен почти весь день: два часа данных «людей в день» не дают. */
const complete = (xs: (number | null)[]) => xs.filter((x) => x !== null).length >= MIN_DAY_HOURS;
const sum = (xs: (number | null)[]) => (complete(xs) ? xs.reduce<number>((a, b) => a + (b ?? 0), 0) : null);

export function peakHour(hourly: MeasurementData["hourly"]): string | null {
  const days = [hourly.weekday, hourly.weekend].filter(complete);
  const merged = hourly.weekday.map((_, i) => days.reduce((a, d) => a + (d[i] ?? 0), 0));
  if (merged.every((v) => v === 0)) return null;
  const h = 7 + merged.indexOf(Math.max(...merged));
  return `${h}–${h + 1}`;
}

export function measurementSource(m: Pick<MeasurementData, "measurementId" | "asOf" | "status" | "demo" | "camera">, lang: Lang): SourceRef {
  const d = DICT[lang];
  if (m.camera && !m.demo) return { id: "nuqta-camera", name: d.sourceCamera, asOf: m.asOf };
  return m.status === "done" || m.camera
    ? { id: "nuqta-camera-demo", name: d.source, asOf: m.asOf }
    : { id: "nuqta-measurement-pending", name: d.sourcePending, asOf: m.asOf };
}

export function renderMeasurement(m: MeasurementData, lang: Lang = "ru"): MeasurementDetail {
  const d = DICT[lang];
  const source = measurementSource(m, lang);
  const fact = (label: string, value: number | string | null, unit?: string, approx?: boolean): Fact =>
    ({ label, value: value ?? "—", ...(unit && value !== null ? { unit } : {}), ...(approx && value !== null ? { approx } : {}), source });
  const kpi: Record<KpiKey, Fact> = {
    passersWeekday: fact(d.passersWeekday, sum(m.hourly.weekday), d.perDay, true),
    passersWeekend: fact(d.passersWeekend, sum(m.hourly.weekend), d.perDay, true),
    peak: fact(d.peak, peakHour(m.hourly)),
    foodCluster: fact(d.foodCluster, m.foodClusterPct, "%"),
    carsPerDay: fact(d.carsPerDay, m.carsPerDay, d.carsUnit, true),
  };
  const weekdaySum = sum(m.hourly.weekday), weekendSum = sum(m.hourly.weekend), peak = peakHour(m.hourly);
  const verdict = peak && weekdaySum
    ? d.verdict(peak, weekendSum ? Math.round((1 - weekendSum / weekdaySum) * 100) : null)
    : undefined;
  // Не из записи: у старых замеров там индекс по прежним ценам.
  const incomeIndex = incomeIndexOf(m.cars);
  const incomeText = incomeIndex === null ? undefined : d.income(incomeIndex < 0.95 ? "low" : incomeIndex > 1.1 ? "high" : "mid");
  const nullHours = [...m.hourly.weekday, ...m.hourly.weekend].filter((v) => v === null).length;
  const cal = m.calibration;
  return {
    measurementId: m.measurementId,
    placeTitle: m.placeTitle,
    ...(m.placeId ? { placeId: m.placeId } : {}),
    ...(verdict ? { verdict } : {}),
    ...(incomeText ? { incomeText } : {}),
    days: m.days,
    from: m.from,
    to: m.to,
    status: m.status,
    demo: m.demo,
    calibration: cal
      ? { manualCount: cal.manualCount, cameraCount: cal.cameraCount, errorPct: Math.round((Math.abs(cal.manualCount - cal.cameraCount) / cal.manualCount) * 1000) / 10 }
      : null,
    hourly: { weekday: [...m.hourly.weekday], weekend: [...m.hourly.weekend] },
    kpis: KPI_KEYS.map((k) => kpi[k]),
    cars: m.cars.map((c) => ({ model: c.model === "other" ? d.other : c.model, share: c.share })),
    incomeIndex: fact(d.incomeIndex, incomeIndex, undefined, true),
    audience: m.audience.map((a) => ({ ...a })),
    womenShare: m.womenShare,
    zones: ZONES.map((id) => ({ id, label: d.zones[id], kind: ZONE_KIND[id] })),
    quality: { hoursNoData: nullHours, cameraOkPct: m.cameraOkPct },
    ...(m.camera ? { camera: m.camera } : {}),
  };
}

/** Итог для карточки чата measure_result: по ключам KPI, не по позиции. */
export function measurementSummary(detail: MeasurementDetail): MeasureSummary {
  const k = (key: KpiKey) => detail.kpis[KPI_KEYS.indexOf(key)]!;
  const weekend = k("passersWeekend");
  const hourly = detail.hourly.weekday.some((v) => v !== null) ? detail.hourly.weekday : detail.hourly.weekend;
  return {
    passersWeekday: k("passersWeekday"),
    ...(weekend.value !== "—" ? { passersWeekend: weekend } : {}),
    peak: k("peak"),
    foodClusterShare: k("foodCluster"),
    sparkline: hourly.map((v) => v ?? 0),
    demo: detail.demo,
  };
}

export function measureOptions(lang: Lang = "ru"): MeasureOption[] {
  const d = DICT[lang];
  const source: SourceRef = { id: "nuqta-tariff", name: d.tariff, asOf: TARIFF_AS_OF };
  return ([3, 7, 30] as const).map((days) => ({
    days, label: d.options[days].label, gives: d.options[days].gives,
    price: { label: d.price, value: TARIFF_USD[days], unit: "$", source },
  }));
}

/** Тарифы в сумах (флаг SALES_BOT): 3 дня, неделя ★, месяц; finalists/chain — только в КП бота. */
export function salesOptions(lang: Lang = "ru", opts: { extra?: boolean; recommendedId?: TariffId } = {}): MeasureOption[] {
  const d = DICT[lang];
  const source: SourceRef = { id: "nuqta-tariff", name: d.tariff, asOf: PRICING_AS_OF };
  const list: { id: TariffId; days: 3 | 7 | 30; priceUzs: number; recommended?: boolean }[] = [...MEASURE_TARIFFS];
  if (opts.extra) list.push(FINALISTS_TARIFF, CHAIN_TARIFF);
  const rec = opts.recommendedId ?? "w1";
  return list.map((x) => ({
    id: x.id, days: x.days, label: d.tariffs[x.id].label, gives: d.tariffs[x.id].gives, priceUzs: x.priceUzs,
    price: { label: d.price, value: x.priceUzs, unit: d.som, source },
    ...(x.id === rec ? { recommended: true } : {}),
  }));
}

/** Заказанный, ещё не снятый замер: часы null (нет данных — не ноль, docs/07 B5). */
export function scheduledMeasurement(p: { measurementId: string; placeTitle: string; placeId?: string; days: number; from: string; to: string; asOf: string }): MeasurementData {
  return {
    ...p, status: "scheduled", demo: false, calibration: null,
    hourly: { weekday: Array(HOURS).fill(null), weekend: Array(HOURS).fill(null) },
    foodClusterPct: null, carsPerDay: null, cars: [], audience: [], womenShare: null, cameraOkPct: 0,
  };
}
