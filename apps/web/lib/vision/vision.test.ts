import { describe, expect, it } from "vitest";
import { decode, dedupe, fitInput } from "./decode";
import { LineCounter } from "./counter";
import { Tracker } from "./tracker";
import type { Detection, Track } from "./types";

const N = 4;
const IN = { w: 640, h: 384 };
function raw(rows: { cx: number; cy: number; w: number; h: number; cls: number; p: number }[]) {
  const out = new Float32Array(84 * N);
  rows.forEach((r, i) => {
    out[i] = r.cx;
    out[N + i] = r.cy;
    out[2 * N + i] = r.w;
    out[3 * N + i] = r.h;
    out[(4 + r.cls) * N + i] = r.p;
  });
  return out;
}
const person = (x: number, y = 0.4): Detection => ({ kind: "person", conf: 0.9, x, y, w: 0.05, h: 0.2 });
const track = (id: number, x: number, bottom = 0.6): Track => ({ ...person(x - 0.025, bottom - 0.2), id });

describe("decode", () => {
  it("undoes the letterbox and drops weak and foreign classes", () => {
    const f = fitInput(1280, 720, IN); // 16:9 → 640×360, поля по 12 сверху и снизу
    expect(f).toEqual({ scale: 0.5, padX: 0, padY: 12 });
    const d = decode(
      raw([
        { cx: 320, cy: 192, w: 64, h: 180, cls: 0, p: 0.8 },
        { cx: 100, cy: 100, w: 20, h: 20, cls: 0, p: 0.1 },
        { cx: 200, cy: 200, w: 40, h: 40, cls: 16, p: 0.9 }, // собака
      ]), N, 1280, 720, IN, 0.35);
    expect(d).toHaveLength(1);
    expect(d[0]!.x).toBeCloseTo(0.45);
    expect(d[0]!.y).toBeCloseTo(0.25);
    expect(d[0]!.w).toBeCloseTo(0.1);
    expect(d[0]!.h).toBeCloseTo(0.5);
  });
  it("portrait video gets side padding", () => {
    const f = fitInput(720, 1280, IN);
    expect(f.padY).toBe(0);
    expect(f.padX).toBeCloseTo((IN.w - 720 * (IN.h / 1280)) / 2);
  });
  it("portrait video in a portrait input keeps its place and size", () => {
    const [d] = decode(raw([{ cx: 136, cy: 720, w: 54.4, h: 192, cls: 0, p: 0.8 }]), N, 720, 1280, { w: 544, h: 960 }, 0.35);
    expect(d!.x + d!.w / 2).toBeCloseTo(134 / 540, 3); // поля по 2 px
    expect(d!.y + d!.h / 2).toBeCloseTo(0.75);
    expect(d!.h).toBeCloseTo(0.2);
  });
  it("one vehicle seen as car and truck is one box; a person in front of it stays", () => {
    const d = decode(raw([
      { cx: 300, cy: 200, w: 100, h: 60, cls: 2, p: 0.7 },
      { cx: 302, cy: 200, w: 100, h: 60, cls: 7, p: 0.5 },
      { cx: 300, cy: 200, w: 90, h: 60, cls: 0, p: 0.6 },
    ]), N, 1280, 720, IN, 0.35);
    expect(d.map((x) => x.kind).sort()).toEqual(["car", "person"]);
  });
});

describe("dedupe", () => {
  const box = (kind: Detection["kind"], conf: number, x: number, w: number, h = 0.12): Detection => ({ kind, conf, x, y: 0.4, w, h });
  it("a car boxed whole and up to a tree is one car", () => {
    expect(dedupe([box("car", 0.5, 0.1, 0.1), box("car", 0.8, 0.1, 0.18)])).toHaveLength(1);
  });
  it("a car in front of a bus and a person half behind another stay", () => {
    expect(dedupe([box("bus", 0.9, 0.1, 0.4, 0.4), box("car", 0.8, 0.2, 0.15)])).toHaveLength(2);
    expect(dedupe([box("person", 0.9, 0.1, 0.05), box("person", 0.6, 0.12, 0.025)])).toHaveLength(2);
  });
});

