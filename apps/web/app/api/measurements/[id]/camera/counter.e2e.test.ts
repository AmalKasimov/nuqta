// Сквозная проверка: настоящий count.py → сеть с обрывами → настоящий роут. Нужен Python ≥ 3.11:
// NUQTA_PYTHON=.venv/bin/python pnpm test counter.e2e
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MeasurementDetail, OrderMeasurementResponse } from "@nuqta/contracts";
import { EVOS_PLACE_ID } from "@nuqta/fixtures";
import { ctx, loadRoute, modes } from "../../../_lib/test-utils";

const PY = process.env.NUQTA_PYTHON;
const CV = join(process.cwd(), "services/cv");
const DAY = "2027-03-01"; // понедельник
type Row = { line_or_zone_id: string; class: string; direction: string; count: number; ts_15m: string };

describe.skipIf(!PY).each(modes)("счётчик → сайт с обрывами [%s]", (mode) => {
  let server: Server | undefined;
  const out = mkdtempSync(join(tmpdir(), "nuqta-e2e-"));
  afterEach(() => {
    vi.useRealTimers();
    server?.close();
    rmSync(out, { recursive: true, force: true });
  });

  it("сутки данных: ответ потерян, сайт лёг, связь вернулась — числа сходятся с файлом счётчика", async () => {
    const [list, one, cam, windows] = await loadRoute(mode, () => Promise.all([import("../../route"), import("../route"), import("./route"), import("./windows/route")]));
    const h = { "content-type": "application/json", "x-session-id": randomUUID(), "x-forwarded-for": randomUUID() };
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2027-02-28T20:00:00Z") });
    const { measurementId: id } = OrderMeasurementResponse.parse(await (await list.POST(new Request("http://x", { method: "POST", headers: h, body: JSON.stringify({ placeId: EVOS_PLACE_ID, days: 3, startDate: DAY }) }))).json());
    const { token } = await (await cam.POST(new Request("http://x", { method: "POST", headers: h, body: "{}" }), ctx({ id }))).json();
    vi.setSystemTime(Date.parse("2027-03-02T00:00:00Z"));

    let network: "lost_answer" | "down" | "ok" = "lost_answer", posts = 0;
    server = createServer(async (rq, rs) => {
      posts++;
      const chunks: Buffer[] = [];
      for await (const c of rq) chunks.push(c as Buffer);
      if (network === "down") return void rs.writeHead(503).end();
      const r = await windows.POST(new Request("http://x", { method: "POST", headers: rq.headers as Record<string, string>, body: Buffer.concat(chunks) }), ctx({ id }));
      if (network === "lost_answer") return void rq.socket.destroy(); // сайт записал, камера об этом не узнала
      rs.writeHead(r.status, { "content-type": "application/json" }).end(await r.text());
    });
    await new Promise<void>((ok) => server!.listen(0, "127.0.0.1", ok));
    const site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const count = async () =>
      (await promisify(execFile)(PY!, [join(CV, "count.py"), "--synthetic", "--synthetic-minutes", "1020", "--start", `${DAY}T02:00:00+00:00`, "--zones", join(CV, "lines_zones.sample.json"),
        "--measurement", id, "--out-dir", out, "--sync", site], { env: { ...process.env, NUQTA_CAMERA_TOKEN: token } })).stdout;

    expect(await count()).toMatch(/отправлено окон: 0, ждут связи: 68/);
    network = "down";
    expect(await count()).toMatch(/ждут связи: 68/);
    network = "ok";
    // Третий запуск шлёт и старую очередь, и заново посчитанные окна: отправок больше 68, а окон на сайте ровно 68.
    const last = await count();
    expect(last).toMatch(/отправлено окон: \d+/);
    expect(last).not.toMatch(/ждут связи/);
    expect(posts).toBeGreaterThanOrEqual(4);

    const rows = (JSON.parse(readFileSync(join(out, `${id}.json`), "utf8")) as { agg_15m: Row[] }).agg_15m;
    const want = Array<number>(17).fill(0);
    for (const r of rows) if (r.line_or_zone_id === "sidewalk" && r.class === "person" && r.direction !== "enter") want[new Date(Date.parse(r.ts_15m) + 5 * 3_600_000).getUTCHours() - 7]! += r.count;
    const m = MeasurementDetail.parse(await (await one.GET(new Request("http://x", { headers: h }), ctx({ id }))).json());
    expect(m.camera!.windows).toBe(68);
    expect(m.hourly.weekday).toEqual(want);
    expect(m.kpis[0]!.value).toBe(want.reduce((a, b) => a + b, 0));
    console.log(`[${mode}] счётчик ${want.reduce((a, b) => a + b, 0)} человек = сайт ${m.kpis[0]!.value}, окон ${m.camera!.windows}, запросов ${posts}`);
  }, 120_000);
});
