import { describe, expect, it } from "vitest";
import { LineCounter } from "./counter";
import type { Line, Track } from "./types";

const LINE: Line = { a: { x: 0.5, y: 0.3 }, b: { x: 0.5, y: 0.9 } };
/** Рост 0,2 кадра, ноги на 0,6. x — середина. */
const at = (id: number, x: number, y = 0.6): Track => ({ id, kind: "person", conf: 0.9, x: x - 0.02, y: y - 0.2, w: 0.04, h: 0.2 });
/** Каждая запись: номер, откуда, куда, с какой по какую секунду. Идёт ровно, 10 кадров в секунду. */
type Walk = [id: number, from: number, to: number, start: number, end: number, y?: number];
function run(walks: Walk[], line = LINE, end = 14) {
  const c = new LineCounter(line, 1);
  let n = 0;
  for (let i = 0; i <= end * 10; i++) {
    const t = i / 10;
    const seen = walks.filter(([, , , a, b]) => t >= a && t <= b).map(([id, f, to, a, b, y]) => at(id, f + ((to - f) * (t - a)) / (b - a), y));
    n += c.update(seen, t).length;
  }
  const p = c.tally.person;
  expect(n).toBe(p.in + p.out);
  return [p.in + p.out, c.repeats];
}

describe("broken passes", () => {
  it("lost right at the line and never seen again is one pass", () => {
    expect(run([[1, 0.2, 0.51, 0, 3]])).toEqual([1, 0]);
  });
  it("found at the line and gone further is one pass", () => {
    expect(run([[1, 0.5, 0.8, 0, 3]])).toEqual([1, 0]);
  });
  it("lost at the line and found behind it under a new number is one person", () => {
    expect(run([[1, 0.2, 0.5, 0, 3], [2, 0.5, 0.8, 3.5, 6]])).toEqual([1, 0]);
    expect(run([[1, 0.2, 0.5, 0, 3], [2, 0.42, 0.8, 3.2, 6]])).toEqual([1, 0]); // новый номер ещё до линии: проход засчитает она сама
  });
  it("two people, one number each way broken: both count", () => {
    expect(run([[1, 0.2, 0.5, 0, 3], [2, 0.5, 0.2, 3.3, 6]])).toEqual([2, 0]);
  });
  it("a usual pass is still counted once", () => {
    expect(run([[1, 0.2, 0.8, 0, 5]])).toEqual([1, 0]);
  });
  it("came up to the line and went back, stood at it for long, or was lost far from it: nothing", () => {
    expect(run([[1, 0.2, 0.5, 0, 3], [1, 0.5, 0.2, 3.1, 6]])).toEqual([0, 0]);
    expect(run([[1, 0.2, 0.5, 0, 3], [1, 0.5, 0.5, 3.1, 8]])).toEqual([0, 0]);
    expect(run([[1, 0.2, 0.42, 0, 3]])).toEqual([0, 0]);
    expect(run([[1, 0.45, 0.5, 0, 1]])).toEqual([0, 0]);
  });
  it("beyond the end of the line nothing counts", () => {
    expect(run([[1, 0.2, 0.5, 0, 3, 0.25], [2, 0.5, 0.8, 5, 8, 0.95]])).toEqual([0, 0]);
  });
  it("a door is not affected", () => {
    expect(run([[1, 0.2, 0.5, 0, 3]], { ...LINE, door: true })).toEqual([0, 0]);
  });
  it("the start over forgets those who were waiting", () => {
    const c = new LineCounter(LINE, 1);
    for (let i = 0; i <= 30; i++) c.update([at(1, 0.2 + i * 0.01)], i / 10);
    c.reset();
    expect(c.update([], 20)).toEqual([]);
  });
});
