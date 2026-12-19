// `pnpm test contracts`: каждый метод DataSource отдаёт формы @nuqta/contracts в обоих режимах.
// Роуты добавляют свои проверки сюда же (be-db, be-cv-ai).
import { describe, expect, it } from "vitest";
import {
  CompareResponse, MeasureOptionsResponse, MeasurementDetail, MeasurementsListResponse, OrderMeasurementResponse,
  PassportDetail, PlaceDetail, PlacesListResponse, PublicPassport, ShortlistResponse, StartPassportResponse,
} from "@nuqta/contracts";
import { EVOS_PLACE_ID, measurementDemoEvos, passportKatortol } from "@nuqta/fixtures";
import { createDataSource, type DataSourceKind } from "@/lib/data";

const modes: DataSourceKind[] = process.env.NEXT_PUBLIC_SUPABASE_URL ? ["fixtures", "supabase"] : ["fixtures"];

describe.each(modes)("contracts: DATA_SOURCE=%s", (kind) => {
  const ds = createDataSource(kind);
  const sid = "contract-test-session";

  it("shortlist / place / compare", async () => {
    const sl = ShortlistResponse.parse(await ds.findShortlist(sid, { format: "coffee", districts: ["Chilonzor"] }));
    // docs/08 §3: 4 лучших и их скоры
    const cells = await Promise.all(sl.places.map(async (p) => [(await ds.getPlace(p.placeId)).cellId, p.score]));
    expect(cells).toEqual([["C01395", 72], ["C01331", 72], ["C01330", 71], ["C01529", 71]]);
    const evos = PlaceDetail.parse(await ds.getPlace(EVOS_PLACE_ID, "coffee"));
    const facts = evos.sections.flatMap((s) => s.facts);
    const residents = facts.find((f) => f.label.startsWith("Жители в 500"));
    expect(residents?.approx).toBe(true);
    expect(Number(residents?.value)).toBeGreaterThanOrEqual(1000);
    expect(facts.map((f) => [f.label, f.value])).toEqual(expect.arrayContaining([
      ["Общепит в 500 м", 11], ["Банкоматы в 500 м", 32], ["Камеры МВД в 500 м", 8],
    ]));
    CompareResponse.parse(await ds.compare(sl.places.slice(0, 3).map((p) => p.placeId), "coffee"));
    PlacesListResponse.parse(await ds.listPlaces(sid));
  });

  it("measurements", async () => {
    MeasureOptionsResponse.parse(await ds.getMeasureOptions(EVOS_PLACE_ID));
    OrderMeasurementResponse.parse(await ds.orderMeasurement(sid, { placeId: EVOS_PLACE_ID, days: 7, startDate: "2026-12-21" }));
    const demo = MeasurementDetail.parse(await ds.getMeasurement(measurementDemoEvos.measurementId));
    expect(demo.demo).toBe(true);
    expect(demo.hourly.weekday.reduce<number>((a, b) => a + (b ?? 0), 0)).toBe(9840);
    MeasurementsListResponse.parse(await ds.listMeasurements(sid));
  });

  it("passports", async () => {
    StartPassportResponse.parse(await ds.startPassport(sid, { address: "Test, 1", areaM2: 30, freeFrom: "2027-01-01" }));
    PassportDetail.parse(await ds.getPassport(passportKatortol.passport.passportId));
    const pub = PublicPassport.parse(await ds.getPublicPassport(passportKatortol.shareToken));
    expect(pub).not.toHaveProperty("requests");
  });
});
