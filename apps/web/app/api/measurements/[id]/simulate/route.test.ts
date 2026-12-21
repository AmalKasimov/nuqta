import { beforeAll, describe, expect, it } from "vitest";
import { MeasurementDetail, OrderMeasurementResponse } from "@nuqta/contracts";
import { EVOS_PLACE_ID } from "@nuqta/fixtures";
import { ctx, loadRoute, modes, sid } from "../../../_lib/test-utils";

const post = (body: unknown, s = sid("sim-s")) =>
  new Request("http://x/api", { method: "POST", headers: { "content-type": "application/json", "x-session-id": s }, body: JSON.stringify(body) });

// Дата старта не может быть в прошлом: фиксированная ломала бы тест со временем.
const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

describe.each(modes)("POST /api/measurements/:id/simulate [%s]", (mode) => {
  let order: typeof import("../../route");
  let sim: typeof import("./route");
  beforeAll(async () => {
    // один граф модулей → один getData() на оба роута, как в процессе Next
    [order, sim] = await loadRoute(mode, () => Promise.all([import("../../route"), import("./route")]));
  });

  it("order → simulate → done demo measurement in uz; other session → 404; bad lang → 400", async () => {
    const o = OrderMeasurementResponse.parse(await (await order.POST(post({ placeId: EVOS_PLACE_ID, days: 3, startDate: tomorrow }))).json());
    const res = await sim.POST(post({ lang: "uz" }), ctx({ id: o.measurementId }));
    expect(res.status).toBe(200);
    const m = MeasurementDetail.parse(await res.json());
    expect(m).toMatchObject({ status: "done", demo: true, days: 3 });
    expect((await sim.POST(post({}, sid("someone-else")), ctx({ id: o.measurementId }))).status).toBe(404);
    expect((await sim.POST(post({ lang: "de" }), ctx({ id: o.measurementId }))).status).toBe(400);
  });
});
