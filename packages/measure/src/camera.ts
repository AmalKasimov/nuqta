// 15-минутные окна камеры → замер. Чистый TS: одинаково для памяти (fixtures) и базы (supabase).
import type { CameraWindow } from "@nuqta/contracts";
import { measuredIncomeIndex } from "./synthetic";
import { HOURS, type AgeBand, type MeasurementData } from "./types";

const TASHKENT_MS = 5 * 3_600_000; // UTC+5, без летнего времени
const WINDOW_MS = 15 * 60_000;
const HOUR_MS = 3_600_000;
const FIRST_HOUR = 7;
/** Меньше трёх годных окон из четырёх — в этом часе «нет данных», а не заниженный поток. */
const MIN_WINDOWS_PER_HOUR = 3;
/** Сумма «в день» — только если измерено не меньше стольких часов из 17. */
export const MIN_DAY_HOURS = 14;
/** Камера смотрела меньше этой доли окна (включили посреди, оборвалась) — окно не считаем. */
const MIN_COVERED_PCT = 70;
/** Доли возраста, пола и марок — только от стольких распознанных. */
const MIN_KNOWN = 100;
/** Камера молчит дольше после конца окна — «не на связи»: одно окно в пути и запас на повтор. */
const OFFLINE_AFTER_MS = 45 * 60_000;
const AGE_BANDS: AgeBand[] = ["15-24", "25-44", "45-64", "65+"];

export const windowUsable = (w: Pick<CameraWindow, "cameraOk" | "coveredPct">) => w.cameraOk && w.coveredPct >= MIN_COVERED_PCT;

/** Дата и час окна по Ташкенту. */
function local(ts: string): { date: string; hour: number; weekend: boolean } {
  const d = new Date(Date.parse(ts) + TASHKENT_MS);
  return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours(), weekend: [0, 6].includes(d.getUTCDay()) };
}

/** Окно из дат заказа и не из будущего (часы камеры могли сбиться). */
export function windowInOrder(ts: string, order: { from: string; to: string }, nowMs: number): boolean {
  const { date } = local(ts);
  return date >= order.from && date <= order.to && Date.parse(ts) <= nowMs;
}

/** Статус на момент чтения: камера шлёт — идёт, замолчала — не на связи, срок вышел — готов. Без окон камеры — как записан. */
export function liveStatus(m: Pick<MeasurementData, "status" | "to" | "camera">, nowMs: number): MeasurementData["status"] {
  if (!m.camera) return m.status;
  if (nowMs >= Date.parse(`${m.to}T00:00:00Z`) - TASHKENT_MS + 24 * HOUR_MS) return "done";
  return nowMs - Date.parse(m.camera.lastWindowAt) > OFFLINE_AFTER_MS ? "offline" : "running";
}

/** Линия тротуара: «sidewalk», иначе самая людная. Одну: человек пересекает и вторую, сумма линий задвоила бы поток. */
function mainLine(windows: readonly CameraWindow[]): string | null {
  const total = new Map<string, number>();
  for (const w of windows) for (const c of w.counts) if (c.class === "person" && c.direction !== "enter") total.set(c.id, (total.get(c.id) ?? 0) + c.count);
  if (total.has("sidewalk")) return "sidewalk";
  return [...total].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}

type Hour = { date: string; hour: number; weekend: boolean; windows: CameraWindow[] };

/** Среднее за час по дням; null — ни в один день этот час не измерен. */
function hourly(hours: readonly Hour[], value: (w: CameraWindow) => number): (number | null)[] {
  return Array.from({ length: HOURS }, (_, i) => {
    const days = hours.filter((h) => h.hour === FIRST_HOUR + i);
    if (!days.length) return null;
    const perDay = days.map((h) => (h.windows.reduce((a, w) => a + value(w), 0) * 4) / h.windows.length);
    return Math.round(perDay.reduce((a, b) => a + b, 0) / perDay.length);
  });
}

/** Местные марки в Ташкенте зовут без «Chevrolet»; services/cv так и шлёт, страница камеры — полным именем. «Niva» оставляем: есть ещё Lada Niva. */
const carName = (model: string) => model.replace(/^(Chevrolet|Daewoo) (?!Niva)/, "");

const share = (n: number, total: number) => Math.round((n / total) * 100) / 100;

