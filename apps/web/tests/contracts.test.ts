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
    PlaceDetail.parse(await ds.getPlace(EVOS_PLACE_ID, "coffee"));
    CompareResponse.parse(await ds.compare(sl.places.slice(0, 3).map((p) => p.placeId), "coffee"));
    PlacesListResponse.parse(await ds.listPlaces(sid));
  });

  it("measurements", async () => {
    MeasureOptionsResponse.parse(await ds.getMeasureOptions(EVOS_PLACE_ID));
    OrderMeasurementResponse.parse(await ds.orderMeasurement(sid, { placeId: EVOS_PLACE_ID, days: 7, startDate: "2026-12-21" }));
    MeasurementDetail.parse(await ds.getMeasurement(measurementDemoEvos.measurementId));
    MeasurementsListResponse.parse(await ds.listMeasurements(sid));
  });

  it("passports", async () => {
    StartPassportResponse.parse(await ds.startPassport(sid, { address: "Test, 1", areaM2: 30, freeFrom: "2027-01-01" }));
    PassportDetail.parse(await ds.getPassport(passportKatortol.passport.passportId));
    const pub = PublicPassport.parse(await ds.getPublicPassport(passportKatortol.shareToken));
    expect(pub).not.toHaveProperty("requests");
  });
});
