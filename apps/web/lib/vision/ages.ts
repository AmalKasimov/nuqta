// Возраст прохожих: кого и когда спросить у модели и что ответить. Ответ — среднее за весь проход, а не один кадр,
// и только грубая группа. Хранятся числа по группам: ни вырезок, ни лиц, ни номеров людей.
import { WINDOW_MS, type CamLog } from "./log";
import type { Track } from "./types";

/** Порядок ответов модели (services/cv/export_age.py). */
export const AGES = ["0-14", "15-24", "25-44", "45-64", "65+"] as const;
export type Age = (typeof AGES)[number];
/** Возраст не разглядели — так же его зовёт замер (CameraWindow.people). */
export const NO_AGE = "unknown";

/** Выше нельзя: в средних группах модель уверена реже, при 0,5 они уходят в «не разглядели» и доля 65+ в замере завышена вдвое (services/cv/README.md). */
const SURE = 0.4;
/** Мелких взрослых на улице модель принимает за детей: с 0,6 таких втрое меньше. На доли в замере не влияет, дети там «неизвестно». */
const SURE_CHILD = 0.6;
const ASK_S = 0.4;
const ENOUGH = 6;
const FORGET_S = 10;
const MIN_H = 110, MIN_CONF = 0.5, MAX_COVER = 0.25, EDGE = 3;

function cover(a: Track, b: Track): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / (a.w * a.h) : 0;
}
/** Человек виден целиком и достаточно крупно. W и H — кадр в пикселях. */
export function visible(p: Track, all: Track[], W: number, H: number): boolean {
  const w = p.w * W, h = p.h * H;
  if (p.kind !== "person" || p.conf < MIN_CONF || h < MIN_H || w / h < 0.18 || w / h > 0.9) return false;
  if (p.x * W < EDGE || p.y * H < EDGE || (p.x + p.w) * W > W - EDGE || (p.y + p.h) * H > H - EDGE) return false;
  return all.every((o) => o.id === p.id || o.conf < 0.3 || cover(p, o) <= MAX_COVER);
}

type Votes = { sum: number[]; weight: number; n: number; asked: number; seen: number };
export type AgeTally = { total: number; known: { age: Age; n: number }[] };
export const emptyAges = (): AgeTally => ({ total: 0, known: [] });

export class AgeBook {
  private votes = new Map<number, Votes>();
  private passed = new Map<number, { at: number; age: Age | null }>();

  reset() {
    this.passed.clear();
  }

  pass(id: number, at = 0) {
    if (!this.passed.has(id)) this.passed.set(id, { at, age: null });
  }

  /** Кого спросить на этом кадре: сначала тех, кого спрашивали реже, из них — кто крупнее. */
  next(tracks: Track[], W: number, H: number, t: number): Track | null {
    for (const c of tracks) {
      const v = this.votes.get(c.id);
      if (v) v.seen = t;
    }
    for (const [id, v] of this.votes) {
      if (t - v.seen <= FORGET_S && t >= v.seen) continue;
      const p = this.passed.get(id);
      if (p) p.age = this.age(id);
      this.votes.delete(id);
    }
    let best: Track | null = null, least = Infinity;
    for (const c of tracks) {
      const v = this.votes.get(c.id), n = v?.n ?? 0;
      if (v && (t - v.asked < ASK_S || n >= ENOUGH)) continue;
      if (n > least || (n === least && best && best.h >= c.h) || !visible(c, tracks, W, H)) continue;
      best = c;
      least = n;
    }
    if (best) {
      const v = this.votes.get(best.id) ?? { sum: AGES.map(() => 0), weight: 0, n: 0, asked: t, seen: t };
      v.asked = t;
      this.votes.set(best.id, v);
    }
    return best;
  }

  /** Ответ модели: доля каждой группы. h — высота человека в пикселях: крупный кадр весит больше. */
  answer(id: number, share: ArrayLike<number>, h: number) {
    const v = this.votes.get(id);
    if (!v) return;
    AGES.forEach((_, i) => (v.sum[i]! += share[i]! * h));
    v.weight += h;
    v.n++;
  }

  /** null — не разглядели или модель не уверена. */
  age(id: number): Age | null {
    const v = this.votes.get(id);
    if (!v) return this.passed.get(id)?.age ?? null;
    if (!v.weight) return null;
    const top = v.sum.indexOf(Math.max(...v.sum));
    return v.sum[top]! / v.weight >= (top === 0 ? SURE_CHILD : SURE) ? AGES[top]! : null;
  }

  /** По 15-минутным окнам, для замера. */
  windows(): NonNullable<CamLog["ages"]> {
    const out: NonNullable<CamLog["ages"]> = {};
    for (const [id, { at }] of this.passed) {
      const row = (out[Math.floor(at / WINDOW_MS) * WINDOW_MS] ??= {}), age = this.age(id) ?? NO_AGE;
      row[age] = (row[age] ?? 0) + 1;
    }
    return out;
  }

  /** Для показа. Детей на улице модель почти не узнаёт (services/cv/README.md): их числа не показываем, они среди неузнанных, как и в замере. */
  tally(): AgeTally {
    const by = new Map<Age, number>();
    for (const id of this.passed.keys()) {
      const age = this.age(id);
      if (age) by.set(age, (by.get(age) ?? 0) + 1);
    }
    return { total: this.passed.size, known: AGES.flatMap((age) => (age !== "0-14" && by.has(age) ? [{ age, n: by.get(age)! }] : [])) };
  }
}
