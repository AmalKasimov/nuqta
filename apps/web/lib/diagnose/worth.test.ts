import { expect, it } from "vitest";
import { worth } from "./worth";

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
