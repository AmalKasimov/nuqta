import { describe, expect, it } from "vitest";
import { formatInt, NNBSP } from "./format";
import { translate } from "./translate";

describe("formatInt", () => {
  it("groups thousands with a narrow no-break space", () => {
    expect(formatInt(9840)).toBe(`9${NNBSP}840`);
    expect(formatInt(1234567)).toBe(`1${NNBSP}234${NNBSP}567`);
    expect(formatInt(-1060)).toBe(`−1${NNBSP}060`);
  });
});

describe("translate", () => {
  const m = { a: { b: "{n} из 100" } };
  it("resolves nested keys and params, falls back to the key", () => {
    expect(translate(m, "a.b", { n: 76 })).toBe("76 из 100");
    expect(translate(m, "a.x")).toBe("a.x");
  });
});
