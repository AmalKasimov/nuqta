// Ручной счёт прохожих с телефона: запасной способ замера и эталон для проверки камеры.
// Отрезки по 15 минут стоят на той же сетке, что окна камеры (docs/07 §B3), поэтому их можно сравнить строка в строку.

export const WINDOW_MS = 15 * 60_000;
export const TALLY_KEY = "nq_tally";
const MAX_SESSIONS = 20;
/** Экран обновляет время раз в секунду. Перерыв длиннее — телефон спал: это время не наблюдали. */
const GAP_MS = 5_000;

/** seen — промежутки, когда экран счёта был открыт [от, до]; marks — нажатия [время, сколько людей]. */
export type Tally = { id: string; place: string; seen: [number, number][]; marks: [number, number][]; /** Вошедшие: каждый есть и в marks, поэтому вошедших не больше, чем прошедших. */ ins?: [number, number][]; /** Вошедших отмечают: ноль тогда — тоже результат. */ door?: boolean; done: boolean };
export type TallyWindow = { ts: string; people: number; minutes: number; entered: number };

export const startTally = (id: string, place: string, now: number, door = false): Tally => ({ id, place: place.trim().slice(0, 120), seen: [[now, now]], marks: [], ...(door && { door }), done: false });

/** Время идёт, экран открыт. */
export function tick(t: Tally, now: number): Tally {
  const last = t.seen[t.seen.length - 1];
  if (t.done || !last || now <= last[1]) return t;
  if (now - last[1] > GAP_MS) return { ...t, seen: [...t.seen, [now, now]] };
  return { ...t, seen: [...t.seen.slice(0, -1), [last[0], now]] };
}
/** Экран снова открыли: перерыв в наблюдение не входит. */
export const resume = (t: Tally, now: number): Tally => (t.done ? t : { ...t, seen: [...t.seen, [now, now]] });
export const mark = (t: Tally, now: number, n: number): Tally => (t.done || n < 1 ? t : { ...tick(t, now), marks: [...t.marks, [now, n]] });
/** Вошёл внутрь: считается и прошедшим, и вошедшим. */
export const enter = (t: Tally, now: number): Tally => (t.done ? t : { ...mark(t, now, 1), ins: [...(t.ins ?? []), [now, 1]] });
export function undo(t: Tally): Tally {
  const last = t.marks[t.marks.length - 1];
  if (t.done || !last) return t;
  const ins = t.ins ?? [];
  const wasEnter = last[1] === 1 && ins[ins.length - 1]?.[0] === last[0];
  return { ...t, marks: t.marks.slice(0, -1), ...(wasEnter && { ins: ins.slice(0, -1) }) };
}
export const finish = (t: Tally, now: number): Tally => ({ ...tick(t, now), done: true });

export const people = (t: Tally) => t.marks.reduce((a, [, n]) => a + n, 0);
export const entered = (t: Tally) => (t.ins ?? []).reduce((a, [, n]) => a + n, 0);
export const observedMs = (t: Tally) => t.seen.reduce((a, [from, to]) => a + to - from, 0);
/** Людей в час — только от целого отрезка наблюдений: по паре минут темп случаен. */
export const perHour = (t: Tally) => (observedMs(t) >= WINDOW_MS ? Math.round((people(t) * 3_600_000) / observedMs(t)) : null);

/** Отрезки по сетке :00/:15/:30/:45. Пустой отрезок наблюдения — это ноль людей, а не пропуск. */
export function windows(t: Tally): TallyWindow[] {
  const acc = new Map<number, { people: number; ms: number; entered: number }>();
  const at = (w: number) => acc.get(w) ?? acc.set(w, { people: 0, ms: 0, entered: 0 }).get(w)!;
  for (const [from, to] of t.seen)
    for (let w = Math.floor(from / WINDOW_MS) * WINDOW_MS; w < to; w += WINDOW_MS) at(w).ms += Math.min(to, w + WINDOW_MS) - Math.max(from, w);
  for (const [ts, n] of t.marks) at(Math.floor(ts / WINDOW_MS) * WINDOW_MS).people += n;
  for (const [ts, n] of t.ins ?? []) at(Math.floor(ts / WINDOW_MS) * WINDOW_MS).entered += n;
  return [...acc].sort((a, b) => a[0] - b[0]).map(([w, v]) => ({ ts: new Date(w).toISOString(), people: v.people, minutes: Math.round(v.ms / 6_000) / 10, entered: v.entered }));
}

/** CSV для сверки с камерой: время в UTC, как у окон камеры. Вошедшие — только если их отмечали: ноль и «не считали» это разное. */
export function toCsv(t: Tally) {
  const withIn = t.door || entered(t) > 0;
  const rows = windows(t).map((w) => `${w.ts},${w.people},${w.minutes}${withIn ? `,${w.entered}` : ""}`);
  return [`ts_15m,people,minutes_observed${withIn ? ",entered" : ""}`, ...rows].join("\n") + "\n";
}

const isPairs = (v: unknown): v is [number, number][] => Array.isArray(v) && v.every((p) => Array.isArray(p) && p.length === 2 && p.every((x) => typeof x === "number" && Number.isFinite(x)));
export function parseTallies(raw: string | null): Tally[] {
  try {
    const v = JSON.parse(raw ?? "[]") as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter((x): x is Tally => {
      const o = x as Partial<Tally> | null;
      return !!o && typeof o.id === "string" && typeof o.place === "string" && typeof o.done === "boolean" && isPairs(o.seen) && isPairs(o.marks) && (o.ins === undefined || isPairs(o.ins)) && (o.door === undefined || typeof o.door === "boolean");
    });
  } catch {
    return [];
  }
}
/** Свежий счёт первым, прежняя запись с тем же id заменяется. */
export const upsert = (list: Tally[], t: Tally): Tally[] => [t, ...list.filter((x) => x.id !== t.id)].slice(0, MAX_SESSIONS);
