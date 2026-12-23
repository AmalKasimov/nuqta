import { describe, expect, it } from "vitest";
import { activeKey, showTabs } from "./nav";

describe("platform nav", () => {
  it("nested screens light up their section", () => {
    expect(activeKey("/")).toBe("home");
    expect(activeKey("/places/cell-C01400")).toBe("find");
    expect(activeKey("/calc")).toBe("find");
    expect(activeKey("/count")).toBe("find");
    expect(activeKey("/diagnose")).toBe("find");
    expect(activeKey("/map")).toBe("map");
    expect(activeKey("/measurements/m1/analytics")).toBe("my");
    expect(activeKey("/passports/new")).toBe("landlord");
    expect(activeKey("/profile")).toBeNull();
  });
  it("tabs hide where the bottom of the screen is taken (composer, sheet, sticky button)", () => {
    expect(["/", "/find", "/map", "/cameras", "/my", "/profile", "/places/cell-1", "/measurements/m1"].every(showTabs)).toBe(true);
    expect(["/chat", "/t/abc", "/places", "/order/x", "/passports/new"].some(showTabs)).toBe(false);
  });
});
