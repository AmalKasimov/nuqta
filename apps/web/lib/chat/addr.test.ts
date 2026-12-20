import { describe, expect, it } from "vitest";
import { addressVariants, nominatimGeocoder } from "./parse";

describe("addressVariants", () => {
  it("2-я улица и буква дома через пробел", () => {
    expect(addressVariants("2я улица Катартал 38 А")).toContain("2 Катартал 38А");
  });
  it("ул. и запятая", () => {
    expect(addressVariants("ул. Катартал, 12")).toContain("Катартал 12");
  });
  it("геокодер пробует следующий вариант, если первый пуст", async () => {
    const seen: string[] = [];
    const fetchFn = (async (url: string) => {
      const q = new URL(url).searchParams.get("q")!;
      seen.push(q);
      const rows = q === "2 Катартал 38А" ? [{ display_name: "38a, Qatortol 2-ko'chasi", lat: "41.28", lon: "69.21", address: { city_district: "Chilonzor" } }] : [];
      return new Response(JSON.stringify(rows));
    }) as unknown as typeof fetch;
    const r = await nominatimGeocoder(fetchFn)("2я улица Катартал 38 А");
    expect(r?.district).toBe("Chilonzor");
    expect(seen[0]).toBe("2я улица Катартал 38 А");
  });
});