describe("Tracker", () => {
  it("keeps one id for a walking person and survives a short occlusion", () => {
    const tr = new Tracker();
    const ids = new Set<number>();
    for (let i = 0; i < 20; i++) {
      const hidden = i === 9 || i === 10;
      for (const x of tr.update(hidden ? [] : [person(0.2 + i * 0.015)], i * 0.15)) ids.add(x.id);
    }
    expect(ids.size).toBe(1);
  });
  it("two people walking past each other keep two ids; a single flicker is not shown", () => {
    const tr = new Tracker();
    const ids = new Set<number>();
    for (let i = 0; i < 20; i++) {
      const flicker = i === 5 ? [person(0.9, 0.1)] : [];
      for (const x of tr.update([person(0.2 + i * 0.02, 0.4), person(0.6 - i * 0.02, 0.7), ...flicker], i * 0.15)) ids.add(x.id);
    }
    expect(ids.size).toBe(2);
  });
  it("a weak box continues a known person but never starts a new one", () => {
    const tr = new Tracker();
    const weak = (d: Detection) => ({ ...d, conf: 0.15 });
    const ids = new Set<number>();
    let shown = 0;
    for (let i = 0; i < 20; i++) {
      const p = person(0.2 + i * 0.01);
      for (const x of tr.update([i > 6 && i < 14 ? weak(p) : p, weak(person(0.8, 0.1))], i * 0.1, 0.35)) {
        ids.add(x.id);
        shown++;
      }
    }
    expect(ids.size).toBe(1);
    expect(shown).toBe(18);
  });
  it("someone walking past a mannequin does not take over its id", () => {
    const tr = new Tracker();
    const dummy: Detection = { kind: "person", conf: 0.5, x: 0.55, y: 0.21, w: 0.05, h: 0.16 };
    const at = (i: number): Detection => ({ kind: "person", conf: 0.9, x: 0.4 + (i - 30) * 0.02, y: 0.28, w: 0.09, h: 0.28 });
    const dummies = new Set<number>(), walkers = new Set<number>();
    for (let i = 0; i < 50; i++) {
      const behind = i >= 35 && i < 42; // прохожий заслонил витрину
      for (const x of tr.update([...(behind ? [] : [dummy]), ...(i >= 30 ? [at(i)] : [])], i * 0.15)) (x.h > 0.2 ? walkers : dummies).add(x.id);
    }
    expect(walkers.size).toBe(1);
    expect(dummies.size).toBe(1);
    expect([...walkers][0]).not.toBe([...dummies][0]);
  });
  it("someone who stood still and walks off keeps the id at 6 and at 3 frames a second", () => {
    for (const dt of [1 / 6, 1 / 3]) {
      const tr = new Tracker();
      const ids = new Set<number>();
      // Разгон за полсекунды до 0,7 роста в секунду — обычный шаг.
      let x = 0.3;
      for (let t = 0; t < 8; t += dt) {
        if (t > 4) x += (Math.min(1, (t - 4) / 0.5) * 0.7 * 0.2 * dt) / (16 / 9);
        for (const p of tr.update([person(x)], t)) ids.add(p.id);
      }
      expect(ids.size).toBe(1);
    }
  });
  it("a person hidden for two seconds comes back with the same id", () => {
    const tr = new Tracker();
    const ids = new Set<number>();
    for (let i = 0; i < 40; i++) for (const x of tr.update(i >= 10 && i < 30 ? [] : [person(0.4)], i * 0.1)) ids.add(x.id);
    expect(ids.size).toBe(1);
  });
  it("a fast walker hidden for a second is looked for further along the way", () => {
    const tr = new Tracker();
    let id = 0;
    for (let i = 0; i < 8; i++) id = tr.update([person(0.1 + i * 0.021)], i / 10)[0]?.id ?? id;
    expect(tr.update([person(0.1 + 17 * 0.021)], 1.7).map((x) => x.id)).toEqual([id]);
  });
  it("of two people walking side by side the visible one keeps the number: feet tell who is closer", () => {
    const tr = new Tracker();
    const far = (x: number) => person(x), near = (x: number) => person(x + 0.01, 0.435);
    let ids: number[] = [];
    for (let i = 0; i < 6; i++) ids = tr.update([far(0.3), near(0.3)], i / 10).map((x) => x.id);
    expect(tr.update([near(0.29)], 0.6).map((x) => x.id)).toEqual([ids[1]]);
  });
  it("the number of a small distant person does not jump to a tall one who walks in front", () => {
    const tr = new Tracker();
    const far: Detection = { kind: "person", conf: 0.9, x: 0.46, y: 0.4, w: 0.08, h: 0.3 };
    const near = (x: number): Detection => ({ kind: "person", conf: 0.9, x, y: 0.32, w: 0.13, h: 0.55 });
    let id = 0;
    // Дальний идёт, но медленно, стоящим его не назвать.
    for (let i = 0; i < 10; i++) id = tr.update([{ ...far, x: 0.4 + i * 0.006 }], i * 0.1)[0]?.id ?? id;
    const ids = new Set<number>();
    for (let i = 0; i < 6; i++) for (const x of tr.update([near(0.43 + i * 0.03)], 1 + i * 0.1)) ids.add(x.id);
    expect(id).toBeGreaterThan(0);
    expect([...ids]).toHaveLength(1);
    expect(ids.has(id)).toBe(false);
  });
});

