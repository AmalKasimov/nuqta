#!/usr/bin/env node
// Screenshot a route at desktop/laptop/mobile for review against docs/screens/<screen>/.
// Usage: node scripts/shot.mjs /route [name]   (dev server must be running; BASE_URL overrides)
// Output: .shots/<name>/<viewport>.png
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const route = process.argv[2] ?? "/";
const name =
  process.argv[3] ??
  (route.replace(/\W+/g, "-").replace(/^-|-$/g, "") || "home");
const base = process.env.BASE_URL ?? "http://localhost:3000";
const viewports = {
  desktop: [1440, 900],
  laptop: [1280, 800],
  mobile: [390, 844],
};

const browser = await chromium.launch();
mkdirSync(`.shots/${name}`, { recursive: true });
for (const [vp, [width, height]] of Object.entries(viewports)) {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: vp === "mobile" ? 3 : 1,
  });
  await page.goto(base + route, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  // scroll through the page so in-view animations (charts, cards) play before the full-page capture
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += window.innerHeight / 2) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(1200); // let entrance animations settle
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  await page.screenshot({ path: `.shots/${name}/${vp}.png`, fullPage: true });
  console.log(
    `${vp.padEnd(8)} ${width}px  .shots/${name}/${vp}.png${overflow > 0 ? `  ⚠ horizontal overflow ${overflow}px` : ""}`,
  );
  await page.close();
}
await browser.close();
