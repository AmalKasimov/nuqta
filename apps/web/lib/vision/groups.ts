// Кто идёт вместе: люди рядом, одного направления и скорости, не меньше полутора секунд. Родство по видео не узнать,
// поэтому это «группа», а не «семья». Лиц и внешности не знает: только положение рамок.
import type { Crossing } from "./counter";
import type { Point, Track } from "./types";

/** Всё в ростах человека: 0,7 роста ≈ 1,2 м. */
const NEAR = 0.7;
/** Ребёнок рядом со взрослым ниже, но не втрое; больше разница — это человек вдалеке. */
const MIN_RATIO = 0.4;
const SPEED_DIFF = 0.45;
const MIN_SPEED = 0.15;
const TOGETHER_S = 1.5;
const MAX_SCORE = 3;
const PATH_S = 0.8;
const FORGET_S = 10;
/** Группа переходит линию не одновременно: последний отстаёт на несколько шагов. */
const PASS_S = 5;

export type Parties = { groups: number; people: number };
type Pair = { a: number; b: number; score: number; t: number };

export class GroupFinder {
  private paths = new Map<number, (Point & { t: number })[]>();
  private pairs = new Map<string, Pair>();
  private passed: Crossing[] = [];
  private party = new Map<number, number>();
  private last = -Infinity;
  passes: Parties = { groups: 0, people: 0 };
  constructor(public ratio = 16 / 9) {}

  /** Счёт с нуля; кто с кем идёт, помним. */
  resetPasses() {
    this.passed = [];
    this.party.clear();
    this.passes = { groups: 0, people: 0 };
  }

  /** Кадр сменил форму: счёт остаётся, пути прежних кадров не сравнимы. */
  resize(ratio: number) {
    this.ratio = ratio;
    this.paths.clear();
    this.pairs.clear();
  }

  /** Возвращает пары номеров, которые сейчас идут вместе. */
  update(tracks: Track[], crossed: Crossing[], t: number): [number, number][] {
    if (t < this.last) {
      this.paths.clear();
      this.pairs.clear();
      this.resetPasses();
    }
    const dt = Math.min(0.5, Math.max(0, t - this.last));
    this.last = t;
    const people = tracks.filter((x) => x.kind === "person").map((x) => {
      const p = { x: (x.x + x.w / 2) * this.ratio, y: x.y + x.h, t };
      const path = [...(this.paths.get(x.id) ?? []), p].filter((q) => t - q.t <= PATH_S);
      this.paths.set(x.id, path);
      const first = path[0]!, span = t - first.t;
      return { id: x.id, h: x.h, p, v: span >= PATH_S / 2 ? { x: (p.x - first.x) / span, y: (p.y - first.y) / span } : null };
    });
    for (const [id, path] of this.paths) if (t - path.at(-1)!.t > FORGET_S) this.paths.delete(id);
    for (const [k, p] of this.pairs) if (t - p.t > FORGET_S) this.pairs.delete(k);

    const now: [number, number][] = [];
    for (let i = 0; i < people.length; i++)
      for (let j = i + 1; j < people.length; j++) {
        const a = people[i]!, b = people[j]!;
        if (!a.v || !b.v) continue;
        const h = Math.max(a.h, b.h);
        const near = Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y) < NEAR * h && Math.min(a.h, b.h) / h > MIN_RATIO;
        const moving = Math.min(Math.hypot(a.v.x, a.v.y), Math.hypot(b.v.x, b.v.y)) > MIN_SPEED * h;
        const same = Math.hypot(a.v.x - b.v.x, a.v.y - b.v.y) < SPEED_DIFF * h;
        const key = this.key(a.id, b.id);
        let pair = this.pairs.get(key);
        if (!pair) {
          if (!near) continue;
          this.pairs.set(key, (pair = { a: a.id, b: b.id, score: 0, t }));
        }
        // Остановились рядом — ни за, ни против: и группа у витрины, и чужие на переходе стоят одинаково.
        if (near && same && moving) pair.score = Math.min(MAX_SCORE, pair.score + dt);
        else if (!near || !same) pair.score = Math.max(0, pair.score - dt);
        pair.t = t;
        if (pair.score >= TOGETHER_S) now.push([a.id, b.id]);
      }
    this.count(crossed, t);
    return now;
  }

  private key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

  private count(crossed: Crossing[], t: number) {
    this.passed = [...this.passed, ...crossed.filter((c) => c.group === "person")].filter((c) => t - c.t <= 2 * PASS_S);
    for (const a of this.passed)
      for (const b of this.passed) {
        if (a.id >= b.id || a.dir !== b.dir || Math.abs(a.t - b.t) > PASS_S) continue;
        if ((this.pairs.get(this.key(a.id, b.id))?.score ?? 0) < TOGETHER_S) continue;
        const pa = this.party.get(a.id), pb = this.party.get(b.id);
        if (pa !== undefined && pa === pb) continue;
        const to = pa ?? pb ?? a.id;
        if (pa !== undefined && pb !== undefined) for (const [id, p] of this.party) if (p === pb) this.party.set(id, to);
        this.party.set(a.id, to);
        this.party.set(b.id, to);
        this.passes = { groups: new Set(this.party.values()).size, people: this.party.size };
      }
  }
}