describe("LineCounter", () => {
  const walk = (c: LineCounter, xs: number[], bottom = 0.6, id = 1) => xs.flatMap((x, i) => c.update([track(id, x, bottom)], i * 0.2));
  it("counts each direction once", () => {
    const c = new LineCounter();
    expect(walk(c, [0.4, 0.45, 0.55, 0.6])).toHaveLength(1);
    expect(walk(c, [0.6, 0.55, 0.45], 0.6, 2)).toHaveLength(1);
    expect(c.tally.person.in + c.tally.person.out).toBe(2);
    expect(c.tally.person.in).toBe(1);
  });
  it("milling around the line is not flow; a real pass is", () => {
    const c = new LineCounter();
    expect(walk(c, [0.4, 0.475, 0.525, 0.48, 0.52, 0.47, 0.4])).toHaveLength(0);
    expect(walk(c, [0.4, 0.475, 0.525, 0.6], 0.6, 2)).toHaveLength(1);
  });
  it("one person going back and forth is one pass, the rest are repeats", () => {
    const c = new LineCounter();
    expect(walk(c, [0.4, 0.6, 0.4, 0.6, 0.4])).toHaveLength(1);
    expect(c.repeats).toBe(3);
  });
  it("several people milling at once add nothing, those who pass count once each", () => {
    const c = new LineCounter();
    const mill = [0.4, 0.48, 0.52, 0.48, 0.53, 0.47, 0.4];
    const pass = [0.3, 0.4, 0.48, 0.55, 0.65, 0.7, 0.75];
    mill.forEach((x, i) => c.update([track(1, x), track(2, 1 - x), track(3, x - 0.005), track(4, pass[i]!), track(5, 1 - pass[i]!)], i * 0.2));
    expect(c.tally.person).toEqual({ in: 1, out: 1 });
  });
  it("a fast vehicle lost right behind the line still counts", () => {
    const c = new LineCounter();
    const car = (x: number): Track => ({ id: 9, kind: "car", conf: 0.9, x: x - 0.1, y: 0.4, w: 0.2, h: 0.2 });
    expect([0.3, 0.42, 0.51].flatMap((x, i) => c.update([car(x)], i * 0.1))).toHaveLength(1);
  });
  it("jitter on the line counts nothing", () => {
    const c = new LineCounter();
    expect(walk(c, [0.49, 0.503, 0.497, 0.504, 0.49])).toHaveLength(0);
  });
  it("walking past the end of the line is not a crossing", () => {
    const c = new LineCounter({ a: { x: 0.5, y: 0.1 }, b: { x: 0.5, y: 0.4 } });
    expect(walk(c, [0.4, 0.6], 0.8)).toHaveLength(0);
  });
  // Порог двери: снаружи до линии 0,04 кадра, внутри видно ещё 0,06, рост человека 0,2 кадра.
  const enter = (c: LineCounter, ys: number[], id = 1) => ys.flatMap((y, i) => c.update([track(id, 0.5, y)], i * 0.2));
  it("a door line sees a short step inside that a street line misses", () => {
    const line = { a: { x: 0.35, y: 0.6 }, b: { x: 0.65, y: 0.6 } };
    const steps = [0.64, 0.62, 0.59, 0.56, 0.54];
    expect(enter(new LineCounter(line), steps)).toHaveLength(0);
    const door = new LineCounter({ ...line, door: true });
    expect(enter(door, steps).map((x) => x.dir)).toEqual(["in"]);
    expect(enter(door, [...steps].reverse(), 2).map((x) => x.dir)).toEqual(["out"]);
  });
  it("at a door the same person coming in and going out is one entry and one exit; pacing adds nothing", () => {
    const door = new LineCounter({ a: { x: 0.35, y: 0.6 }, b: { x: 0.65, y: 0.6 }, door: true });
    const pace = [0.64, 0.62, 0.59, 0.56, 0.54, 0.56, 0.59, 0.62, 0.64];
    expect(enter(door, [...pace, ...pace]).map((x) => x.dir)).toEqual(["in", "out"]);
    expect(door.repeats).toBe(2);
    // Вышел и вернулся (продавец, курильщик) — это не новый вошедший.
    expect(enter(door, [0.54, 0.56, 0.59, 0.62, 0.64, 0.62, 0.59, 0.56, 0.54], 2).map((x) => x.dir)).toEqual(["out"]);
  });
  it("a door line ignores jitter on the threshold and people walking along it", () => {
    const door = new LineCounter({ a: { x: 0.35, y: 0.6 }, b: { x: 0.65, y: 0.6 }, door: true });
    expect(enter(door, [0.61, 0.595, 0.607, 0.592, 0.61])).toHaveLength(0);
    expect(walk(door, [0.2, 0.35, 0.5, 0.65, 0.8], 0.64, 2)).toHaveLength(0);
  });
  it("a frame that changes shape keeps the count", () => {
    const c = new LineCounter();
    walk(c, [0.3, 0.4, 0.6, 0.7]);
    c.resize(9 / 16);
    expect(c.tally.person.in + c.tally.person.out).toBe(1);
    walk(c, [0.1, 0.3, 0.7, 0.9], 0.6, 2);
    expect(c.tally.person.in + c.tally.person.out).toBe(2);
  });
  it("a new line starts from zero", () => {
    const c = new LineCounter();
    walk(c, [0.4, 0.6]);
    c.reset({ a: { x: 0.2, y: 0 }, b: { x: 0.2, y: 1 } });
    expect(c.tally.person).toEqual({ in: 0, out: 0 });
  });
});

describe("line near the frame edge", () => {
  const close = (x: number): Track => ({ kind: "person", conf: 0.9, x: x - 0.1, y: 0.17, w: 0.2, h: 0.83, id: 1 });
  const pass = (bottom: number) => {
    const c = new LineCounter({ a: { x: 0.5, y: 0.08 }, b: { x: 0.5, y: bottom } });
    [0.9, 0.7, 0.3, 0.1].forEach((x, i) => c.update([close(x)], i * 0.2));
    return c.tally.person.in + c.tally.person.out;
  };
  it("counts a close person whose feet are cut off by the frame, but not one who walks around a short line", () => {
    expect(pass(0.96)).toBe(1);
    expect(pass(0.65)).toBe(0);
  });
  it("still counts them after the frame changes shape", () => {
    const c = new LineCounter();
    c.resize(4 / 3);
    [0.9, 0.7, 0.3, 0.1].forEach((x, i) => c.update([close(x)], i * 0.2));
    expect(c.tally.person.in + c.tally.person.out).toBe(1);
  });
});
