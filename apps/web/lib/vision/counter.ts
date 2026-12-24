// Счёт проходов через линию. Точка объекта — низ рамки (ноги, колёса).
// 1) Вокруг линии нейтральная полоса шириной с рост самого объекта (доля): кто мнётся в ней, никуда не прошёл.
//    Проход — только из-за полосы с одной стороны за полосу с другой.
// 2) Один человек — один проход: пошёл обратно или ходит туда-сюда — это «повтор», в поток не идёт.
//    У двери иначе: зашёл и вышел — два разных события, выход считаем. А вышел и вернулся — не новый покупатель.
// 3) Чей номер оборвался у самой линии, тех досчитывает broken.ts. У двери нет: там пропасть у порога и значит войти.
import { Broken, type Half } from "./broken";
import { groupOf, type Group, type Line, type Point, type Track } from "./types";

export type Crossing = { id: number; group: Group; dir: "in" | "out"; t: number };
export type Tally = Record<Group, { in: number; out: number }>;
export const emptyTally = (): Tally => ({ person: { in: 0, out: 0 }, vehicle: { in: 0, out: 0 } });

/** Полоса по каждую сторону линии в долях роста объекта: у человека 0,3 роста ≈ полметра. */
const BAND: Record<Group, number> = { person: 0.3, vehicle: 0.25 };
/** На пороге места мало: за дверью видно шаг-другой, полоса 0,3 роста теряла 53 из 65 проходов (services/cv/README.md). */
const DOOR_BAND = 0.1;
const MIN_BAND = 0.012;
/** Трекер помнит пропавшего 3 с, номер после этого не вернётся. */
const FORGET_S = 10;
export const DEFAULT_LINE: Line = { a: { x: 0.5, y: 0.08 }, b: { x: 0.5, y: 0.96 } };
/** Порог двери, снятой снаружи: внутрь — вверх по кадру. */
export const DOOR_LINE: Line = { a: { x: 0.35, y: 0.6 }, b: { x: 0.65, y: 0.6 }, door: true };
/** Вторая линия в режиме двери: поперёк тротуара рядом с ней, считает прохожих за те же минуты. */
export const PASS_LINE: Line = { a: { x: 0.25, y: 0.55 }, b: { x: 0.25, y: 0.95 } };

const cross = (o: Point, p: Point, q: Point) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
/** Расстояние до прямой со знаком: плюс — слева от a→b. */
export function signedDistance(l: Line, p: Point): number {
  return cross(l.a, l.b, p) / (Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y) || 1);
}
/** Конец у самого края кадра продлеваем за край: у близких людей ноги обрезаны кадром, и они прошли бы «под» линией. */
const EDGE = 0.06;
const BEYOND = 0.15;
function toEdge(end: Point, other: Point): Point {
  if (Math.min(end.x, end.y, 1 - end.x, 1 - end.y) > EDGE) return end;
  const k = BEYOND / (Math.hypot(end.x - other.x, end.y - other.y) || 1);
  return { x: end.x + (end.x - other.x) * k, y: end.y + (end.y - other.y) * k };
}
function segmentsMeet(l: Line, p: Point, q: Point): boolean {
  return cross(l.a, l.b, p) * cross(l.a, l.b, q) <= 0 && cross(p, q, l.a) * cross(p, q, l.b) <= 0;
}

/** side — сторона, на которой объект точно был; through — перешёл ли сам отрезок, а не обошёл его. */
type State = { p: Point; side: 1 | -1 | 0; through: boolean; counted: { in: boolean; out: boolean }; t: number };

