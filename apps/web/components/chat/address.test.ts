import { describe, expect, it } from "vitest";
import { withHouse } from "./address";

describe("withHouse", () => {
  it("keeps the typed house when the suggestion is only a street (point is then not exact)", () => {
    expect(withHouse("Бунёдкор проспект", "Бунёдкор 5")).toEqual({ text: "Бунёдкор проспект, 5", exact: false });
    expect(withHouse("Qatortol koʻchasi", "катартал 38 а")).toEqual({ text: "Qatortol koʻchasi, 38а", exact: false });
  });
  it("suggestion with a house or input without one — as is", () => {
    expect(withHouse("Qatortol 2-ko'chasi, 38a", "2-я Катартал 38а")).toEqual({ text: "Qatortol 2-ko'chasi, 38a", exact: true });
    expect(withHouse("Мукими улица", "Мукими")).toEqual({ text: "Мукими улица", exact: true });
  });
});
