import type { Locale } from "@nuqta/ui-kit";
// Чистые расчёты по данным замера (MeasurementDetail): пик, тихий час, сравнение серий, форматирование Fact.
// Ничего не придумывают — только из массивов и фактов API.
import type { Fact, MeasurementDetail } from "@nuqta/contracts";
import { formatInt } from "@nuqta/ui-kit/src/format";

/** Индекс 0 в hourly = 07:00 (docs/08). */
export const FIRST_HOUR = 7;
/** Порядок KPI в MeasurementDetail.kpis (packages/measure KPI_KEYS). */
export const KPI = { weekday: 0, weekend: 1, peak: 2, foodCluster: 3, carsPerDay: 4 } as const;

export type Series = (number | null)[];

export const hourOf = (i: number) => FIRST_HOUR + i;
export const hourRange = (i: number) => `${hourOf(i)}–${hourOf(i) + 1}`;

export const hasData = (s: Series) => s.some((v) => v !== null);
/** Часы без данных внутри измеренных сегментов: сегмент без единого значения (выходные на будничном замере) не пропуск, его не мерили. */
export function gapHours(h: MeasurementDetail["hourly"]): number {
  return [h.weekday, h.weekend].filter(hasData).reduce((n, s) => n + s.filter((v) => v === null).length, 0);
}
export const sumSeries = (s: Series): number | null => (hasData(s) ? s.reduce<number>((a, b) => a + (b ?? 0), 0) : null);

/** Индекс максимума среди часов с данными; null — данных нет. */
export function peakIndex(s: Series): number | null {
  let best: number | null = null;
  s.forEach((v, i) => {
    if (v !== null && (best === null || v > (s[best] as number))) best = i;
  });
  return best;
}

/** Тихий час: минимум среди часов с данными. */
export function quietIndex(s: Series): number | null {
  let best: number | null = null;
  s.forEach((v, i) => {
    if (v !== null && (best === null || v < (s[best] as number))) best = i;
  });
  return best;
}

/** Будни + выходные по часам (так же, как бэкенд считает пиковый час). */
export function mergedSeries(h: MeasurementDetail["hourly"]): Series {
  return h.weekday.map((v, i) => (v === null && (h.weekend[i] ?? null) === null ? null : (v ?? 0) + (h.weekend[i] ?? 0)));
}

/** Средний час будней сильнее выходных на N % (по суммам дня). null — нечего сравнивать. */
export function weekdayVsWeekend(h: MeasurementDetail["hourly"]): { stronger: "weekday" | "weekend"; pct: number } | null {
  const a = sumSeries(h.weekday);
  const b = sumSeries(h.weekend);
  if (a === null || b === null || a === 0 || b === 0) return null;
  return a >= b ? { stronger: "weekday", pct: Math.round((a / b - 1) * 100) } : { stronger: "weekend", pct: Math.round((b / a - 1) * 100) };
}

/** Самая крупная группа (возраст, модель машины). */
export function topBy<T>(xs: T[], share: (x: T) => number): T | null {
  return xs.reduce<T | null>((best, x) => (best === null || share(x) > share(best) ? x : best), null);
}

export const pct = (share: number) => Math.round(share * 100);

/** Число для показа: целые с узким пробелом, дробные — с запятой. */
export function formatNumber(n: number, locale: Locale = "ru"): string {
  if (Number.isInteger(n)) return formatInt(n, locale);
  if (locale === "en") return n.toLocaleString("en-GB", { maximumFractionDigits: 2 });
  return n.toLocaleString(locale === "uz" ? "uz-Latn-UZ" : "ru-RU", { maximumFractionDigits: 2 }).replace(".", ",");
}

/** Значение факта: «≈9 840», «14%», «18–19». Единица — отдельно (factUnit), чтобы верстать её мельче. */
export function factValue(f: Fact, locale: Locale = "ru"): string {
  const v = typeof f.value === "number" ? formatNumber(f.value, locale) : f.value;
  const approx = f.approx && typeof f.value === "number" ? "≈" : "";
  return f.unit === "%" ? `${approx}${v}%` : `${approx}${v}`;
}
export const factUnit = (f: Fact) => (f.unit && f.unit !== "%" ? f.unit : "");
export const factText = (f: Fact, locale: Locale = "ru") => [factValue(f, locale), factUnit(f)].filter(Boolean).join(" ");
export const factMissing = (f: Fact | undefined) => !f || f.value === "—";

/** День замера по дате начала: «день 2 из 7». Не меньше 1 и не больше days. */
export function measurementDay(from: string, days: number, today: Date = new Date()): number {
  const start = Date.parse(`${from}T00:00:00`);
  if (Number.isNaN(start)) return 1;
  const d = Math.floor((today.getTime() - start) / 86_400_000) + 1;
  return Math.min(days, Math.max(1, d));
}
