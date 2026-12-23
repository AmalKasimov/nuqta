import { describe, expect, it } from "vitest";
import { diagnose, type Diagnosis, type Outlet } from "./diagnose";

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
  it("too few people or impossible numbers give no verdict", () => {
    expect(diagnose(o(500, 19, 19), o(3000, 150, 100))).toBe("few");
    expect(diagnose(o(500, 30, 4), o(3000, 150, 100))).toBe("few");
    expect(diagnose(o(100, 120, 50), o(3000, 150, 100))).toBe("invalid");
    expect(diagnose(o(1000, 50, 60), o(3000, 150, 100))).toBe("invalid");
    expect(diagnose(o(NaN, 50, 40), o(3000, 150, 100))).toBe("invalid");
  });
});
