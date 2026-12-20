import { beforeAll, describe, expect, it } from "vitest";
import { MeasurementDetail, OrderMeasurementResponse } from "@nuqta/contracts";
import { EVOS_PLACE_ID, measurementDemoEvos } from "@nuqta/fixtures";
import { ctx, get, loadRoute, modes, post, sid } from "../../_lib/test-utils";

describe.each(modes)("GET /api/measurements/:id [%s]", (mode) => {
  let r: { byId: typeof import("./route"); list: typeof import("../route") };
  beforeAll(async () => { r = await loadRoute(mode, async () => ({ byId: await import("./route"), list: await import("../route") })); });

  it("demo measurement (visible to any session): demo flag and weekday sum near 9 840", async () => {
    const res = await r.byId.GET(get("/x"), ctx({ id: measurementDemoEvos.measurementId }));
    expect(res.status).toBe(200);
    const m = MeasurementDetail.parse(await res.json());
    expect(m.demo).toBe(true);
    const sum = m.hourly.weekday.reduce<number>((a, v) => a + (v ?? 0), 0);
    expect(Math.abs(sum - 9840)).toBeLessThan(100);
  });

  it("own order is visible, another session's order → 404", async () => {
    const { vi } = await import("vitest");
    vi.stubEnv("DEMO_NOW", "2026-12-20T08:00:00Z");
    const owner = sid("measure-owner-1");
    const res = await r.list.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 7, startDate: "2026-12-21" }, { "x-session-id": owner }));
    vi.unstubAllEnvs();
    const { measurementId } = OrderMeasurementResponse.parse(await res.json());
    expect((await r.byId.GET(get("/x", { "x-session-id": owner }), ctx({ id: measurementId }))).status).toBe(200);
    expect((await r.byId.GET(get("/x", { "x-session-id": sid("other") }), ctx({ id: measurementId }))).status).toBe(404);
    expect((await r.byId.GET(get("/x"), ctx({ id: measurementId }))).status).toBe(404);
  });

  it("404 for unknown id", async () => {
    expect((await r.byId.GET(get("/x"), ctx({ id: "nope" }))).status).toBe(404);
  });
});
