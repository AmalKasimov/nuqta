import { describe, expect, it } from "vitest";
import { LineCounter } from "./counter";
import { GroupFinder } from "./groups";
import type { Track } from "./types";

const man = (id: number, x: number, bottom = 0.6, h = 0.2): Track => ({ id, kind: "person", conf: 0.9, x: x - 0.025, y: bottom - h, w: 0.05, h });
/** 6 секунд, 10 кадров в секунду; at(t) — кто где стоит. */
function run(at: (t: number) => Track[]) {
  const g = new GroupFinder(), c = new LineCounter();
  let pairs = 0;
  for (let i = 0; i < 60; i++) {
    const t = i / 10, tr = at(t);
    pairs = Math.max(pairs, g.update(tr, c.update(tr, t), t).length);
  }
  return { pairs, ...g.passes };
}

describe("GroupFinder", () => {
  it("two adults and a child walking side by side are one group of three", () => {
    expect(run((t) => [man(1, 0.2 + t * 0.1), man(2, 0.24 + t * 0.1, 0.61), man(3, 0.28 + t * 0.1, 0.6, 0.11)])).toMatchObject({ groups: 1, people: 3 });
  });
  it("people meeting head-on are not a group", () => {
    expect(run((t) => [man(1, 0.2 + t * 0.1), man(2, 0.8 - t * 0.1)])).toEqual({ pairs: 0, groups: 0, people: 0 });
  });
  it("a faster walker overtaking another is not a group", () => {
    expect(run((t) => [man(1, 0.3 + t * 0.06), man(2, 0.1 + t * 0.14)])).toMatchObject({ groups: 0 });
  });
  it("strangers standing next to each other are not a group", () => {
    expect(run(() => [man(1, 0.4), man(2, 0.44)])).toMatchObject({ pairs: 0 });
  });
  it("two groups are counted separately", () => {
    expect(run((t) => [man(1, 0.2 + t * 0.1), man(2, 0.24 + t * 0.1), man(3, 0.8 - t * 0.1, 0.9), man(4, 0.84 - t * 0.1, 0.9)])).toMatchObject({ groups: 2, people: 4 });
  });
});
