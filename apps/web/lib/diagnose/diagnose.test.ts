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
    const door = { camera: 18, hand: 20 };
    const fixed = diagnose({ ...o(3000, 75, 50), check: c, door }, { ...o(3000, 150, 100), check: c, door }) as Diagnosis;
    expect(fixed.loss).toBe("entry");
    expect(fixed.steps[1]!.high).toBeGreaterThan(plain.steps[1]!.high);
    expect(fixed.steps[2]!.high).toBeGreaterThan(plain.steps[2]!.high);
  });
  it("a camera that misses more people at one door is not a loss", () => {
    // Обе точки одинаковы: 3000 прохожих, 300 вошли, 190 купили. У слабой камера увидела 60% вошедших, у второй 90%.
    const check = { camera: 300, hand: 300 };
    const weak = { ...o(3000, 180, 175), check }, other = { ...o(3000, 270, 175), check };
    const raw = diagnose(weak, other) as Diagnosis;
    expect([raw.loss, raw.unchecked]).toEqual([null, "entry"]);
    const few = { camera: 5, hand: 8 };
    expect((diagnose({ ...weak, door: few }, { ...other, door: few }) as Diagnosis).unchecked).toBe("entry");
    const fixed = diagnose({ ...weak, door: { camera: 18, hand: 30 } }, { ...other, door: { camera: 27, hand: 30 } }) as Diagnosis;
    expect([fixed.loss, fixed.unchecked]).toEqual([null, null]);
    expect(fixed.steps[1]!.ratio).toBeCloseTo(1, 6);
    expect(fixed.steps[2]!.ratio).toBeCloseTo(1, 6);
  });
  it("receipts per passer do not depend on the door count", () => {
    const check = { camera: 300, hand: 300 };
    const d = diagnose({ ...o(3000, 75, 50), check }, { ...o(3000, 150, 100), check }) as Diagnosis;
    expect([d.unchecked, d.buysLess]).toEqual(["entry", true]);
    expect((diagnose({ ...o(3000, 180, 175), check }, { ...o(3000, 270, 175), check }) as Diagnosis).buysLess).toBe(false);
  });
  it("few passers is a verdict even without a door check", () => {
    const check = { camera: 300, hand: 300 };
    expect(diagnose({ ...o(1000, 100, 65), check }, { ...o(2500, 250, 160), check })).toMatchObject({ loss: "passers", unchecked: null });
  });
  it("the camera check needs both outlets and enough people", () => {
    const a = o(3000, 75, 50), b = o(3000, 150, 100);
    expect(diagnose({ ...a, check: { camera: 90, hand: 100 } }, b)).toBe("checkBoth");
    expect(diagnose({ ...a, check: { camera: 40, hand: 45 } }, { ...b, check: { camera: 90, hand: 100 } })).toBe("checkFew");
    expect(diagnose({ ...a, check: { camera: 0, hand: 100 } }, { ...b, check: { camera: 90, hand: 100 } })).toBe("checkFew");
    expect(diagnose({ ...a, check: { camera: NaN, hand: 100 } }, { ...b, check: { camera: 90, hand: 100 } })).toBe("checkBoth");
    expect(diagnose({ ...o(200, 150, 100), check: { camera: 200, hand: 100 } }, { ...b, check: { camera: 90, hand: 100 } })).toBe("invalid");
  });
  it("camera numbers without a hand check give no verdict", () => {
    const cam = (x: Outlet) => ({ ...x, byCamera: true });
    // Чеков на прохожего поровну: слабая камера могла просто потерять вошедших.
    expect(diagnose(cam(o(3000, 180, 150)), cam(o(3000, 360, 150)))).toBe("needCheck");
    expect(diagnose(cam(o(1000, 100, 65)), o(2500, 250, 160))).toBe("needCheck");
    expect(diagnose({ ...o(3000, 180, 150), door: { camera: 18, hand: 30 } }, o(3000, 360, 150))).toBe("needCheck");
  });
  it("does not say enough people pass when passers lag too", () => {
    const check = { camera: 300, hand: 300 };
    const d = diagnose({ ...o(1800, 60, 40), check }, { ...o(3000, 300, 200), check }) as Diagnosis;
    expect(d.steps[0]!.behind).toBe(true);
    expect([d.unchecked, d.buysLess]).toEqual(["entry", false]);
  });
  it("more receipts than entrants is the camera's fault until the door is checked", () => {
    const check = { camera: 300, hand: 300 }, door = { camera: 20, hand: 20 };
    const weak = { ...o(3000, 50, 60), check }, other = { ...o(3000, 220, 180), check };
    expect(diagnose(weak, other)).toMatchObject({ loss: null, unchecked: "entry", buysLess: true });
    expect(diagnose({ ...weak, door }, { ...other, door })).toBe("invalid");
    expect(diagnose({ ...o(3000, 150, 160), check }, { ...o(3000, 160, 170), check })).toBe("needDoor");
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
