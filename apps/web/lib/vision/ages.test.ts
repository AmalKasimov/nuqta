import { describe, expect, it } from "vitest";
import { CameraUpload } from "@nuqta/contracts";
import { AgeBook, visible } from "./ages";
import { WINDOW_MS, parseLogs, type CamLog } from "./log";
import type { Track } from "./types";
import { closedWindows } from "./windows";

const W = 1280, H = 720;
const man = (id: number, x = 0.3, o: Partial<Track> = {}): Track => ({ id, kind: "person", conf: 0.8, x, y: 0.3, w: 0.07, h: 0.35, ...o });
const ask = (b: AgeBook, id: number, t: number, share: number[], h = 200) => {
  expect(b.next([man(id)], W, H, t)?.id).toBe(id);
  b.answer(id, share, h);
};

describe("visible", () => {
  it("takes a whole person, close enough", () => expect(visible(man(1), [man(1)], W, H)).toBe(true));
  it("skips far, cut, unsure, covered and cars", () => {
    for (const o of [{ h: 0.1, w: 0.03 }, { x: 0 }, { y: 0.65 }, { conf: 0.4 }, { kind: "car" as const }]) expect(visible(man(1, 0.3, o), [], W, H)).toBe(false);
    expect(visible(man(1), [man(1), man(2, 0.33)], W, H)).toBe(false);
  });
});

describe("AgeBook", () => {
  it("averages the whole pass and stays silent when unsure", () => {
    const b = new AgeBook();
    ask(b, 1, 0, [0, 0.9, 0.1, 0, 0], 120);
    ask(b, 1, 1, [0, 0.1, 0.9, 0, 0], 600);
    expect(b.age(1)).toBe("25-44");
    ask(b, 2, 2, [0.1, 0.3, 0.35, 0.25, 0]);
    expect(b.age(2)).toBeNull();
    ask(b, 3, 3, [0.55, 0.45, 0, 0, 0]);
    expect(b.age(3)).toBeNull(); // «ребёнок» — только когда уверена больше обычного
    ask(b, 4, 4, [0.65, 0.35, 0, 0, 0]);
    expect(b.age(4)).toBe("0-14");
  });
  it("counts only those who crossed, once, and keeps the answer after they leave", () => {
    const b = new AgeBook();
    ask(b, 1, 0, [0, 0, 0, 0, 1]);
    ask(b, 2, 1, [1, 0, 0, 0, 0]);
    b.pass(1, 0);
    b.pass(1, 5);
    b.pass(3, 0);
    b.next([], W, H, 60);
    expect(b.tally()).toEqual({ total: 2, known: [{ age: "65+", n: 1 }] });
    expect(b.windows()).toEqual({ 0: { "65+": 1, unknown: 1 } });
    b.reset();
    ask(b, 4, 61, [1, 0, 0, 0, 0]);
    b.pass(4, 0);
    expect(b.age(4)).toBe("0-14");
    expect(b.tally()).toEqual({ total: 1, known: [] }); // ребёнок в показе — среди неузнанных
  });
});

it("children go to the measurement as unknown, not as 15–24", () => {
  const T = Date.UTC(2026, 11, 23, 5, 0);
  const log: CamLog = { id: "a", m: "ms", start: T, last: T, door: false, rows: { [T]: [60, 0, 0, WINDOW_MS] }, ages: { [T]: { "0-14": 10, unknown: 5, "15-24": 45 } } };
  expect(parseLogs(JSON.stringify([log]))).toEqual([log]);
  const windows = closedWindows([log], "ms", T + WINDOW_MS, 9);
  expect(CameraUpload.safeParse({ cameraId: "web-1", demo: false, windows }).success).toBe(true);
  expect(windows[0]!.people).toEqual([{ ageBand: "unknown", gender: "unknown", count: 15 }, { ageBand: "15-24", gender: "unknown", count: 45 }]);
});
