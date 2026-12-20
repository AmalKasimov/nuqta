import { beforeAll, describe, expect, it } from "vitest";
import { PassportDetail, PublicPassport, StartPassportResponse } from "@nuqta/contracts";
import { DEMO_SESSION_ID } from "@nuqta/db";
import { LANDLORD_SOURCE_ID, passportKatortol } from "@nuqta/fixtures";
import { ctx, get, loadRoute, modes, post } from "../../_lib/test-utils";

describe.each(modes)("GET /api/passports/:id [%s]", (mode) => {
  let r: { byId: typeof import("./route"); create: typeof import("../route"); pub: typeof import("../../p/[token]/route") };
  beforeAll(async () => {
    r = await loadRoute(mode, async () => ({ byId: await import("./route"), create: await import("../route"), pub: await import("../../p/[token]/route") }));
  });
  const as = (sid: string) => get("/x", { "x-session-id": sid });

  it("owner session gets PassportDetail with tenant requests", async () => {
    const res = await r.byId.GET(as(DEMO_SESSION_ID), ctx({ id: passportKatortol.passport.passportId }));
    expect(res.status).toBe(200);
    expect(PassportDetail.parse(await res.json()).requests.length).toBeGreaterThan(0);
  });

  it("another session or no session → 404, unknown id → 404", async () => {
    expect((await r.byId.GET(as("someone-else"), ctx({ id: passportKatortol.passport.passportId }))).status).toBe(404);
    expect((await r.byId.GET(get("/x"), ctx({ id: passportKatortol.passport.passportId }))).status).toBe(404);
    expect((await r.byId.GET(as(DEMO_SESSION_ID), ctx({ id: "nope" }))).status).toBe(404);
  });

  it("new passport: 128-bit share token; public view leaks neither passportId nor the owner session", async () => {
    const sid = "landlord-session-a1";
    const created = StartPassportResponse.parse(await (await r.create.POST(post("/api/passports", { address: "Test, 7", areaM2: 30, freeFrom: "2027-01-01" }, { "x-session-id": sid }))).json());
    expect(created.shareToken).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect((await r.byId.GET(as(sid), ctx({ id: created.passportId }))).status).toBe(200);
    expect((await r.byId.GET(as("intruder"), ctx({ id: created.passportId }))).status).toBe(404);

    const res = await r.pub.GET(get("/x"), ctx({ token: created.shareToken }));
    expect(res.status).toBe(200);
    const text = await res.text();
    const body = PublicPassport.parse(JSON.parse(text));
    expect(JSON.parse(text)).not.toHaveProperty("passportId");
    expect(JSON.parse(text)).not.toHaveProperty("requests");
    expect(text).not.toContain(sid);
    expect(text).not.toContain(created.passportId);
    expect(body.facts[0]!.source.id).toBe(LANDLORD_SOURCE_ID);
  });
});
