import { describe, expect, it } from "vitest";
import { emptyTally } from "./counter";
import { lineDoubt } from "./doubt";

const at = (entered: number, left: number, passed: number) => lineDoubt({ ...emptyTally(), person: { in: entered, out: left } }, passed);

describe("lineDoubt", () => {
  it("stays quiet until there is enough to judge", () => {
    expect(at(0, 0, 0)).toBeNull();
    expect(at(0, 0, 19)).toBeNull();
    expect(at(0, 4, 3)).toBeNull();
    expect(at(4, 0, 0)).toBeNull();
  });
  it("asks about the door line when passers go by and nobody crosses it", () => expect(at(0, 0, 20)).toBe("noDoor"));
  it("sees an arrow that points outside", () => {
    expect(at(0, 5, 0)).toBe("reversed");
    expect(at(0, 5, 40)).toBe("reversed");
  });
  it("asks about the second line when only the door counts", () => expect(at(3, 2, 0)).toBe("noPassers"));
  it("one entrant is enough to trust the door line", () => {
    expect(at(1, 0, 200)).toBeNull();
    expect(at(1, 9, 30)).toBeNull();
  });
});
