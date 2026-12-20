import { beforeAll, describe, expect, it } from "vitest";
import { MeasureOptionsResponse } from "@nuqta/contracts";
import { EVOS_PLACE_ID } from "@nuqta/fixtures";
import { ctx, get, loadRoute, modes } from "../../../_lib/test-utils";

describe.each(modes)("GET /api/places/:id/measure-options [%s]", (mode) => {
  let route: typeof import("./route");
  beforeAll(async () => { route = await loadRoute(mode, () => import("./route")); });

  it("returns the 3 measurement options (no 1-day option)", async () => {
    const res = await route.GET(get("/x"), ctx({ id: EVOS_PLACE_ID }));
    expect(res.status).toBe(200);
    expect(MeasureOptionsResponse.parse(await res.json()).options.map((o) => o.days)).toEqual([3, 7, 30]);
  });

  it("404 for an unknown place", async () => {
    expect((await route.GET(get("/x"), ctx({ id: "nope" }))).status).toBe(404);
  });
});

describe("SALES_BOT: tariffs in sums", () => {
  it("3/7/30 days, week recommended, no 1-day option", async () => {
    const { vi } = await import("vitest");
    vi.stubEnv("SALES_BOT", "1");
    const route = await loadRoute("fixtures", () => import("./route"));
    const res = await route.GET(get("/x"), ctx({ id: EVOS_PLACE_ID }));
    const body = (await res.json()) as { options: { days: number; priceUzs?: number; recommended?: boolean }[] };
    expect(body.options.map((o) => o.days)).toEqual([3, 7, 30]);
    expect(body.options.map((o) => o.priceUzs)).toEqual([490_000, 790_000, 1_990_000]);
    expect(body.options.find((o) => o.recommended)?.days).toBe(7);
    vi.unstubAllEnvs();
  });
});
