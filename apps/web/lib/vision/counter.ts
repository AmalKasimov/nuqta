// Счёт проходов через линию. Точка объекта — низ рамки (ноги, колёса). Сторона засчитывается, только когда объект
// отошёл от линии на EPS: дрожание рамки у линии не накручивает счётчик.
import { groupOf, type Group, type Line, type Point, type Track } from "./types";

export type Crossing = { id: number; group: Group; dir: "in" | "out"; t: number };
export type Tally = Record<Group, { in: number; out: number }>;
export const emptyTally = (): Tally => ({ person: { in: 0, out: 0 }, vehicle: { in: 0, out: 0 } });

const EPS = 0.008;
const FORGET_S = 10;
export const DEFAULT_LINE: Line = { a: { x: 0.5, y: 0.08 }, b: { x: 0.5, y: 0.96 } };

const cross = (o: Point, p: Point, q: Point) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
/** Расстояние до прямой со знаком: плюс — слева от a→b. */
export function signedDistance(l: Line, p: Point): number {
  return cross(l.a, l.b, p) / (Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y) || 1);
}
function segmentsMeet(l: Line, p: Point, q: Point): boolean {
  return cross(l.a, l.b, p) * cross(l.a, l.b, q) <= 0 && cross(p, q, l.a) * cross(p, q, l.b) <= 0;
}

export class LineCounter {
  private last = new Map<number, { p: Point; side: 1 | -1; t: number }>();
  tally = emptyTally();
  constructor(public line: Line = DEFAULT_LINE) {}

  /** Новая линия — счёт с нуля: старые проходы к ней не относятся. */
  reset(line: Line = this.line) {
    this.line = line;
    this.last.clear();
    this.tally = emptyTally();
  }

  update(tracks: Track[], t: number): Crossing[] {
    const out: Crossing[] = [];
    for (const [id, s] of this.last) if (t - s.t > FORGET_S || t < s.t) this.last.delete(id);
    for (const tr of tracks) {
      const p = { x: tr.x + tr.w / 2, y: tr.y + tr.h };
      const d = signedDistance(this.line, p);
      const prev = this.last.get(tr.id);
      if (Math.abs(d) < EPS) {
        if (prev) prev.t = t;
        continue;
      }
      const side = d > 0 ? 1 : -1;
      if (prev && prev.side !== side && segmentsMeet(this.line, prev.p, p)) {
        const c: Crossing = { id: tr.id, group: groupOf(tr.kind), dir: side < 0 ? "in" : "out", t };
        this.tally[c.group][c.dir]++;
        out.push(c);
      }
      this.last.set(tr.id, { p, side, t });
    }
    return out;
  }
}
