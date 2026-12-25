// Детерминированная синтетика замера (TS-порт формы профиля services/cv --synthetic). Всегда demo: true.
import { HOURS, type MeasurementData } from "./types";

/** Форма суточного профиля (люди/час с 07:00), та же, что в services/cv/nuqta_cv/synthetic.py. */
export const HOURLY_SHAPE = [218, 445, 514, 475, 485, 574, 633, 583, 554, 603, 732, 949, 880, 801, 613, 455, 326] as const;
export const CAR_SHARES: readonly [string, number][] = [
  ["Cobalt", 0.24], ["Spark", 0.21], ["Nexia 3", 0.14], ["Damas", 0.1], ["Gentra", 0.08], ["Matiz", 0.07], ["Malibu", 0.05], ["Tracker", 0.04], ["other", 0.07],
];
/** Ценовой класс модели (справочник car_tiers, относительно Cobalt = 1). */
export const CAR_TIERS: Record<string, number> = {
  Cobalt: 1, Spark: 0.8, "Nexia 3": 0.9, Gentra: 1, Damas: 0.6, Matiz: 0.6, Malibu: 1.6, "Malibu 2": 1.6, Tracker: 1.5, other: 1,
};

/** Цена должна быть известна хотя бы у стольких узнанных машин. */
const MIN_PRICED = 0.9;

/** mulberry32 от хеша строки — одинаковый id даёт одинаковый замер. */
function rng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY_MS = 86_400_000;
export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}
const isWeekend = (date: string) => [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());

export function incomeIndexOf(cars: { model: string; share: number }[]): number {
  return Math.round(cars.reduce((s, c) => s + c.share * (CAR_TIERS[c.model] ?? 1), 0) * 100) / 100;
}

/** Индекс по измеренным машинам. Цен большинства моделей в справочнике нет: считать их «как Cobalt» нельзя, поэтому без них индекса нет. */
export function measuredIncomeIndex(cars: { model: string; share: number }[]): number | null {
  const priced = cars.filter((c) => CAR_TIERS[c.model] !== undefined);
  const sum = priced.reduce((s, c) => s + c.share, 0), all = cars.reduce((s, c) => s + c.share, 0);
  if (!sum || sum < all * MIN_PRICED) return null;
  return incomeIndexOf(priced.map((c) => ({ model: c.model, share: c.share / sum })));
}

/** Профиль, отмасштабированный к суточной сумме total, с шумом ±noise; сумма ровно total. */
function profile(total: number, next: () => number, noise: number): number[] {
  const raw = HOURLY_SHAPE.map((v) => v * (1 + (next() * 2 - 1) * noise));
  const s = raw.reduce((a, b) => a + b, 0);
  const v = raw.map((x) => Math.round((x * total) / s));
  const peak = v.indexOf(Math.max(...v));
  v[peak]! += total - v.reduce((a, b) => a + b, 0);
  return v;
}

function calib(next: () => number) {
  const manual = Math.round(180 + next() * 60);
  return { manualCount: manual, cameraCount: Math.round(manual * (0.94 + next() * 0.05)) };
}

/** Минимальная доля 65+ в синтетике: остаток после трёх младших групп не может уйти в минус (аудит 20.12). */
export const MIN_SENIOR_SHARE = 0.04;
/** Доли 15–24, 25–44, 45–64 из трёх случайных u ∈ [0, 1); если вместе больше 1 − MIN_SENIOR_SHARE — пропорционально ужимаются. */
export function ageShares(u1: number, u2: number, u3: number): [number, number, number] {
  const raw: [number, number, number] = [0.2 + u1 * 0.1, 0.4 + u2 * 0.08, 0.18 + u3 * 0.06];
  const total = raw[0] + raw[1] + raw[2];
  const k = total > 1 - MIN_SENIOR_SHARE ? (1 - MIN_SENIOR_SHARE) / total : 1;
  // Ужатые доли округляем вниз, чтобы округление до сотых не съело запас 65+.
  return k === 1 ? raw : (raw.map((x) => Math.floor(x * k * 100) / 100) as [number, number, number]);
}

export function syntheticMeasurement(p: { measurementId: string; placeTitle: string; days: number; from: string; asOf?: string }): MeasurementData {
  const next = rng(p.measurementId);
  const dates = Array.from({ length: p.days }, (_, i) => addDays(p.from, i));
  const weekdayTotal = Math.round(6000 + next() * 5000);
  const weekendTotal = Math.round(weekdayTotal * (0.66 + next() * 0.12));
  const hasWeekday = dates.some((d) => !isWeekend(d));
  const hasWeekend = dates.some(isWeekend);
  const none = Array<null>(HOURS).fill(null);
  const raw = CAR_SHARES.map(([model, w]) => ({ model, w: w * (0.85 + next() * 0.3) }));
  const sw = raw.reduce((a, c) => a + c.w, 0);
  const cars = raw.map((c) => ({ model: c.model, share: Math.round((c.w / sw) * 100) / 100 }));
  cars[0]!.share = Math.round((1 - cars.slice(1).reduce((a, c) => a + c.share, 0)) * 100) / 100;
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const [young, mid, older] = ageShares(next(), next(), next());
  return {
    measurementId: p.measurementId,
    placeTitle: p.placeTitle,
    days: p.days,
    from: p.from,
    to: dates[dates.length - 1]!,
    status: "done",
    demo: true,
    asOf: p.asOf ?? dates[dates.length - 1]!,
    calibration: calib(next),
    hourly: { weekday: hasWeekday ? profile(weekdayTotal, next, 0.08) : none, weekend: hasWeekend ? profile(weekendTotal, next, 0.08) : none },
    foodClusterPct: Math.round(9 + next() * 9),
    carsPerDay: Math.round((3000 + next() * 2500) / 10) * 10,
    cars,
    incomeIndex: incomeIndexOf(cars),
    audience: [
      { ageBand: "15-24", share: r2(young) }, { ageBand: "25-44", share: r2(mid) }, { ageBand: "45-64", share: r2(older) },
      { ageBand: "65+", share: r2(1 - r2(young) - r2(mid) - r2(older)) },
    ],
    womenShare: r2(0.44 + next() * 0.08),
    cameraOkPct: Math.round(95 + next() * 4),
  };
}
