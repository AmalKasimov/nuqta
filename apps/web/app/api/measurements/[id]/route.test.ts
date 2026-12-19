import { beforeAll, describe, expect, it } from "vitest";
import { MeasurementDetail } from "@nuqta/contracts";
import { measurementDemoEvos } from "@nuqta/fixtures";
import { ctx, get, loadRoute, modes } from "../../_lib/test-utils";

describe.each(modes)("GET /api/measurements/:id [%s]", (mode) => {
  let route: typeof import("./route");
  beforeAll(async () => { route = await loadRoute(mode, () => import("./route")); });

  it("demo measurement: demo flag and weekday sum near 9 840", async () => {
    const res = await route.GET(get("/x"), ctx({ id: measurementDemoEvos.measurementId }));
    expect(res.status).toBe(200);
    const m = MeasurementDetail.parse(await res.json());
    expect(m.demo).toBe(true);
    const sum = m.hourly.weekday.reduce<number>((a, v) => a + (v ?? 0), 0);
    expect(Math.abs(sum - 9840)).toBeLessThan(100);
  });

  it("404 for unknown id", async () => {
    expect((await route.GET(get("/x"), ctx({ id: "nope" }))).status).toBe(404);
  });
});
