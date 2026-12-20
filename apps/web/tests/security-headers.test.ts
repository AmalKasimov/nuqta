import { describe, expect, it } from "vitest";
import config from "../next.config";

describe("security headers (next.config)", () => {
  it("no X-Powered-By; CSP allows MapLibre/OpenFreeMap and forbids framing", async () => {
    expect(config.poweredByHeader).toBe(false);
    const rules = await config.headers!();
    const all = rules.find((r) => r.source === "/:path*")!.headers;
    const h = Object.fromEntries(all.map((x) => [x.key.toLowerCase(), x.value]));
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["x-frame-options"]).toBe("DENY");
    const csp = h["content-security-policy"]!;
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toMatch(/connect-src [^;]*https:\/\/tiles\.openfreemap\.org/);
    expect(csp).toMatch(/img-src [^;]*https:\/\/tiles\.openfreemap\.org/);
    expect(csp).toMatch(/worker-src 'self' blob:/);
    expect(csp).toContain("object-src 'none'");
  });
});
