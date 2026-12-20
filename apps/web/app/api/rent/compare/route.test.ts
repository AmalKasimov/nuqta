import { afterEach, describe, expect, it } from "vitest";
import { RentCompareResponse } from "@nuqta/contracts";
import { get } from "../../_lib/test-utils";
import { GET } from "./route";

describe("GET /api/rent/compare", () => {
  afterEach(() => {
    delete process.env.SALES_BOT;
  });

  it("404 when SALES_BOT is off", async () => {
    expect((await GET(get("/api/rent/compare?placeId=cell-C01265"))).status).toBe(404);
  });

  it("compares near vs district and an offered price", async () => {
    process.env.SALES_BOT = "1";
    const base = RentCompareResponse.parse(await (await GET(get("/api/rent/compare?placeId=cell-C01265"))).json());
    expect(base.snapshotDate).toBe("2026-12-19");
    expect(base.nNear).toBeGreaterThanOrEqual(5);
    const offer = RentCompareResponse.parse(await (await GET(get("/api/rent/compare?placeId=cell-C01265&priceUsd=900&areaM2=60"))).json());
    expect(offer.offeredUsdM2).toBe(15);
    expect((await GET(get("/api/rent/compare?placeId=cell-C01265&priceUsd=900"))).status).toBe(400);
    expect((await GET(get("/api/rent/compare?placeId=nope"))).status).toBe(404);
  });
});
