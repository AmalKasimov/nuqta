import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { boxesAt, countAt, crossings, parseClip } from "./clip";

const box = (id: number, x: number, kind: "person" | "car" = "person") => ({ id, x, y: 0.5, w: 0.1, h: 0.2, kind });

describe("live clip", () => {
  const clip = parseClip({
    duration: 4,
    line: { x: 0.5 },
    frames: [
      { t: 0, boxes: [box(1, 0.1), box(2, 0.75, "car")] },
      { t: 1, boxes: [box(1, 0.3), box(2, 0.6, "car")] },
      { t: 2, boxes: [box(1, 0.5), box(2, 0.4, "car")] }, // car crosses (center 0.65 → 0.45) at t=2, person at t=2 (0.35 → 0.55)
      { t: 3, boxes: [box(1, 0.7)] },
    ],
  });

  it("считает пересечения по центру бокса и треку id", () => {
    expect(crossings(clip).map((e) => [e.kind, e.t])).toEqual([
      ["person", 2],
      ["car", 2],
    ]);
  });

  it("счётчик растёт по циклам и не зависит от зашитых чисел", () => {
    const ev = crossings(clip);
    expect(countAt(ev, clip.duration, 1.9)).toEqual({ person: 0, car: 0 });
    expect(countAt(ev, clip.duration, 2)).toEqual({ person: 1, car: 1 });
    expect(countAt(ev, clip.duration, 10)).toEqual({ person: 3, car: 3 });
  });

  it("интерполирует между кадрами, бокс без пары остаётся как есть", () => {
    const mid = boxesAt(clip, 0.5);
    expect(mid.find((b) => b.id === 1)?.x).toBeCloseTo(0.2);
    expect(boxesAt(clip, 2.5).find((b) => b.id === 2)?.x).toBe(0.4);
  });

  it("голый массив кадров из docs/13 тоже читается и помечается демо", () => {
    const c = parseClip([
      { t: 0, boxes: [] },
      { t: 0.5, boxes: [] },
    ]);
    expect(c.demo).toBe(true);
    expect(c.duration).toBe(1);
  });

  it("демо-файл в public: каждый трек пересекает линию ровно раз за цикл", () => {
    const raw = JSON.parse(readFileSync(new URL("../../public/demo/live-boxes.json", import.meta.url), "utf8"));
    const c = parseClip(raw);
    const ev = crossings(c);
    const ids = new Set(c.frames.flatMap((f) => f.boxes.map((b) => b.id)));
    expect(c.demo).toBe(true);
    expect(ev.length).toBe(ids.size);
    expect(new Set(ev.map((e) => e.id)).size).toBe(ids.size);
  });
});
