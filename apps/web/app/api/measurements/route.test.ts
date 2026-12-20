import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { MeasurementsListResponse, OrderMeasurementResponse } from "@nuqta/contracts";
import { EVOS_PLACE_ID } from "@nuqta/fixtures";
import { WRITE_LIMITS } from "@/lib/rate-limit";
import { get, loadRoute, modes, post, SESSION, sid } from "../_lib/test-utils";

type Err = { error: { code: string; message: string } };
const errOf = async (r: Response) => ((await r.json()) as Err).error;

// «Сегодня» для проверки дат заказа — 20.12.2026 (Ташкент).
beforeAll(() => { vi.stubEnv("DEMO_NOW", "2026-12-20T08:00:00Z"); });
afterAll(() => { vi.unstubAllEnvs(); });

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

  it("today (Tashkent) is a valid start date", async () => {
    expect((await route.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 7, startDate: "2026-12-20" }))).status).toBe(200);
  });

  it("400 on invalid body with a clean message, 404 on unknown place", async () => {
    // days: 2 — целое, но не в продаже → min_days (QA минор), а не bad_request.
    const two = await errOf(await route.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 2, startDate: "2026-12-21" })));
    expect(two.code).toBe("min_days");
    const bad = await route.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: "two", startDate: "2026-12-21" }));
    expect(bad.status).toBe(400);
    const e = await errOf(bad);
    expect(e.code).toBe("bad_request");
    expect(e.message).not.toMatch(/invalid|expected|zod|\[/i);
    expect((await route.POST(post("/api/measurements", { placeId: "nope", days: 3, startDate: "2026-12-21" }))).status).toBe(404);
  });

  it("impossible, past and far-future dates → 400 bad_date (ru/uz), never 500", async () => {
    for (const startDate of ["2026-02-30", "2026-13-01", "2026-12-19", "2025-12-25", "2028-12-21"]) {
      const res = await route.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 7, startDate }));
      expect(res.status, startDate).toBe(400);
      expect((await errOf(res)).code, startDate).toBe("bad_date");
    }
    const uz = await errOf(await route.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 7, startDate: "2026-02-30", lang: "uz" })));
    expect(uz.message).toContain("sana");
  });

  it("no x-session-id → 400 bad_request", async () => {
    const res = await route.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 7, startDate: "2026-12-21" }, {}));
    expect(res.status).toBe(400);
  });

  it("orders are rate-limited per session", async () => {
    const s = sid("rl-measure-session");
    const order = () => route.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 7, startDate: "2026-12-21" }, { "x-session-id": s, "x-forwarded-for": "198.51.100.9" }));
    for (let i = 0; i < WRITE_LIMITS.measurements.session.limit; i++) expect((await order()).status).toBe(200);
    const r = await order();
    expect(r.status).toBe(429);
    expect((await errOf(r)).code).toBe("rate_limited");
  });
});

describe("min 3 days (аудит 20.12: 1 день не продаём ни с флагом, ни без)", () => {
  it("400 min_days for days < 3 with and without the flag (ru/uz text)", async () => {
    const route = await loadRoute("fixtures", () => import("./route"));
    vi.stubEnv("SALES_BOT", "1");
    const res = await route.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 1, startDate: "2026-12-21" }));
    expect(res.status).toBe(400);
    const e = await errOf(res);
    expect(e.code).toBe("min_days");
    expect(e.message).toContain("3 дня");
    const uz = await errOf(await route.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 1, startDate: "2026-12-21", lang: "uz" })));
    expect(uz.message).toContain("3 kun");
    vi.stubEnv("SALES_BOT", "");
    expect((await route.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 1, startDate: "2026-12-21" }))).status).toBe(400);
    expect((await route.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 3, startDate: "2026-12-21" }))).status).toBe(200);
  });
});
