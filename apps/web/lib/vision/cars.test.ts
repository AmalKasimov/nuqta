import { describe, expect, it } from "vitest";
import NAMES from "./car-names.json";
import { CarBook, readable } from "./cars";
import type { Track } from "./types";

const car = (id: number, x = 0.3, o: Partial<Track> = {}): Track => ({ id, kind: "car", conf: 0.8, x, y: 0.4, w: 0.2, h: 0.2, ...o });
const COBALT = NAMES.indexOf("Chevrolet Cobalt"), SPARK = NAMES.indexOf("Chevrolet Spark"), OTHER = NAMES.indexOf("");
const W = 1280, H = 720;
/** Спросить и ответить. */
const ask = (b: CarBook, c: Track, t: number, model: number, conf: number, h = 100) => {
  expect(b.next([c], W, H, t)?.id).toBe(c.id);
  b.answer(c.id, model, conf, h);
};

describe("readable", () => {
  it("takes a whole car, close enough", () => expect(readable(car(1), [car(1)], W, H)).toBe(true));
  it("skips small, cut, unsure and non-cars", () => {
    for (const o of [{ w: 0.05, h: 0.05 }, { x: 0 }, { y: 0.8 }, { conf: 0.5 }, { kind: "bus" as const }]) expect(readable(car(1, 0.3, o), [], W, H)).toBe(false);
  });
  it("skips a car covered by a neighbour or a person", () => {
    expect(readable(car(1), [car(1), car(2, 0.4)], W, H)).toBe(false);
    expect(readable(car(1), [car(1), car(2, 0.35, { kind: "person", conf: 0.2, w: 0.06 })], W, H)).toBe(false);
    expect(readable(car(1), [car(1), car(2, 0.6)], W, H)).toBe(true);
  });
});

describe("CarBook", () => {
  it("names a car only when half sure over the whole pass", () => {
    const b = new CarBook();
    ask(b, car(1), 0, SPARK, 0.9, 50);
    expect(b.name(1)).toBe("Chevrolet Spark");
    ask(b, car(1), 1, COBALT, 0.9, 200); // крупный кадр весит больше
    expect(b.name(1)).toBe("Chevrolet Cobalt");
    ask(b, car(2), 2, COBALT, 0.45);
    expect(b.name(2)).toBeNull();
    ask(b, car(3), 3, OTHER, 0.99);
    expect(b.name(3)).toBeNull();
  });
  it("counts each car once and says how many were not recognised", () => {
    const b = new CarBook();
    for (const [id, model] of [[1, COBALT], [2, COBALT], [3, SPARK]] as const) {
      ask(b, car(id), id, model, 0.9);
      b.pass(id);
      b.pass(id);
    }
    b.pass(4);
    const want = { total: 4, known: [{ name: "Chevrolet Cobalt", n: 2 }, { name: "Chevrolet Spark", n: 1 }] };
    expect(b.tally()).toEqual(want);
    b.next([], W, H, 100); // уехали: ответ остаётся
    expect(b.tally()).toEqual(want);
    expect(b.name(1)).toBe("Chevrolet Cobalt");
    b.reset();
    expect(b.tally()).toEqual({ total: 0, known: [] });
  });
  it("splits cars by quarter hour for the measurement", () => {
    const b = new CarBook(), Q = 900_000;
    ask(b, car(1), 1, COBALT, 0.9);
    b.pass(1, Q - 1);
    b.pass(2, Q);
    expect(b.windows()).toEqual({ 0: { "Chevrolet Cobalt": 1 }, [Q]: { other: 1 } });
    ask(b, car(2), 2, SPARK, 0.9); // узнали уже после линии
    b.next([], W, H, 100);
    expect(b.windows()[Q]).toEqual({ "Chevrolet Spark": 1 });
  });
  it("asks everyone in turn and leaves a parked car alone", () => {
    const b = new CarBook();
    const both = [car(1, 0.1), car(2, 0.6)];
    const first = b.next(both, W, H, 0)!.id;
    b.answer(first, COBALT, 0.9, 100);
    expect(b.next(both, W, H, 0.1)!.id).not.toBe(first);
    const p = new CarBook();
    let n = 0;
    for (let t = 0; t < 60; t++) if (p.next([car(1)], W, H, t)) {
      n++;
      p.answer(1, COBALT, 0.9, 144);
    }
    expect(n).toBe(8);
    expect(p.next([car(1, 0.3, { w: 0.3, h: 0.3 })], W, H, 61)?.id).toBe(1);
  });
});
