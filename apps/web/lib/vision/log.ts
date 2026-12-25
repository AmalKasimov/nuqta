// Счёт живой камеры по 15 минут: та же сетка и те же столбцы, что у ручного счёта, чтобы сверить строка в строку.
// Хранится только на устройстве и только числа: ни кадров, ни номеров людей.

export const WINDOW_MS = 15 * 60_000;
export const LOG_KEY = "nq_camlog";
/** Кадров не было дольше — вкладка спала или камера отвалилась: это время не наблюдали. */
export const GAP_MS = 5_000;
const KEEP = 12;
/** Короче минуты — это настройка линии, а не счёт. */
const MIN_KEEP_MS = 60_000;

/** rows: начало окна → [прошли, вошли, вышли, мс наблюдения]. */
/** m — замер, в который идёт счёт. cars: начало окна → марка → сколько машин прошло линию; у двери машин нет. ages — то же для возраста людей. */
export type CamLog = { id: string; m?: string; start: number; last: number; door: boolean; rows: Record<string, [number, number, number, number]>; cars?: Record<string, Record<string, number>>; ages?: Record<string, Record<string, number>> };
export type CamRow = { ts: number; people: number; entered: number; left: number; minutes: number };

export const startLog = (id: string, now: number, door: boolean, m?: string): CamLog => ({ id, ...(m ? { m } : {}), start: now, last: now, door, rows: {} });

/** Обработан кадр: добавляет время наблюдения и проходы. Меняет log на месте — вызывается на каждом кадре. */
export function logFrame(log: CamLog, now: number, add: { people: number; entered: number; left: number }) {
  const gap = now - log.last;
  log.last = now;
  const row = (log.rows[Math.floor(now / WINDOW_MS) * WINDOW_MS] ??= [0, 0, 0, 0]);
  row[0] += add.people;
  row[1] += add.entered;
  row[2] += add.left;
  if (gap > 0 && gap <= GAP_MS) row[3] += gap;
}

export const logRows = (log: CamLog): CamRow[] =>
  Object.entries(log.rows)
    .map(([ts, [people, entered, left, ms]]) => ({ ts: Number(ts), people, entered, left, minutes: Math.round(ms / 6_000) / 10 }))
    .sort((a, b) => a.ts - b.ts);
export const observedMs = (log: CamLog) => Object.values(log.rows).reduce((a, r) => a + r[3], 0);

export function logCsv(log: CamLog): string {
  const rows = logRows(log).map((r) => [new Date(r.ts).toISOString(), r.people, r.minutes, ...(log.door ? [r.entered, r.left] : [])].join(","));
  return [`ts_15m,people,minutes_observed${log.door ? ",entered,left" : ""}`, ...rows].join("\n") + "\n";
}

/** Свежий счёт первым; настроечные обрывки не храним. */
export const keepLog = (list: CamLog[], log: CamLog): CamLog[] => {
  const rest = list.filter((x) => x.id !== log.id);
  return (observedMs(log) >= MIN_KEEP_MS ? [log, ...rest] : rest).slice(0, KEEP);
};

const isCars = (v: unknown) => v === undefined || (!!v && typeof v === "object" && Object.values(v).every((w) => !!w && typeof w === "object" && Object.values(w).every((n: unknown) => typeof n === "number" && n > 0 && Number.isInteger(n))));
const isRow = (v: unknown) => Array.isArray(v) && v.length === 4 && v.every((x) => typeof x === "number" && Number.isFinite(x));
export function parseLogs(raw: string | null): CamLog[] {
  try {
    const v = JSON.parse(raw ?? "[]") as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter((x): x is CamLog => {
      const o = x as Partial<CamLog> | null;
      return !!o && typeof o.id === "string" && (o.m === undefined || typeof o.m === "string") && Number.isFinite(o.start) && Number.isFinite(o.last) && typeof o.door === "boolean" && !!o.rows && typeof o.rows === "object" && Object.entries(o.rows).every(([k, r]) => Number.isFinite(Number(k)) && isRow(r)) && isCars(o.cars) && isCars(o.ages);
    });
  } catch {
    return [];
  }
}
