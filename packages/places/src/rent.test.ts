import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PlaceDetail, RentCompareResponse } from "@nuqta/contracts";
import { buildPlace, rentComparisonFor } from "./build";
import { findDataDir, loadWorld } from "./node";
import {
  RENT_SNAPSHOT_FILE, buildRentSnapshot, compareRent, deltaPct, percentileLinear, percentileRank, rentCompareResponse, rentStats, rentTone, trimPercentiles,
  type RentMarket, type RentSnapshot, type RentSnapshotListing,
} from "./rent";
import { PointIndex, type DerivedPoints } from "./world";

const w = loadWorld();

describe("rent compare math", () => {
  it("percentiles: nearest rank and linear", () => {
    const s = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(percentileRank(s, 1)).toBe(1);
    expect(percentileRank(s, 99)).toBe(10);
    expect(percentileRank(s, 50)).toBe(5);
    expect(percentileLinear(s, 25)).toBeCloseTo(3.25);
    expect(percentileLinear([7], 75)).toBe(7);
  });

  it("stats: median of even and odd samples, p25/p75", () => {
    expect(rentStats([10, 20, 30])).toEqual({ medianUsdM2: 20, n: 3, p25: 15, p75: 25 });
    expect(rentStats([4, 1, 3, 2]).medianUsdM2).toBe(2.5);
  });

  it("trims outside p1–p99 only with enough rows", () => {
    const xs = Array.from({ length: 200 }, (_, i) => ({ usdM2: i + 1 }));
    const kept = trimPercentiles(xs);
    expect(kept[0]!.usdM2).toBe(2);
    expect(kept.at(-1)!.usdM2).toBe(198);
    expect(trimPercentiles([{ usdM2: 1 }, { usdM2: 50 }])).toHaveLength(2);
  });

  it("tone thresholds at ±5 % on the rounded delta", () => {
    expect(deltaPct(9.5, 10)).toBe(-5);
    expect(rentTone(-5)).toBe("good");
    expect(rentTone(-4)).toBe("neutral");
    expect(rentTone(0)).toBe("neutral");
    expect(rentTone(4)).toBe("neutral");
    expect(rentTone(5)).toBe("bad");
    expect(deltaPct(10.44, 10)).toBe(4);
    expect(rentTone(deltaPct(10.44, 10))).toBe("neutral");
  });
});

const L = (lat: number, usdM2: number, district = "A"): RentSnapshotListing => ({ id: `${lat}`, lat, lon: 69.2, areaM2: 50, priceUsd: usdM2 * 50, usdM2, district, url: "" });
function market(near: number[], district: { n: number; median: number }, city = { n: 500, median: 20 }): RentMarket {
  const listings = near.map((x, i) => L(41.3 + i * 1e-4, x));
  const snapshot: RentSnapshot = {
    fetchedAt: "", usdRate: null, source: "", snapshotDate: "2026-12-19", filters: "",
    city: { medianUsdM2: city.median, n: city.n, p25: 0, p75: 0 },
    districts: { A: { medianUsdM2: district.median, n: district.n, p25: 0, p75: 0 } },
    listings,
  };
  return { snapshot, index: new PointIndex(listings) };
}

