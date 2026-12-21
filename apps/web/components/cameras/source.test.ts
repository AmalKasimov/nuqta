import { describe, expect, it } from "vitest";
import { cameraError, clock, flow, linkError } from "./source";

describe("камеры: вспомогательное", () => {
  it("поток: шаг растёт с длиной записи, сумма точек равна числу проходов", () => {
    const ev = [0, 4, 9, 61, 119.9, 120].map((t) => ({ t, group: "person" as const }));
    const short = flow(ev, 0, 120);
    expect(short.step).toBe(10);
    expect(short.person.reduce((a, b) => a + b)).toBe(6);
    expect(short.person[0]).toBe(3);
    expect(flow([], 0, 3000).step).toBe(300);
    expect(flow([], 5, 5).person).toEqual([0, 0]);
  });
  it("ошибки приводятся к известным кодам", () => {
    expect(cameraError(new DOMException("x", "NotAllowedError"))).toBe("denied");
    expect(cameraError("?")).toBe("other");
    expect(linkError("busy")).toBe("busy");
    expect(linkError("<html>")).toBe("other");
  });
  it("время", () => expect(clock(125.7)).toBe("2:05"));
});
