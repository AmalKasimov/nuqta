import { describe, expect, it } from "vitest";
import { PLACE_DICT } from "@nuqta/places";
import { bandKind } from "./band";

describe("bandKind", () => {
  it("risky verdict from the API wins over a strong score (no «Сильное место» next to «рискованно»)", () => {
    expect(bandKind(72, PLACE_DICT.ru.verdict.risky("coffee", 9))).toBe("risky");
    expect(bandKind(72, PLACE_DICT.uz.verdict.risky("coffee", 9))).toBe("risky");
  });
  it("other verdicts follow the score bands", () => {
    expect(bandKind(72, PLACE_DICT.ru.verdict.strong("coffee"))).toBe("strong");
    expect(bandKind(60)).toBe("ok");
    expect(bandKind(40, PLACE_DICT.uz.verdict.weak("coffee"))).toBe("weak");
  });
});
