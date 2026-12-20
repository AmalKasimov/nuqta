import { describe, expect, it } from "vitest";
import { depthOf, withDepth } from "./back";

describe("history depth", () => {
  it("reads depth from history.state, garbage → 0", () => {
    expect(depthOf(null)).toBe(0);
    expect(depthOf({})).toBe(0);
    expect(depthOf({ nqDepth: "2" })).toBe(0);
    expect(depthOf({ nqDepth: -1 })).toBe(0);
    expect(depthOf({ nqDepth: 3 })).toBe(3);
  });
  it("keeps Next.js router state when stamping depth", () => {
    const next = { __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: { tree: 1 } };
    expect(withDepth(next, 2)).toEqual({ ...next, nqDepth: 2 });
    expect(withDepth(null, 1)).toEqual({ nqDepth: 1 });
  });
});
