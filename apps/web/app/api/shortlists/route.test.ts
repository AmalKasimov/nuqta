import { beforeAll, describe, expect, it } from "vitest";
import { ApiError, ShortlistResponse } from "@nuqta/contracts";
import { loadRoute, modes, post, sid } from "../_lib/test-utils";

describe.each(modes)("POST /api/shortlists [%s]", (mode) => {
  let route: typeof import("./route");
  beforeAll(async () => { route = await loadRoute(mode, () => import("./route")); });

  it("coffee / Chilonzor control values (docs/08 section 3)", async () => {
    const res = await route.POST(post("/api/shortlists", { format: "coffee", districts: ["Chilonzor"] }));
    expect(res.status).toBe(200);
    const body = ShortlistResponse.parse(await res.json());
    // Изменено 20.12 (QA данных, docs/08 §3).
    expect(body.places.map((p) => p.score)).toEqual([76, 75, 75, 74]);
    expect(body.places.map((p) => p.placeId)).toEqual(["cell-C01465", "cell-C01464", "cell-C01400", "cell-C01399"]);
  });

  it("400 on invalid body, bad JSON and missing session", async () => {
    expect((await route.POST(post("/api/shortlists", { format: "sushi" }))).status).toBe(400);
    expect((await route.POST(post("/api/shortlists", "{not json"))).status).toBe(400);
    const res = await route.POST(post("/api/shortlists", { format: "coffee" }, {}));
    expect(res.status).toBe(400);
    ApiError.parse(await res.json());
  });

  it("rate limit: per session, plus an IP ceiling across rotated session ids", async () => {
    const { WRITE_LIMITS } = await import("@/lib/rate-limit");
    const L = WRITE_LIMITS.shortlists;
    const req = (id: string, ip: string) => post("/api/shortlists", { format: "coffee", districts: ["Chilonzor"] }, { "x-session-id": id, "x-forwarded-for": ip });
    for (let i = 0; i < L.session.limit; i++) expect((await route.POST(req(sid("sl-a"), "192.0.2.1"))).status).toBe(200);
    const r = await route.POST(req(sid("sl-a"), "192.0.2.1"));
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe(String(L.session.windowS));
    expect((await route.POST(req(sid("sl-b"), "192.0.2.1"))).status).toBe(200);
    for (let i = 0; i < L.ip.limit; i++) await route.POST(req(sid(`rot-${i}`), "192.0.2.2"));
    expect((await route.POST(req(sid("rot-new"), "192.0.2.2"))).status).toBe(429);
  }, 60_000);

  it("a signed nuqta_sid cookie is the limit key: rotating x-session-id does not reset the per-session limit (QA M3)", async () => {
    const { WRITE_LIMITS, signedSid, SESSION_COOKIE } = await import("@/lib/rate-limit");
    const L = WRITE_LIMITS.shortlists;
    const cookie = `${SESSION_COOKIE}=${signedSid(sid("sl-cookie"))}`;
    const req = (id: string) => post("/api/shortlists", { format: "coffee", districts: ["Chilonzor"] }, { "x-session-id": id, "x-forwarded-for": "192.0.2.77", cookie });
    for (let i = 0; i < L.session.limit; i++) expect((await route.POST(req(sid(`sl-rot-${i}`)))).status).toBe(200);
    expect((await route.POST(req(sid("sl-rot-next")))).status).toBe(429);
  }, 60_000);

  it("reserved demo id and short ids → 400; responses are private, no-store", async () => {
    expect((await route.POST(post("/api/shortlists", { format: "coffee" }, { "x-session-id": "demo" }))).status).toBe(400);
    expect((await route.POST(post("/api/shortlists", { format: "coffee" }, { "x-session-id": "x" }))).status).toBe(400);
    const ok = await route.POST(post("/api/shortlists", { format: "coffee", districts: ["Chilonzor"] }, { "x-session-id": sid("sl-cache"), "x-forwarded-for": "192.0.2.78" }));
    expect(ok.headers.get("cache-control")).toBe("private, no-store");
  });
});
