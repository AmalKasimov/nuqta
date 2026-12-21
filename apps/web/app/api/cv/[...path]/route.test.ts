import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

const ctx = (p: string) => ({ params: Promise.resolve({ path: p.split("/") }) });
const req = (init?: RequestInit) => new Request("http://localhost/api/cv/sources", init);
const body = { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: "https://a.example/x.m3u8" }) };

describe("/api/cv", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("without CV_SERVICE_URL lists nothing and never calls out", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    vi.stubEnv("CV_SERVICE_URL", "");
    expect(await (await GET(req(), ctx("sources"))).json()).toEqual({ enabled: false, items: [] });
    expect((await POST(req(body), ctx("sources"))).status).toBe(404);
    expect((await GET(req(), ctx("sources/abc/stream"))).status).toBe(404);
    expect(f).not.toHaveBeenCalled();
  });
  it("forwards only known paths; a stopped service is not an error for the list", async () => {
    const f = vi.fn().mockRejectedValue(new Error("refused"));
    vi.stubGlobal("fetch", f);
    vi.stubEnv("CV_SERVICE_URL", "http://127.0.0.1:1");
    expect((await GET(req(), ctx("sources/../admin"))).status).toBe(404);
    expect(f).not.toHaveBeenCalled();
    expect(await (await GET(req(), ctx("sources"))).json()).toEqual({ enabled: false, items: [] });
    expect((await POST(req(body), ctx("sources"))).status).toBe(502);
  });
});
