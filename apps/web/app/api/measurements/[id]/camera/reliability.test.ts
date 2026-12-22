// Обрыв связи, повтор, чужая камера, неполный день: через настоящие роуты, в памяти и (если поднята локальная база) в Postgres.
import { randomUUID } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { MeasurementDetail, OrderMeasurementResponse, type CameraWindow } from "@nuqta/contracts";
import { EVOS_PLACE_ID } from "@nuqta/fixtures";
import { ctx, loadRoute, modes, sid } from "../../../_lib/test-utils";

const OTHER = sid("camera-stranger");
/** Свой адрес на прогон и своя сессия на замер: лимиты запросов в базе общие с прошлыми прогонами. */
const IP = randomUUID();
const req = (body: unknown, headers: Record<string, string>) =>
  new Request("http://x/api", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": IP, ...headers }, body: JSON.stringify(body) });

// Понедельник; часы теста стоят на вечере среды, поэтому прошлые дни замера уже «были».
const DAY = "2027-03-01";
const win = (hour: number, q: number, people: number, over: Partial<CameraWindow> = {}): CameraWindow => ({
  ts: new Date(Date.parse(`${DAY}T00:00:00Z`) + (hour - 5) * 3_600_000 + q * 900_000).toISOString().replace(".000Z", "Z"),
  cameraOk: true, coveredPct: 100, framesPct: 100, fps: 6, people: [{ ageBand: "unknown", gender: "unknown", count: people }],
  cars: [{ model: "other", state: "passing", count: 3 }],
  counts: [{ id: "sidewalk", class: "person", direction: "left", count: people, dwellP50: null, dwellP90: null }], ...over,
});
/** Часы 7…7+n−1 целиком, в каждом окне 10 человек. */
const hours = (n: number, people = 10) => Array.from({ length: n * 4 }, (_, i) => win(7 + Math.floor(i / 4), i % 4, people));

describe.each(modes)("надёжность приёма с камеры [%s]", (mode) => {
  let list: typeof import("../../route"), one: typeof import("../route"), cam: typeof import("./route"), windows: typeof import("./windows/route");
  beforeAll(async () => {
    [list, one, cam, windows] = await loadRoute(mode, () => Promise.all([import("../../route"), import("../route"), import("./route"), import("./windows/route")]));
  });
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(`${DAY}T03:00:00Z`) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function setup() {
    const S = randomUUID();
    vi.setSystemTime(Date.parse(`${DAY}T01:00:00Z`));
    const r = await list.POST(req({ placeId: EVOS_PLACE_ID, days: 3, startDate: DAY }, { "x-session-id": S }));
    const id = OrderMeasurementResponse.parse(await r.json()).measurementId;
    const { token } = await (await cam.POST(req({}, { "x-session-id": S }), ctx({ id }))).json();
    vi.setSystemTime(Date.parse("2027-03-03T13:00:00Z"));
    const put = (w: CameraWindow[], cameraId = "cam-1", key = token) =>
      windows.POST(req({ cameraId, demo: false, windows: w }, { authorization: `Bearer ${key}` }), ctx({ id }));
    const get = async () => MeasurementDetail.parse(await (await one.GET(new Request("http://x/api", { headers: { "x-session-id": S } }), ctx({ id }))).json());
    return { id, token, put, get };
  }
  const numbers = (m: MeasurementDetail) => ({ hourly: m.hourly, kpis: m.kpis.map((k) => k.value), quality: m.quality, camera: m.camera });

  it("обрывы, повторы и чужой порядок дают тот же замер, что ровная отправка", async () => {
    const all = hours(17);
    const smooth = await setup();
    expect((await smooth.put(all)).status).toBe(200);
    const want = numbers(await smooth.get());
    expect(want.hourly.weekday).toEqual(Array(17).fill(40));
    expect(want.kpis[0]).toBe(680);
    expect(want.camera!.windows).toBe(68);

    const rough = await setup();
    const parts = [all.slice(40), all.slice(0, 12), all.slice(8, 30), all.slice(0, 12), all.slice(25, 45), [all[0]!, all[0]!, all[67]!]];
    for (const p of parts) expect((await rough.put(p)).status).toBe(200);
    expect(numbers(await rough.get())).toEqual(want);
  });

  it("одно окно пять раз, в том числе одновременно, считается один раз", async () => {
    const { put, get } = await setup();
    const hour = hours(1);
    await put(hour);
    for (const r of await Promise.all([put(hour), put(hour), put(hour), put(hour)])) expect(r.status).toBe(200);
    const m = await get();
    expect(m.hourly.weekday[0]).toBe(40);
    expect(m.camera!.windows).toBe(4);
  });

  it("чужая камера и чужой ключ ничего не меняют", async () => {
    const mine = await setup(), foreign = await setup();
    await mine.put(hours(2));
    const before = numbers(await mine.get());
    expect((await mine.put(hours(3, 500), "cam-2")).status).toBe(400);
    expect((await mine.put(hours(3, 500), "cam-1", foreign.token)).status).toBe(401);
    expect((await cam.POST(req({}, { "x-session-id": OTHER }), ctx({ id: mine.id }))).status).toBe(404);
    expect(numbers(await mine.get())).toEqual(before);
    expect((await foreign.get()).camera).toBeUndefined();
    expect((await mine.put(hours(3))).status).toBe(200); // своя камера после этого работает
  });

  it("две камеры начали одновременно: принята одна, числа не складываются, она же продолжает", async () => {
    for (let round = 0; round < 5; round++) {
      const { put, get } = await setup();
      const [a, b] = await Promise.all([put(hours(1, 10), "cam-1"), put(hours(1, 100), "cam-2")]);
      expect([a.status, b.status].sort()).toEqual([200, 400]);
      const [winner, people] = a.status === 200 ? (["cam-1", 10] as const) : (["cam-2", 100] as const);
      expect((await get()).hourly.weekday[0]).toBe(people * 4);
      expect((await put(hours(2, people), winner)).status).toBe(200);
      expect((await get()).hourly.weekday.slice(0, 3)).toEqual([people * 4, people * 4, null]);
    }
  });

  it("неполный день: 13 часов — прочерк, 14 — сумма только измеренных часов", async () => {
    const { put, get } = await setup();
    await put(hours(13));
    let m = await get();
    expect(m.kpis[0]!.value).toBe("—");
    expect(m.kpis[2]!.value).toBe("—");
    expect(m.verdict).toBeUndefined();
    expect(m.hourly.weekday.slice(12, 15)).toEqual([40, null, null]);
    await put(hours(14).slice(52));
    m = await get();
    expect(m.kpis[0]!.value).toBe(14 * 40);
    expect(m.hourly.weekday.slice(14)).toEqual([null, null, null]);
  });

  it("камера включилась посреди окна или часа: час без трёх годных окон пуст, а не занижен", async () => {
    const { put, get } = await setup();
    await put([win(9, 1, 4, { coveredPct: 30 }), win(9, 2, 10), win(9, 3, 10), ...[0, 1, 2, 3].map((q) => win(10, q, 10))]);
    const m = await get();
    expect(m.hourly.weekday[2]).toBeNull();
    expect(m.hourly.weekday[3]).toBe(40);
    await put([win(9, 1, 10)]); // полное окно пришло позже и заменило огрызок
    expect((await get()).hourly.weekday[2]).toBe(40);
    await put([win(9, 1, 1, { coveredPct: 5 })]); // а огрызок полное не затирает
    expect((await get()).hourly.weekday[2]).toBe(40);
  });

  it("окна, пролежавшие в очереди до конца замера, всё равно принимаются", async () => {
    const { put, get } = await setup();
    await put(hours(2));
    vi.setSystemTime(Date.parse("2027-03-10T00:00:00Z"));
    expect((await get()).status).toBe("done");
    expect(await (await put(hours(17))).json()).toMatchObject({ accepted: 68, skipped: 0, status: "done" });
    expect((await get()).kpis[0]!.value).toBe(680);
  });
});
