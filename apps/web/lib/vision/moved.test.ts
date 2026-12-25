import { describe, expect, it } from "vitest";
import { Movers } from "./moved";
import type { Track } from "./types";

const man = (id: number, x: number, y = 0.4, over: Partial<Track> = {}): Track => ({ id, kind: "person", conf: 0.6, x, y, w: 0.1, h: 0.2, ...over });

describe("Movers", () => {
  it("hides a chair whose box only trembles", () => {
    const m = new Movers();
    for (let i = 0; i < 50; i++) expect([...m.still([man(1, 0.3 + (i % 2) * 0.02)], [], i / 5)]).toEqual([1]);
  });
  it("shows a person once they walk and keeps them when they stop", () => {
    const m = new Movers();
    expect(m.still([man(1, 0.3)], [], 0).has(1)).toBe(true);
    expect(m.still([man(1, 0.4)], [], 0.5).has(1)).toBe(false);
    for (let t = 1; t < 30; t++) expect(m.still([man(1, 0.3)], [], t).has(1)).toBe(false);
  });
  it("remembers the walker through a short loss, but not forever", () => {
    const m = new Movers();
    m.still([man(1, 0.3)], [], 0);
    m.still([man(1, 0.5)], [], 1);
    m.still([], [], 3);
    expect(m.still([man(1, 0.5)], [], 4).has(1)).toBe(false);
    m.still([], [], 20);
    expect(m.still([man(1, 0.5)], [], 21).has(1)).toBe(true);
  });
  it("shows whoever crossed the line", () => {
    expect(new Movers().still([man(1, 0.3)], [1], 0).size).toBe(0);
  });
  it("leaves parked cars alone", () => {
    expect(new Movers().still([man(1, 0.3, 0.4, { kind: "car" })], [], 0).size).toBe(0);
  });
  it("takes the frame shape into account", () => {
    const wide = new Movers(), tall = new Movers();
    tall.ratio = 9 / 16;
    for (const m of [wide, tall]) m.still([man(1, 0.3)], [], 0);
    expect(wide.still([man(1, 0.36)], [], 1).has(1)).toBe(false);
    expect(tall.still([man(1, 0.36)], [], 1).has(1)).toBe(true);
  });
});