export class LineCounter {
  private seen = new Map<number, State>();
  private broken = new Broken();
  private raw!: Line;
  private line!: Line;
  tally = emptyTally();
  /** Повторные проходы тех, кого уже посчитали. */
  repeats = 0;
  /** Линия — в долях кадра; внутри считаем в высотах кадра, чтобы полоса была одинаковой по всем направлениям. */
  constructor(line: Line = DEFAULT_LINE, private ratio = 16 / 9) {
    this.reset(line, ratio);
  }
  get door() {
    return !!this.raw.door;
  }
  private at = (p: Point): Point => ({ x: p.x * this.ratio, y: p.y });
  private place = (l: Line): Line => ({ a: this.at(toEdge(l.a, l.b)), b: this.at(toEdge(l.b, l.a)) });

  /** Новая линия — счёт с нуля: старые проходы к ней не относятся. */
  reset(line: Line = this.raw, ratio = this.ratio) {
    this.ratio = ratio;
    this.raw = line;
    this.line = this.place(line);
    this.seen.clear();
    this.broken.clear();
    this.tally = emptyTally();
    this.repeats = 0;
  }

  /** Кадр сменил форму (повернули телефон, камера вернулась с другим размером): счёт остаётся, точки прежних кадров забываем. */
  resize(ratio: number) {
    this.ratio = ratio;
    this.line = this.place(this.raw);
    this.seen.clear();
    this.broken.clear();
  }

  update(tracks: Track[], t: number): Crossing[] {
    const out: Crossing[] = [];
    const add = (c: Crossing) => {
      this.tally[c.group][c.dir]++;
      out.push(c);
    };
    const half = (h: Half | null) => {
      if (!h) return;
      const dir = h.to < 0 ? "in" : "out", s = this.seen.get(h.id);
      if (s) s.counted[dir] = true;
      add({ id: h.id, group: "person", dir, t: h.t });
    };
    this.broken.gone(t).forEach(half);
    for (const [id, s] of this.seen) if (t - s.t > FORGET_S || t < s.t) this.seen.delete(id);
    for (const tr of tracks) {
      const group = groupOf(tr.kind), before = out.length + this.repeats;
      const p = this.at({ x: tr.x + tr.w / 2, y: tr.y + tr.h });
      this.pass(tr, group, p, t, add);
      if (group !== "person" || this.raw.door) continue;
      const k = this.beside(p) ? signedDistance(this.line, p) / tr.h : null;
      half(this.broken.see(tr.id, k, out.length + this.repeats > before, t));
    }
    return out;
  }

  /** Напротив самого отрезка, а не его продолжения: мимо конца линии проходов нет. */
  private beside(p: Point): boolean {
    const { a, b } = this.line, x = b.x - a.x, y = b.y - a.y;
    const k = ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1);
    return k >= 0 && k <= 1;
  }

  private pass(tr: Track, group: Group, p: Point, t: number, add: (c: Crossing) => void) {
    const d = signedDistance(this.line, p);
    const band = Math.max(MIN_BAND, (this.raw.door && group === "person" ? DOOR_BAND : BAND[group]) * tr.h);
    const clear = Math.abs(d) >= band;
    const now = d > 0 ? 1 : -1;
    const s = this.seen.get(tr.id);
    if (!s) {
      this.seen.set(tr.id, { p, side: clear ? now : 0, through: false, counted: { in: false, out: false }, t });
      return;
    }
    if (cross(this.line.a, this.line.b, s.p) * cross(this.line.a, this.line.b, p) <= 0) s.through = segmentsMeet(this.line, s.p, p);
    // Машина за кадр проскакивает полосу целиком и может пропасть сразу за линией: её засчитываем сразу.
    const leap = group === "vehicle" && Math.abs(d - signedDistance(this.line, s.p)) >= band;
    s.p = p;
    s.t = t;
    if (!clear && !leap) return;
    if (s.side && s.side !== now && s.through) {
      const dir = now < 0 ? "in" : "out";
      if (s.counted.out || (this.raw.door && group === "person" ? s.counted[dir] : s.counted.in)) this.repeats++;
      else {
        s.counted[dir] = true;
        add({ id: tr.id, group, dir, t });
      }
    }
    s.side = now;
    s.through = false;
  }
}
