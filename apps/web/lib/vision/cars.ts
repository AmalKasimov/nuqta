// Марки машин: кого и когда спросить у модели и что ответить. Правила те же, что в services/cv (crops.py usable,
// aggregate.py): марка — среднее за весь проезд, а не лучший кадр, и только если модель уверена хотя бы наполовину.
import NAMES from "./car-names.json";
import { WINDOW_MS, type CamLog } from "./log";
import type { Track } from "./types";

/** Ниже половины модель гадает: на экзамене с 0,5 ошибок не было (services/cv/README.md). */
const SURE = 0.5;
const ASK_S = 0.5;
/** Дальше спрашиваем, только если машина подъехала заметно ближе: припаркованную незачем узнавать весь день. */
const ENOUGH = 8;
const CLOSER = 1.15;
const FORGET_S = 10;
const MIN_W = 90, MIN_H = 64, MIN_CONF = 0.6, MAX_COVER = 0.15, EDGE = 3;

/** Доля a, закрытая b. */
function cover(a: Track, b: Track): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / (a.w * a.h) : 0;
}
/** Машина видна целиком и достаточно крупно. W и H — кадр в пикселях. */
export function readable(c: Track, all: Track[], W: number, H: number): boolean {
  const w = c.w * W, h = c.h * H;
  if (c.kind !== "car" || c.conf < MIN_CONF || w < MIN_W || h < MIN_H || w / h < 0.7 || w / h > 3.5) return false;
  if (c.x * W < EDGE || c.y * H < EDGE || (c.x + c.w) * W > W - EDGE || (c.y + c.h) * H > H - EDGE) return false;
  return all.every((o) => o.id === c.id || (o.kind !== "person" && o.conf < 0.3) || cover(c, o) <= MAX_COVER);
}

/** Марку не разглядели — так же её зовёт services/cv (sync.py). */
export const OTHER_CAR = "other";

type Votes = { by: Map<number, number>; weight: number; n: number; asked: number; tall: number; seen: number };
export type CarTally = { /** Сколько машин прошло линию. */ total: number; known: { name: string; n: number }[] };
export const emptyCars = (): CarTally => ({ total: 0, known: [] });

export class CarBook {
  private votes = new Map<number, Votes>();
  /** Прошли линию: во сколько и какая марка. Марка пишется сюда, когда машина уехала. */
  private passed = new Map<number, { at: number; name: string | null }>();

  /** Счёт с нуля; кто сейчас в кадре, того уже узнали. */
  reset() {
    this.passed.clear();
  }

  pass(id: number, at = 0) {
    if (!this.passed.has(id)) this.passed.set(id, { at, name: null });
  }

  /** Кого спросить на этом кадре. Сначала тех, кого спрашивали реже, из них — кто ближе. */
  next(tracks: Track[], W: number, H: number, t: number): Track | null {
    for (const c of tracks) {
      const v = this.votes.get(c.id);
      if (v) v.seen = t;
    }
    for (const [id, v] of this.votes) {
      if (t - v.seen <= FORGET_S && t >= v.seen) continue;
      const p = this.passed.get(id);
      if (p) p.name = this.name(id);
      this.votes.delete(id);
    }
    let best: Track | null = null, least = Infinity;
    for (const c of tracks) {
      const v = this.votes.get(c.id);
      if (v && (t - v.asked < ASK_S || (v.n >= ENOUGH && c.h * H < v.tall * CLOSER))) continue;
      const n = v?.n ?? 0;
      if (n > least || (n === least && best && best.h >= c.h) || !readable(c, tracks, W, H)) continue;
      best = c;
      least = n;
    }
    if (best) {
      const v = this.votes.get(best.id) ?? { by: new Map(), weight: 0, n: 0, asked: t, tall: 0, seen: t };
      v.asked = t;
      this.votes.set(best.id, v);
    }
    return best;
  }

  /** Ответ модели. h — высота машины в пикселях: крупный кадр весит больше. */
  answer(id: number, model: number, conf: number, h: number) {
    const v = this.votes.get(id);
    if (!v) return;
    v.by.set(model, (v.by.get(model) ?? 0) + conf * h * h);
    v.weight += h * h;
    v.n++;
    v.tall = Math.max(v.tall, h);
  }

  /** null — не узнали или это модель не из списка. */
  name(id: number): string | null {
    const v = this.votes.get(id);
    if (!v) return this.passed.get(id)?.name ?? null;
    let model = -1, sum = 0;
    for (const [m, s] of v.by) if (s > sum) [model, sum] = [m, s];
    return sum / v.weight >= SURE ? NAMES[model] || null : null;
  }

  /** То же по 15-минутным окнам, для замера. */
  windows(): NonNullable<CamLog["cars"]> {
    const out: NonNullable<CamLog["cars"]> = {};
    for (const [id, { at }] of this.passed) {
      const row = (out[Math.floor(at / WINDOW_MS) * WINDOW_MS] ??= {}), name = this.name(id) ?? OTHER_CAR;
      row[name] = (row[name] ?? 0) + 1;
    }
    return out;
  }

  tally(): CarTally {
    const by = new Map<string, number>();
    for (const id of this.passed.keys()) {
      const name = this.name(id);
      if (name) by.set(name, (by.get(name) ?? 0) + 1);
    }
    return { total: this.passed.size, known: [...by].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)) };
  }
}