describe("compareRent", () => {
  it("near median vs district median, good when ≥5 % cheaper", () => {
    const c = compareRent(market([8, 9, 9, 10, 12], { n: 40, median: 10 }), "A", 41.3, 69.2);
    expect(c.base).toBe("district");
    expect(c.near).toEqual({ medianUsdM2: 9, n: 5, deltaPct: -10, tone: "good" });
  });

  it("district with n < 15 falls back to the city median", () => {
    const c = compareRent(market([25, 25, 25, 25, 25], { n: 14, median: 10 }), "A", 41.3, 69.2);
    expect(c.base).toBe("city");
    expect(c.districtMedianUsdM2).toBe(20);
    expect(c.near?.tone).toBe("bad");
    expect(c.near?.deltaPct).toBe(25);
  });

  it("fewer than 5 listings within 1 km → no near, no badge", () => {
    const c = compareRent(market([10, 10, 10, 10], { n: 40, median: 10 }), "A", 41.3, 69.2);
    expect(c.near).toBeNull();
    expect(rentCompareResponse(c)).toMatchObject({ nearMedianUsdM2: null, nNear: 0, deltaPct: null, tone: null });
  });

  it("offer price is compared with the near median (else district)", () => {
    const c = compareRent(market([10, 10, 10, 10, 10], { n: 40, median: 12 }), "A", 41.3, 69.2);
    const r = RentCompareResponse.parse(rentCompareResponse(c, { priceUsd: 900, areaM2: 60 }));
    expect(r).toMatchObject({ offeredUsdM2: 15, deltaPct: 50, tone: "bad", nearMedianUsdM2: 10, districtMedianUsdM2: 12 });
    const noNear = compareRent(market([10], { n: 40, median: 12 }), "A", 41.3, 69.2);
    expect(rentCompareResponse(noNear, { priceUsd: 600, areaM2: 60 })).toMatchObject({ deltaPct: -17, tone: "good" });
  });
});

describe("rent snapshot and badge in PlaceDetail", () => {
  it("committed snapshot equals derivation from points.json", () => {
    const dir = findDataDir();
    const committed = JSON.parse(readFileSync(resolve(dir, RENT_SNAPSHOT_FILE), "utf8")) as RentSnapshot;
    const points = JSON.parse(readFileSync(resolve(dir, "raw/derived/points.json"), "utf8")) as DerivedPoints;
    const fresh = buildRentSnapshot(w, points.rent, { fetchedAt: committed.fetchedAt, usdRate: committed.usdRate, snapshotDate: points.asOf.rent });
    expect(fresh).toEqual(committed);
    for (const l of committed.listings) {
      expect(l.areaM2).toBeGreaterThanOrEqual(10);
      expect(l.areaM2).toBeLessThanOrEqual(1000);
    }
  });

  it("flag off: PlaceDetail is byte-identical to the build without options", () => {
    for (const id of ["evos-chilanzar", "cell-C01265", "cell-C01400"]) {
      expect(JSON.stringify(buildPlace(w, id, "coffee", "ru", { rentBadge: false }))).toBe(JSON.stringify(buildPlace(w, id, "coffee", "ru")));
      expect(JSON.stringify(buildPlace(w, id, "coffee", "ru"))).not.toContain("olx-rent-snapshot");
    }
  });

  it("flag on: district median + near fact with badge, ru and uz", () => {
    const c = rentComparisonFor(w, "cell-C01265")!;
    expect(c.near).not.toBeNull();
    for (const lang of ["ru", "uz"] as const) {
      const p = PlaceDetail.parse(buildPlace(w, "cell-C01265", "coffee", lang, { rentBadge: true }));
      const facts = p.sections.find((s) => s.key === "rent")!.facts.filter((f) => f.source.id === "olx-rent-snapshot");
      expect(facts).toHaveLength(2);
      expect(facts[0]!.value).toBe(c.districtMedianUsdM2);
      expect(facts[1]!.value).toBe(c.near!.medianUsdM2);
      expect(facts[1]!.tag!.tone).toBe(c.near!.tone);
      expect(facts[1]!.tag!.text).toContain(String(Math.abs(c.near!.deltaPct)));
      expect(facts[1]!.source.asOf).toBe("2026-12-19");
    }
  });

  it("flag on, fewer than 5 near: only the district fact, no badge", () => {
    expect(rentComparisonFor(w, "cell-C01400")!.near).toBeNull();
    const facts = buildPlace(w, "cell-C01400", "coffee", "ru", { rentBadge: true })!.sections.find((s) => s.key === "rent")!.facts.filter((f) => f.source.id === "olx-rent-snapshot");
    expect(facts).toHaveLength(1);
    expect(facts[0]!.tag).toBeUndefined();
  });
});
