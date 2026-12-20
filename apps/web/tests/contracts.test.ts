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
    expect(cells).toEqual([["C01400", 76], ["C01465", 76], ["C01401", 75], ["C01265", 74]]);
    // Демо-запрос с арендой ≤ $700 (изменено 20.12, аудит): у этих ячеек нет ≥ 5 объявлений со своими координатами в 1 км —
    // они остаются с подписью «Нет данных об аренде».
    const demo = ShortlistResponse.parse(await ds.findShortlist(sid, { format: "coffee", districts: ["Chilonzor"], rentMaxUsd: 700 }));
    expect(demo.places.map((p) => p.score)).toEqual([76, 76, 75, 74]);
    expect(demo.places.every((p) => !/C\d{5}/.test(p.title))).toBe(true);
    // любой формат и район, uz
    for (const format of ["lavash", "pharmacy", "minimarket"] as const) {
      ShortlistResponse.parse(await ds.findShortlist(sid, { format, districts: ["Yunusobod"] }, "uz"));
    }
    const evos = PlaceDetail.parse(await ds.getPlace(EVOS_PLACE_ID, "coffee"));
    const facts = evos.sections.flatMap((s) => s.facts);
    const residents = facts.find((f) => f.label.startsWith("Жители в 500"));
    expect(residents?.approx).toBe(true);
    expect(Number(residents?.value)).toBeGreaterThanOrEqual(1000);
    expect(facts.map((f) => [f.label, f.value])).toEqual(expect.arrayContaining([
      ["Общепит в 500 м", 12], ["Банкоматы в 500 м", 32], ["Камеры МВД в 500 м", 8],
    ]));
    CompareResponse.parse(await ds.compare(sl.places.slice(0, 3).map((p) => p.placeId), "coffee"));
    PlacesListResponse.parse(await ds.listPlaces(sid));
    // сохранённые места — свежая оценка текущего построителя под формат запроса и заголовок на языке запроса
    const saved = await ds.listPlaces(sid, "uz");
    const first = saved.find((p) => p.placeId === sl.places[0]!.placeId)!;
    const fresh = await ds.getPlace(first.placeId, "coffee", "uz");
    expect([first.score, first.title, first.areaLine]).toEqual([fresh.score, fresh.title, fresh.areaLine]);
  });

  it("measurements", async () => {
    MeasureOptionsResponse.parse(await ds.getMeasureOptions(EVOS_PLACE_ID));
    const ordered = OrderMeasurementResponse.parse(await ds.orderMeasurement(sid, { placeId: EVOS_PLACE_ID, days: 7, startDate: "2026-12-21" }));
    const pending = MeasurementDetail.parse(await ds.getMeasurement(ordered.measurementId));
    expect(pending.status).toBe("scheduled");
    expect(pending.kpis.every((k) => k.value === "—")).toBe(true);
    const sim = MeasurementDetail.parse(await ds.simulateMeasurement(sid, ordered.measurementId, "uz"));
    expect(sim).toMatchObject({ status: "done", demo: true });
    await expect(ds.simulateMeasurement("other-session", ordered.measurementId)).rejects.toThrow();
    expect(MeasureOptionsResponse.parse(await ds.getMeasureOptions(EVOS_PLACE_ID)).options.map((o) => o.price.value)).toEqual([40, 65, 164]);
    const demo = MeasurementDetail.parse(await ds.getMeasurement(measurementDemoEvos.measurementId));
    expect(demo.demo).toBe(true);
    expect(demo.hourly.weekday.reduce<number>((a, b) => a + (b ?? 0), 0)).toBe(9840);
    MeasurementsListResponse.parse(await ds.listMeasurements(sid));
  });

  it("passports", async () => {
    StartPassportResponse.parse(await ds.startPassport(sid, { address: "Test, 1", areaM2: 30, freeFrom: "2027-01-01" }));
    const kt = PassportDetail.parse(await ds.getPassport(passportKatortol.passport.passportId));
    expect(kt.formats).toHaveLength(4);
    expect(kt.measurement?.demo).toBe(true);
    const withPoint = StartPassportResponse.parse(await ds.startPassport(sid, { address: "Test, 2", areaM2: 40, freeFrom: "2027-02-01", lat: 41.31, lon: 69.28 }));
    expect(PassportDetail.parse(await ds.getPassport(withPoint.passportId, "uz")).facts.length).toBeGreaterThan(1);
    const pub = PublicPassport.parse(await ds.getPublicPassport(passportKatortol.shareToken));
    expect(pub).not.toHaveProperty("requests");
  });
});
