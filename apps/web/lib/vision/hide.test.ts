import { describe, expect, it, vi } from "vitest";
import { toHide } from "./hide";
import type { Detection } from "./types";

const box = (kind: Detection["kind"], conf: number, w: number, h: number): Detection => ({ kind, conf, x: 0, y: 0, w, h });
const front = box("truck", 0.2, 0.72, 0.94);
const person = box("person", 0.16, 0.05, 0.2);

describe("toHide", () => {
  it("a shop front taken for a truck is not hidden, people next to it are", async () => {
    expect(await toHide([front, person], async () => [])).toEqual([person]);
  });
  it("a real vehicle close up stays hidden when the second look sees it, even weakly", async () => {
    expect(await toHide([front], async () => [box("car", 0.15, 0.6, 0.7)])).toEqual([front]);
  });
  it("a small car behind the glass does not count as the big one", async () => {
    expect(await toHide([front], async () => [box("car", 0.9, 0.1, 0.1)])).toEqual([]);
  });
  it("if the second look fails, everything stays hidden", async () => {
    expect(await toHide([front], async () => { throw new Error("gpu"); })).toEqual([front]);
  });
  it("sure or small vehicles never need a second look", async () => {
    const look = vi.fn(async () => []);
    const cars = [box("truck", 0.36, 0.8, 0.9), box("car", 0.16, 0.3, 0.3)];
    expect(await toHide(cars, look)).toEqual(cars);
    expect(look).not.toHaveBeenCalled();
  });
});
