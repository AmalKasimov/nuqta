// QA 20.12 (M2–M6 и миноры): охрана роутов — сессии, тип и размер тела, лимиты, границы чисел, кэш, JSON 404.
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CompareResponse, MeasurementDetail, OrderMeasurementResponse, RentCompareResponse, StartPassportRequest } from "@nuqta/contracts";
import { DEMO_SESSION_ID } from "@nuqta/db";
import { EVOS_PLACE_ID, measurementDemoEvos } from "@nuqta/fixtures";
import { SESSION_COOKIE, signedSid } from "@/lib/rate-limit";
import { ctx, get, loadRoute, post, sid } from "./test-utils";

const errOf = async (r: Response) => ((await r.json()) as { error: { code: string; message: string } }).error;
const raw = (path: string, body: string, headers: Record<string, string>) => new Request(`http://localhost${path}`, { method: "POST", headers, body });

type Routes = {
  chat: typeof import("../chat/route"); parse: typeof import("../requests/parse/route");
  history: typeof import("../chat/history/route"); threads: typeof import("../chat/threads/route");
  compare: typeof import("../compare/route"); rent: typeof import("../rent/compare/route");
  passports: typeof import("../passports/route"); places: typeof import("../places/route");
  measurements: typeof import("../measurements/route"); measurement: typeof import("../measurements/[id]/route");
  simulate: typeof import("../measurements/[id]/simulate/route"); rest: typeof import("../[...rest]/route");
};

