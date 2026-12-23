import { describe, expect, it } from "vitest";
import { where, worth } from "./worth";

it("says before a visit whether measuring can give an answer", () => {
  expect(worth(1500, 3000)).toBe("yes");
  expect(worth(1501, 3000)).toBe("maybe");
  expect(worth(1800, 3000)).toBe("maybe");
  expect(worth(2100, 3000)).toBe("no");
  expect(worth(3000, 3000)).toBe("notWeaker");
  expect(worth(0, 3000)).toBe("yes");
  expect(worth(20, 99)).toBe("few");
  expect(worth(NaN, 3000)).toBeNull();
  expect(worth(-5, 3000)).toBeNull();
});

describe("self-check with a hand count", () => {
  it("tells a quiet street from a loss inside", () => {
    expect(where([1400, 2800], [300, 600])).toBe("street");
    expect(where([1400, 2800], [600, 620])).toBe("inside");
    expect(where([500, 2800], [300, 600])).toBe("both");
  });
  it("says nothing when the count could be chance", () => {
    expect(where([1400, 2800], [420, 600])).toBe("unclear");
    expect(where([1400, 2800], [60, 600])).toBe("fewPeople");
    expect(where([1400, NaN], [300, 600])).toBeNull();
  });
});
