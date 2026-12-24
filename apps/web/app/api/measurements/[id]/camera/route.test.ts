import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { CameraTokenResponse, CameraUploadResponse, MeasurementDetail, MeasurementsListResponse, OrderMeasurementResponse, type CameraWindow } from "@nuqta/contracts";
import { EVOS_PLACE_ID, measurementDemoEvos } from "@nuqta/fixtures";
import { ctx, loadRoute, modes, sid } from "../../../_lib/test-utils";

const S = randomUUID(); // своя на прогон: лимит запросов в базе общий с прошлыми прогонами
const req = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://x/api", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const own = { "x-session-id": S };

// Сегодня по Ташкенту и последнее закончившееся окно.
const today = new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);
const lastTs = new Date(Math.floor(Date.now() / 900_000) * 900_000).toISOString().replace(".000Z", "Z");
const win = (over: Partial<CameraWindow> = {}): CameraWindow => ({
  ts: lastTs, cameraOk: true, coveredPct: 100, framesPct: 100, fps: 6, people: [{ ageBand: "unknown", gender: "unknown", count: 12 }],
  cars: [{ model: "other", state: "passing", count: 8 }],
  counts: [{ id: "sidewalk", class: "person", direction: "left", count: 12, dwellP50: null, dwellP90: null }], ...over,
});

describe.each(modes)("камера → замер [%s]", (mode) => {
  let list: typeof import("../../route"), one: typeof import("../route"), sim: typeof import("../simulate/route");
  let cam: typeof import("./route"), windows: typeof import("./windows/route");
  beforeAll(async () => {
    [list, one, sim, cam, windows] = await loadRoute(mode, () => Promise.all([import("../../route"), import("../route"), import("../simulate/route"), import("./route"), import("./windows/route")]));
  });
  const order = async () => OrderMeasurementResponse.parse(await (await list.POST(req({ placeId: EVOS_PLACE_ID, days: 3, startDate: today }, own))).json()).measurementId;

  it("ключ — только хозяину заказа; демо-замер подключить нельзя", async () => {
    const id = await order();
    expect((await cam.POST(req({}, { "x-session-id": sid("camera-other") }), ctx({ id }))).status).toBe(404);
    expect((await cam.POST(req({}, own), ctx({ id: measurementDemoEvos.measurementId }))).status).toBe(404);
    expect(CameraTokenResponse.parse(await (await cam.POST(req({}, own), ctx({ id }))).json()).token.length).toBeGreaterThan(30);
  });

  it("окна принимаются по ключу, повтор не задваивает, огрызок не затирает, перемотка не портит", async () => {
    const id = await order(), id2 = await order();
    const { token } = await (await cam.POST(req({}, own), ctx({ id }))).json();
    const put = (body: unknown, t = token, to = id) => windows.POST(req(body, { authorization: `Bearer ${t}` }), ctx({ id: to }));
    const up = (w: CameraWindow[], cameraId = "cam-1") => ({ cameraId, demo: false, windows: w });

    expect((await put(up([win()]), "bad")).status).toBe(401);
    expect((await put(up([win()]), token, id2)).status).toBe(401); // ключ от другого замера
    expect((await put({ cameraId: "cam-1", demo: false, windows: [{ ts: "вчера" }] })).status).toBe(400);

    const future = new Date(Date.parse(lastTs) + 3_600_000).toISOString().replace(".000Z", "Z");
    expect(CameraUploadResponse.parse(await (await put(up([win(), win({ ts: future })]))).json())).toEqual({ accepted: 1, skipped: 1, status: "running" });
    expect((await put(up([win()]))).status).toBe(200);
    expect((await put(up([win({ coveredPct: 5, counts: [] })]))).status).toBe(200);
    expect((await put(up([win()], "cam-2"))).status).toBe(400); // одна камера на замер

    const get = async () => MeasurementDetail.parse(await (await one.GET(new Request("http://x/api", { headers: own }), ctx({ id }))).json());
    const m = await get();
    expect(m).toMatchObject({ status: "running", demo: false, camera: { windows: 1 } });
    expect(m.quality.cameraOkPct === 100 || new Date(Date.parse(lastTs) + 5 * 3_600_000).getUTCHours() < 7).toBe(true);
    expect((await sim.POST(req({}, own), ctx({ id }))).status).toBe(400);
    expect((await get()).demo).toBe(false);

    const l = MeasurementsListResponse.parse(await (await list.GET(new Request("http://x/api", { headers: own }))).json());
    expect(l.items.find((x) => x.measurementId === id)?.status).toBe("running");
  });
});