/** Замер из всех принятых окон. base — заказ (место, даты, сверка); числа берутся только из окон. */
export function measurementFromWindows(base: MeasurementData, windows: readonly CameraWindow[], demo: boolean): MeasurementData {
  const sorted = [...windows].sort((a, b) => a.ts.localeCompare(b.ts));
  const last = sorted[sorted.length - 1];
  if (!last) return base;
  const good = sorted.filter(windowUsable);
  const line = mainLine(good);

  const byHour = new Map<string, Hour>();
  for (const w of good) {
    const l = local(w.ts);
    const key = `${l.date}|${l.hour}`;
    const h = byHour.get(key) ?? { ...l, windows: [] };
    h.windows.push(w);
    byHour.set(key, h);
  }
  const hours = [...byHour.values()].filter((h) => h.hour >= FIRST_HOUR && h.windows.length >= MIN_WINDOWS_PER_HOUR);

  const passers = (w: CameraWindow) => w.counts.reduce((a, c) => a + (c.class === "person" && c.id === line && c.direction !== "enter" ? c.count : 0), 0);
  const entered = (zone: string) => (w: CameraWindow) => w.counts.reduce((a, c) => a + (c.class === "person" && c.id === zone && c.direction === "enter" ? c.count : 0), 0);
  const total = (f: (w: CameraWindow) => number) => good.reduce((a, w) => a + f(w), 0);
  const people = total(passers);
  const hasFoodZone = good.some((w) => w.counts.some((c) => c.id === "food_cluster"));

  const cars = hourly(hours, (w) => w.cars.reduce((a, c) => a + (c.state === "passing" ? c.count : 0), 0));
  const sawCars = good.some((w) => w.cars.length > 0);
  const models = new Map<string, number>();
  for (const w of good) for (const c of w.cars) if (c.model !== "other") models.set(carName(c.model), (models.get(carName(c.model)) ?? 0) + c.count);
  const knownCars = [...models.values()].reduce((a, b) => a + b, 0);
  const carShares = knownCars >= MIN_KNOWN ? [...models].map(([model, n]) => ({ model, share: share(n, knownCars) })).sort((a, b) => b.share - a.share) : [];

  const age = new Map<string, number>(), gender = new Map<string, number>();
  for (const w of good) for (const p of w.people) {
    age.set(p.ageBand, (age.get(p.ageBand) ?? 0) + p.count);
    gender.set(p.gender, (gender.get(p.gender) ?? 0) + p.count);
  }
  const knownAge = AGE_BANDS.reduce((a, b) => a + (age.get(b) ?? 0), 0);
  const women = gender.get("f") ?? 0, knownGender = women + (gender.get("m") ?? 0);

  // Сколько окон должно было прийти в рабочие часы между первым и последним: пропуски связи — тоже «камера не работала».
  let expected = 0;
  const seen = new Map(sorted.map((w) => [Date.parse(w.ts), w]));
  let ok = 0;
  for (let t = Date.parse(sorted[0]!.ts); t <= Date.parse(last.ts); t += WINDOW_MS) {
    if (local(new Date(t).toISOString()).hour < FIRST_HOUR) continue;
    expected++;
    const w = seen.get(t);
    if (w && windowUsable(w)) ok++;
  }

  return {
    ...base,
    status: "running",
    demo,
    asOf: local(last.ts).date,
    hourly: { weekday: hourly(hours.filter((h) => !h.weekend), passers), weekend: hourly(hours.filter((h) => h.weekend), passers) },
    foodClusterPct: hasFoodZone && people >= MIN_KNOWN ? Math.min(100, Math.round((total(entered("food_cluster")) / people) * 100)) : null,
    carsPerDay: sawCars && cars.filter((v) => v !== null).length >= MIN_DAY_HOURS ? cars.reduce<number>((a, b) => a + (b ?? 0), 0) : null,
    cars: carShares,
    incomeIndex: measuredIncomeIndex(carShares),
    audience: knownAge >= MIN_KNOWN ? AGE_BANDS.map((b) => ({ ageBand: b, share: share(age.get(b) ?? 0, knownAge) })) : [],
    womenShare: knownGender >= MIN_KNOWN ? share(women, knownGender) : null,
    cameraOkPct: expected ? Math.round((ok / expected) * 100) : 0,
    camera: { lastWindowAt: new Date(Date.parse(last.ts) + WINDOW_MS).toISOString(), windows: sorted.length },
  };
}
