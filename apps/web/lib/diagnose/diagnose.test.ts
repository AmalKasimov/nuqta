import { describe, expect, it } from "vitest";
import { diagnose, gap, type Diagnosis, type Outlet } from "./diagnose";

const o = (passers: number, entered: number, checks: number): Outlet => ({ passers, entered, checks });
const loss = (a: Outlet, b: Outlet) => (diagnose(a, b) as Diagnosis).loss;

describe("outlet diagnosis", () => {
  it("names the step that lags", () => {
    expect(loss(o(1000, 100, 65), o(2500, 250, 160))).toBe("passers");
    expect(loss(o(3000, 75, 50), o(3000, 150, 100))).toBe("entry");
    expect(loss(o(3000, 300, 90), o(3000, 300, 200))).toBe("purchase");
  });
  it("two lagging steps: the deeper drop wins", () => {
    expect(loss(o(1500, 45, 30), o(3000, 300, 200))).toBe("entry");
  });
  it("a small difference is not called a loss", () => {
    expect(loss(o(2700, 120, 78), o(3000, 150, 100))).toBeNull();
  });
  it("a quiet outlet still gets a verdict when the drop is deep", () => {
    expect(loss(o(1200, 25, 16), o(1200, 75, 49))).toBe("entry");
  });
  it("a better outlet has no loss", () => {
    expect(loss(o(3000, 300, 200), o(1000, 50, 32))).toBeNull();
  });
  it("interval matches a hand calculation", () => {
    const e = (diagnose(o(3000, 75, 50), o(3000, 150, 100)) as Diagnosis).steps[1]!;
    // se = √(1/75 − 1/3000 + 1/150 − 1/3000 + 0,15²) = 0,20454
    expect(e.ratio).toBeCloseTo(0.5, 10);
    expect(e.high).toBeCloseTo(0.5 * Math.exp(1.96 * 0.20454), 3);
  });
  it("a camera that misses more passers at one outlet is not a loss at the door", () => {
    // На самом деле обе точки одинаковы: 3000 прохожих, 150 вошли. У слабой камера увидела 95% прохожих, у второй 60%.
    const weak = o(2850, 150, 100), other = o(1800, 150, 100);
    expect(loss(weak, other)).toBe("entry");
    const fixed = diagnose({ ...weak, check: { camera: 285, hand: 300 } }, { ...other, check: { camera: 180, hand: 300 } }) as Diagnosis;
    expect(fixed.loss).toBeNull();
    expect(fixed.steps[0]!.weak).toBeCloseTo(3000, 6);
    expect(fixed.steps[1]!.ratio).toBeCloseTo(1, 6);
  });
  it("a real drop survives the camera check, with a wider interval", () => {
    const c = { camera: 200, hand: 300 };
    const plain = diagnose(o(3000, 75, 50), o(3000, 150, 100)) as Diagnosis;
    const fixed = diagnose({ ...o(3000, 75, 50), check: c }, { ...o(3000, 150, 100), check: c }) as Diagnosis;
    expect(fixed.loss).toBe("entry");
    expect(fixed.steps[1]!.high).toBeGreaterThan(plain.steps[1]!.high);
    expect(fixed.steps[2]).toEqual(plain.steps[2]);
  });
  it("the camera check needs both outlets and enough people", () => {
    const a = o(3000, 75, 50), b = o(3000, 150, 100);
    expect(diagnose({ ...a, check: { camera: 90, hand: 100 } }, b)).toBe("checkBoth");
    expect(diagnose({ ...a, check: { camera: 40, hand: 45 } }, { ...b, check: { camera: 90, hand: 100 } })).toBe("checkFew");
    expect(diagnose({ ...a, check: { camera: 0, hand: 100 } }, { ...b, check: { camera: 90, hand: 100 } })).toBe("checkFew");
    expect(diagnose({ ...a, check: { camera: NaN, hand: 100 } }, { ...b, check: { camera: 90, hand: 100 } })).toBe("checkBoth");
    expect(diagnose({ ...o(200, 150, 100), check: { camera: 200, hand: 100 } }, { ...b, check: { camera: 90, hand: 100 } })).toBe("invalid");
  });
  it("shows the size of the gap in receipts, and none without a loss", () => {
    const d = diagnose(o(3000, 75, 50), o(3000, 150, 100)) as Diagnosis;
    const g = gap(d, 50)!;
    expect(g.from).toBeGreaterThan(50);
    expect(g.from).toBeLessThan(100);
    expect(g.to).toBeGreaterThan(100);
    expect(gap(diagnose(o(3000, 150, 100), o(3000, 150, 100)) as Diagnosis, 100)).toBeNull();
  });
  it("too few people or impossible numbers give no verdict", () => {
    expect(diagnose(o(500, 19, 19), o(3000, 150, 100))).toBe("few");
    expect(diagnose(o(500, 30, 4), o(3000, 150, 100))).toBe("few");
    expect(diagnose(o(100, 120, 50), o(3000, 150, 100))).toBe("invalid");
    expect(diagnose(o(1000, 50, 60), o(3000, 150, 100))).toBe("invalid");
    expect(diagnose(o(NaN, 50, 40), o(3000, 150, 100))).toBe("invalid");
  });
});
