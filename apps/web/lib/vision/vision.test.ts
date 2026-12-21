import { describe, expect, it } from "vitest";
import { decode, fitInput, INPUT_H, INPUT_W } from "./decode";
import { LineCounter } from "./counter";
import { Tracker } from "./tracker";
import type { Detection, Track } from "./types";

const N = 4;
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
    const f = fitInput(1280, 720); // 16:9 → 640×360, поля по 12 сверху и снизу
    expect(f).toEqual({ scale: 0.5, padX: 0, padY: 12 });
    const d = decode(
      raw([
        { cx: 320, cy: 192, w: 64, h: 180, cls: 0, p: 0.8 },
        { cx: 100, cy: 100, w: 20, h: 20, cls: 0, p: 0.1 },
        { cx: 200, cy: 200, w: 40, h: 40, cls: 16, p: 0.9 }, // собака
      ]), N, 1280, 720, 0.35);
    expect(d).toHaveLength(1);
    expect(d[0]!.x).toBeCloseTo(0.45);
    expect(d[0]!.y).toBeCloseTo(0.25);
    expect(d[0]!.w).toBeCloseTo(0.1);
    expect(d[0]!.h).toBeCloseTo(0.5);
  });
  it("portrait video gets side padding", () => {
    const f = fitInput(720, 1280);
    expect(f.padY).toBe(0);
    expect(f.padX).toBeCloseTo((INPUT_W - 720 * (INPUT_H / 1280)) / 2);
  });
  it("one vehicle seen as car and truck is one box; a person in front of it stays", () => {
    const d = decode(raw([
      { cx: 300, cy: 200, w: 100, h: 60, cls: 2, p: 0.7 },
      { cx: 302, cy: 200, w: 100, h: 60, cls: 7, p: 0.5 },
      { cx: 300, cy: 200, w: 90, h: 60, cls: 0, p: 0.6 },
    ]), N, 1280, 720, 0.35);
    expect(d.map((x) => x.kind).sort()).toEqual(["car", "person"]);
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
  it("jitter on the line counts nothing", () => {
    const c = new LineCounter();
    expect(walk(c, [0.49, 0.503, 0.497, 0.504, 0.49])).toHaveLength(0);
  });
  it("walking past the end of the line is not a crossing", () => {
    const c = new LineCounter({ a: { x: 0.5, y: 0.1 }, b: { x: 0.5, y: 0.4 } });
    expect(walk(c, [0.4, 0.6], 0.8)).toHaveLength(0);
  });
  it("a new line starts from zero", () => {
    const c = new LineCounter();
    walk(c, [0.4, 0.6]);
    c.reset({ a: { x: 0.2, y: 0 }, b: { x: 0.2, y: 1 } });
    expect(c.tally.person).toEqual({ in: 0, out: 0 });
  });
});
