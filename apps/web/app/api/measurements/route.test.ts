import { beforeAll, describe, expect, it } from "vitest";
import { MeasurementsListResponse, OrderMeasurementResponse } from "@nuqta/contracts";
import { EVOS_PLACE_ID } from "@nuqta/fixtures";
import { get, loadRoute, modes, post, SESSION } from "../_lib/test-utils";

describe.each(modes)("/api/measurements [%s]", (mode) => {
  let route: typeof import("./route");
  beforeAll(async () => { route = await loadRoute(mode, () => import("./route")); });

  it("POST orders a measurement, GET lists it after the demo one", async () => {
    const res = await route.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 7, startDate: "2026-12-21" }));
    expect(res.status).toBe(200);
    const { measurementId } = OrderMeasurementResponse.parse(await res.json());
    const list = MeasurementsListResponse.parse(await (await route.GET(get(`/api/measurements?sessionId=${SESSION}`))).json());
    expect(list.items[0]!.status).toBe("done");
    expect(list.items.some((i) => i.measurementId === measurementId && i.status === "scheduled")).toBe(true);
  });

  it("400 on invalid body, 404 on unknown place", async () => {
    expect((await route.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 2, startDate: "2026-12-21" }))).status).toBe(400);
    expect((await route.POST(post("/api/measurements", { placeId: "nope", days: 3, startDate: "2026-12-21" }))).status).toBe(404);
  });
});

describe("min 3 days (аудит 20.12, п. 15: 1 день не продаём ни с флагом, ни без)", () => {
  it("400 MIN_DAYS for days < 3 with and without the flag", async () => {
    const route = await loadRoute("fixtures", () => import("./route"));
    const { vi } = await import("vitest");
    vi.stubEnv("SALES_BOT", "1");
    const res = await route.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 1, startDate: "2026-12-21" }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("MIN_DAYS");
    vi.unstubAllEnvs();
    expect((await route.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 1, startDate: "2026-12-21" }))).status).toBe(400);
    expect((await route.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 3, startDate: "2026-12-21" }))).status).toBe(200);
  });
});
