import { beforeAll, describe, expect, it } from "vitest";
import { StartPassportResponse } from "@nuqta/contracts";
import { loadRoute, modes, post, sid } from "../_lib/test-utils";

describe.each(modes)("POST /api/passports [%s]", (mode) => {
  let route: typeof import("./route");
  beforeAll(async () => { route = await loadRoute(mode, () => import("./route")); });

  it("creates a passport", async () => {
    const res = await route.POST(post("/api/passports", { address: "Test, 1", areaM2: 30, freeFrom: "2027-01-01" }));
    expect(res.status).toBe(200);
    expect(StartPassportResponse.parse(await res.json()).shareToken.length).toBeGreaterThan(0);
  });

  it("400 on invalid body", async () => {
    expect((await route.POST(post("/api/passports", { address: "", areaM2: -1, freeFrom: "" }))).status).toBe(400);
  });

  it("rate limit per session: 429 rate_limited after the limit", async () => {
    const { WRITE_LIMITS } = await import("@/lib/rate-limit");
    const mk = () => route.POST(post("/api/passports", { address: "Test, 1", areaM2: 30, freeFrom: "2027-01-01" }, { "x-session-id": sid("pp-rl"), "x-forwarded-for": "192.0.2.50" }));
    for (let i = 0; i < WRITE_LIMITS.passports.session.limit; i++) expect((await mk()).status).toBe(200);
    const r = await mk();
    expect(r.status).toBe(429);
    expect(((await r.json()) as { error: { code: string } }).error.code).toBe("rate_limited");
  });
});
