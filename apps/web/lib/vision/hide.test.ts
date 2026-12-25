import { describe, expect, it } from "vitest";
import { hiddenArea, toHide } from "./hide";
import type { Detection } from "./types";

const box = (kind: Detection["kind"], conf: number, w: number, h: number): Detection => ({ kind, conf, x: 0, y: 0, w, h });
const front = box("truck", 0.2, 0.72, 0.94);
const person = box("person", 0.16, 0.05, 0.2);

describe("toHide", () => {
  it("a shop front taken for a truck is not hidden, people next to it are", () => {
    expect(toHide([front, person], [[], []])).toEqual([person]);
  });
  it("a doubtful vehicle close up stays hidden when the second look sees it, even weakly", () => {
    expect(toHide([front], [[box("car", 0.15, 0.6, 0.7)], []])).toContain(front);
  });
  it("a small car behind the glass does not confirm the big one", () => {
    expect(toHide([front], [[box("car", 0.9, 0.1, 0.1)], []])).toEqual([]);
  });
  it("if the extra looks failed, everything stays hidden", () => {
    expect(toHide([front, person], [null, null])).toEqual([front, person]);
  });
  it("a vehicle too close for the main look is hidden by either extra look", () => {
    const near = box("car", 0.8, 0.9, 0.9);
    expect(toHide([], [[near], []])).toEqual([near]);
    expect(toHide([], [[], [near]])).toEqual([near]);
  });
  it("a person too close for the main look is hidden by either extra look", () => {
    const near = box("person", 0.2, 0.9, 1);
    expect(toHide([], [[near], []])).toEqual([near]);
    expect(toHide([], [[], [near]])).toEqual([near]);
  });
  it("the extra looks do not add small vehicles or people", () => {
    expect(toHide([], [[box("car", 0.9, 0.2, 0.2), box("person", 0.9, 0.2, 0.9)], [box("car", 0.9, 0.3, 0.3), box("person", 0.9, 0.3, 0.9)]])).toEqual([]);
  });
});

describe("hiddenArea", () => {
  it("covers a plate anywhere from the bonnet to the bottom of the vehicle", () => {
    const a = hiddenArea({ ...box("car", 0.9, 0.4, 0.5), x: 0.1, y: 0.2 }, 4 / 3)!;
    expect(a.y).toBeLessThan(0.2 + 0.5 * 0.39);
    expect(a.y + a.h).toBeCloseTo(0.7);
    expect([a.x, a.w]).toEqual([0.1, 0.4]);
  });
  it("from above the whole person is covered, with a margin and inside the frame", () => {
    const a = hiddenArea({ ...box("person", 0.9, 0.2, 0.1), x: 0.3, y: 0.4 }, 4 / 3, true)!;
    expect(a.x).toBeLessThan(0.3);
    expect(a.y).toBeLessThan(0.4);
    expect(a.x + a.w).toBeGreaterThan(0.5);
    expect(a.y + a.h).toBeGreaterThan(0.5);
    expect(hiddenArea(box("person", 0.9, 1, 1), 4 / 3, true)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });
  it("from above vehicles are covered as usual", () => {
    const car = box("car", 0.9, 0.4, 0.5);
    expect(hiddenArea(car, 4 / 3, true)).toEqual(hiddenArea(car, 4 / 3));
  });
  it("the closer the person, the more is covered", () => {
    const share = (w: number, y: number, h: number, ratio = 4 / 3) => hiddenArea({ ...box("person", 0.9, w, h), y }, ratio)!.h / h;
    expect(share(0.2, 0.1, 0.8)).toBeCloseTo(0.24); // целиком в кадре
    expect(share(0.2, 0.2, 0.8)).toBeCloseTo(0.5); // видно по пояс
    expect(share(0.4, 0.1, 0.9)).toBeCloseTo(0.7); // по грудь
    expect(share(0.8, 0, 1)).toBeCloseTo(1); // одно лицо
    expect(share(0.7, 0, 1, 9 / 16)).toBeCloseTo(0.5); // вертикальный кадр телефона: та же доля ширины — человек дальше
  });
});
