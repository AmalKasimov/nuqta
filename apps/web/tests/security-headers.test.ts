import { describe, expect, it } from "vitest";
import config from "../next.config";

describe("security headers (next.config)", () => {
  it("no X-Powered-By; CSP allows MapLibre/OpenFreeMap, framing only by Telegram, mic/geo/camera for self", async () => {
    expect(config.poweredByHeader).toBe(false);
    const rules = await config.headers!();
    const all = rules.find((r) => r.source === "/:path*")!.headers;
    const h = Object.fromEntries(all.map((x) => [x.key.toLowerCase(), x.value]));
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    // X-Frame-Options: DENY ломал Telegram Mini App; framing решает CSP frame-ancestors.
    expect(h["x-frame-options"]).toBeUndefined();
    const csp = h["content-security-policy"]!;
    expect(csp).toMatch(/frame-ancestors 'self' [^;]*https:\/\/web\.telegram\.org/);
    expect(csp).not.toContain("frame-ancestors 'none'");
    // Диктовка (Web Speech) мертва при microphone=().
    const pp = h["permissions-policy"]!;
    expect(pp).toContain("microphone=(self)");
    expect(pp).toContain("geolocation=(self)");
    expect(pp).toContain("camera=(self)");
    expect(csp).toMatch(/connect-src [^;]*https:\/\/tiles\.openfreemap\.org/);
    expect(csp).toMatch(/img-src [^;]*https:\/\/tiles\.openfreemap\.org/);
    expect(csp).toMatch(/worker-src 'self' blob:/);
    expect(csp).toContain("object-src 'none'");
  });
});