describe("route guards (QA 20.12)", () => {
  let r: Routes;
  beforeAll(async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    r = await loadRoute("fixtures", async () => ({
      chat: await import("../chat/route"), parse: await import("../requests/parse/route"),
      history: await import("../chat/history/route"), threads: await import("../chat/threads/route"),
      compare: await import("../compare/route"), rent: await import("../rent/compare/route"),
      passports: await import("../passports/route"), places: await import("../places/route"),
      measurements: await import("../measurements/route"), measurement: await import("../measurements/[id]/route"),
      simulate: await import("../measurements/[id]/simulate/route"), rest: await import("../[...rest]/route"),
    }));
  });
  afterEach(() => { delete process.env.SALES_BOT; });

  describe("M2: reserved demo session and guessable ids", () => {
    it("x-session-id demo → 400 everywhere; demo measurement stays readable to a normal session", async () => {
      const demo = { "x-session-id": DEMO_SESSION_ID };
      expect((await r.places.GET(get("/api/places", demo))).status).toBe(400);
      expect((await r.measurements.GET(get(`/api/measurements?sessionId=${DEMO_SESSION_ID}`))).status).toBe(400);
      expect((await r.measurement.GET(get("/x", demo), ctx({ id: measurementDemoEvos.measurementId }))).status).toBe(400);
      expect((await r.simulate.POST(post("/x", {}, demo), ctx({ id: measurementDemoEvos.measurementId }))).status).toBe(400);
      const read = await r.measurement.GET(get("/x", { "x-session-id": sid("reader") }), ctx({ id: measurementDemoEvos.measurementId }));
      expect(read.status).toBe(200);
      expect(MeasurementDetail.parse(await read.json()).demo).toBe(true);
    });

    it("simulate refuses the shared demo measurement for any session (read-only)", async () => {
      const res = await r.simulate.POST(post("/x", {}, { "x-session-id": sid("sim-demo") }), ctx({ id: measurementDemoEvos.measurementId }));
      expect(res.status).toBe(404);
      // Свой заказ по-прежнему перематывается.
      vi.stubEnv("DEMO_NOW", "2026-12-20T08:00:00Z");
      const own = OrderMeasurementResponse.parse(await (await r.measurements.POST(post("/api/measurements", { placeId: EVOS_PLACE_ID, days: 7, startDate: "2026-12-21" }, { "x-session-id": sid("sim-own") }))).json());
      expect((await r.simulate.POST(post("/x", {}, { "x-session-id": sid("sim-own") }), ctx({ id: own.measurementId }))).status).toBe(200);
      vi.unstubAllEnvs();
      vi.stubEnv("ANTHROPIC_API_KEY", "");
    });

    it("short ids are rejected for chat history/threads; uuid works; a legacy id only with its own signed cookie", async () => {
      expect((await r.history.GET(get("/api/chat/history?sessionId=x"))).status).toBe(400);
      expect((await r.threads.GET(get("/api/chat/threads?sessionId=x"))).status).toBe(400);
      expect((await r.history.GET(get(`/api/chat/history?sessionId=${DEMO_SESSION_ID}`))).status).toBe(400);
      const ok = await r.history.GET(get(`/api/chat/history?sessionId=${sid("hist")}`));
      expect(ok.status).toBe(200);
      expect(ok.headers.get("cache-control")).toBe("private, no-store");
      const th = await r.threads.GET(get(`/api/chat/threads?sessionId=${sid("hist")}`));
      expect(th.status).toBe(200);
      expect(th.headers.get("cache-control")).toBe("private, no-store");
      // Совпадает с подписанной cookie браузера — принимается (uuid и так проходит; не-uuid подписанным быть не может).
      const own = sid("cookie-own");
      expect((await r.history.GET(get(`/api/chat/history?sessionId=${own}`, { cookie: `${SESSION_COOKIE}=${signedSid(own)}` }))).status).toBe(200);
    });

    it("chat body sessionId demo or short → 400 before the turn", async () => {
      for (const sessionId of [DEMO_SESSION_ID, "t"]) {
        const res = await r.chat.POST(post("/api/chat", { sessionId, message: "кофейня" }, {}));
        expect(res.status).toBe(400);
        expect((await errOf(res)).code).toBe("bad_request");
      }
    });
  });

  describe("415 / 413 on chat and parse", () => {
    it("non-JSON content-type → 415", async () => {
      const body = JSON.stringify({ sessionId: sid("ct"), message: "кофейня" });
      for (const ct of ["text/plain", "application/x-www-form-urlencoded"]) {
        const c = await r.chat.POST(raw("/api/chat", body, { "content-type": ct }));
        expect(c.status).toBe(415);
        expect((await errOf(c)).code).toBe("unsupported_media_type");
        expect((await r.parse.POST(raw("/api/requests/parse", JSON.stringify({ text: "кофейня" }), { "content-type": ct }))).status).toBe(415);
      }
      expect((await r.chat.POST(raw("/api/chat", body, {}))).status).toBe(415);
    });

    it("oversized body → 413 too_large", async () => {
      const huge = JSON.stringify({ text: "а".repeat(20_000) });
      const p = await r.parse.POST(raw("/api/requests/parse", huge, { "content-type": "application/json" }));
      expect(p.status).toBe(413);
      expect((await errOf(p)).code).toBe("too_large");
      const c = await r.chat.POST(raw("/api/chat", JSON.stringify({ sessionId: sid("big"), message: "x".repeat(70_000) }), { "content-type": "application/json; charset=utf-8" }));
      expect(c.status).toBe(413);
    });

    it("M5: parse is rate-limited per session and IP", async () => {
      const { WRITE_LIMITS } = await import("@/lib/rate-limit");
      const L = WRITE_LIMITS.parse.session;
      const call = () => r.parse.POST(post("/api/requests/parse", { text: "кофейня на Чиланзаре" }, { "x-session-id": sid("parse-rl"), "x-forwarded-for": "203.0.113.5" }));
      for (let i = 0; i < L.limit; i++) expect((await call()).status).toBe(200);
      const blocked = await call();
      expect(blocked.status).toBe(429);
      expect(blocked.headers.get("retry-after")).toBeTruthy();
    }, 60_000);
  });

  describe("M4: compare", () => {
    it("caps ids to 4, dedupes, rate-limits by IP", async () => {
      const five = "evos-chilanzar,cell-C01331,cell-C01330,cell-C01400,cell-C01465";
      expect((await r.compare.GET(get(`/api/compare?ids=${five}`))).status).toBe(400);
      const dup = await r.compare.GET(get("/api/compare?ids=cell-C01331,cell-C01331,cell-C01330,cell-C01330"));
      expect(dup.status).toBe(200);
      expect(CompareResponse.parse(await dup.json()).rows[0]!.values).toHaveLength(2);
      expect((await r.compare.GET(get("/api/compare?ids=cell-C01331,cell-C01331"))).status).toBe(400);
      expect((await r.compare.GET(get(`/api/compare?ids=${"a".repeat(500)},b`))).status).toBe(400);
      const { WRITE_LIMITS } = await import("@/lib/rate-limit");
      const at = { "x-forwarded-for": "203.0.113.77" };
      for (let i = 0; i < WRITE_LIMITS.compare.ip.limit; i++) await r.compare.GET(get("/api/compare?ids=cell-C01331,cell-C01330", at));
      expect((await r.compare.GET(get("/api/compare?ids=cell-C01331,cell-C01330", at))).status).toBe(429);
    }, 60_000);
  });

  describe("M6: passport bounds", () => {
    const mk = (body: Record<string, unknown>, n: string) =>
      r.passports.POST(post("/api/passports", { address: "ул. Катартал, 12", areaM2: 30, freeFrom: "2027-01-01", ...body }, { "x-session-id": sid(n), "x-forwarded-for": `198.51.100.${n.length}` }));
    it("rejects long address, absurd area, long freeFrom; strips bidi controls", async () => {
      expect((await mk({ address: "a".repeat(201) }, "b1")).status).toBe(400);
      expect((await mk({ areaM2: 0.5 }, "b2")).status).toBe(400);
      expect((await mk({ areaM2: 10_001 }, "b3")).status).toBe(400);
      expect((await mk({ freeFrom: "x".repeat(41) }, "b4")).status).toBe(400);
      expect((await mk({ address: "\u202E\u2066" }, "b5")).status).toBe(400);
      expect((await mk({ freeFrom: "сразу" }, "b6")).status).toBe(200);
      const parsed = StartPassportRequest.parse({ address: " ул.\u202E Катартал\u200F, 12 ", areaM2: 1, freeFrom: "\u20662027-01-01\u2069" });
      expect(parsed.address).toBe("ул. Катартал, 12");
      expect(parsed.freeFrom).toBe("2027-01-01");
      expect(StartPassportRequest.safeParse({ address: "a", areaM2: Infinity, freeFrom: "x" }).success).toBe(false);
    });
  });

  describe("minor", () => {
    it("private routes send cache-control: private, no-store", async () => {
      const h = { "x-session-id": sid("cache") };
      for (const res of [
        await r.places.GET(get("/api/places", h)),
        await r.measurements.GET(get("/api/measurements", h)),
        await r.measurement.GET(get("/x", h), ctx({ id: measurementDemoEvos.measurementId })),
        await r.passports.POST(post("/api/passports", { address: "Test, 9", areaM2: 30, freeFrom: "2027-01-01" }, { ...h, "x-forwarded-for": "198.51.100.200" })),
      ]) {
        expect(res.status).toBe(200);
        expect(res.headers.get("cache-control")).toBe("private, no-store");
      }
    });

    it("rent/compare rejects non-finite and absurd numbers; response always passes the contract", async () => {
      process.env.SALES_BOT = "1";
      const q = (price: string, area: string) => r.rent.GET(get(`/api/rent/compare?placeId=cell-C01275&priceUsd=${price}&areaM2=${area}`));
      for (const [p, a] of [["Infinity", "60"], ["1e400", "60"], ["0.5", "60"], ["2000000", "60"], ["900", "0.0001"], ["900", "20000"], ["NaN", "60"]]) {
        expect((await q(p!, a!)).status).toBe(400);
      }
      for (const [p, a] of [["1", "10000"], ["1000000", "1"], ["900", "60"]]) {
        const res = await q(p!, a!);
        expect(res.status).toBe(200);
        RentCompareResponse.parse(await res.json());
      }
    });

    it("unknown /api/* → JSON 404 not_found", async () => {
      for (const m of ["GET", "POST", "DELETE"] as const) {
        const res = await r.rest[m](new Request("http://localhost/api/nope/deeper", { method: m }));
        expect(res.status).toBe(404);
        expect(res.headers.get("content-type")).toContain("application/json");
        expect((await errOf(res)).code).toBe("not_found");
      }
    });
  });
});
