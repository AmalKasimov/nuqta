// Плавность анимаций под замедленным CPU (docs/10 §A: 60 fps под CPU ×4).
// Считает кадры через requestAnimationFrame во время сценария и печатает медиану/95-й перцентиль длительности кадра.
//   (cd apps/web && pnpm build && PORT=3300 pnpm start) &
//   BASE_URL=http://localhost:3300 node scripts/fps-check.mjs [throttle=4]
import { chromium } from "@playwright/test";

const base = process.env.BASE_URL ?? "http://localhost:3300";
const rate = Number(process.argv[2] ?? 4);

const SCENARIOS = [
  {
    name: "S1→S5 чат: запрос и карточки",
    route: "/",
    run: async (p) => {
      await p.locator("textarea").first().fill("кофейня на Чиланзаре, аренда до $700");
      await p.keyboard.press("Enter");
      await p.locator("[data-block=shortlist-card], [data-block=place-card]").first().waitFor({ timeout: 30000 }).catch(() => {});
      await p.waitForTimeout(1500);
    },
  },
  {
    name: "S6 шторка: раскрыть и свернуть",
    route: "/places?ids=cell-C01400,cell-C01466&focus=cell-C01400&format=coffee",
    run: async (p) => {
      await p.waitForTimeout(1500);
      await p.getByRole("button", { name: /Подробнее/ }).first().click();
      await p.waitForTimeout(900);
      await p.mouse.wheel(0, 600);
      await p.waitForTimeout(900);
    },
  },
  {
    name: "S10 замер: графики и переключатель",
    route: "/measurements/ms-demo-evos-7d",
    run: async (p) => {
      await p.waitForTimeout(1200);
      await p.getByRole("radio").nth(1).click().catch(() => {});
      await p.waitForTimeout(800);
      await p.mouse.wheel(0, 900);
      await p.waitForTimeout(1200);
    },
  },
  {
    name: "S7 сайдбар: открыть меню",
    route: "/",
    run: async (p) => {
      await p.waitForTimeout(800);
      await p.getByRole("button", { name: /Меню/ }).first().click();
      await p.waitForTimeout(1000);
    },
  },
];

const browser = await chromium.launch();
const rows = [];
for (const s of SCENARIOS) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await page.goto(base + s.route, { waitUntil: "load" });
  await page.waitForTimeout(800);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  await page.evaluate(() => {
    window.__frames = [];
    let last = performance.now();
    const tick = (t) => { window.__frames.push(t - last); last = t; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  await s.run(page);
  const frames = (await page.evaluate(() => window.__frames)).slice(1).sort((a, b) => a - b);
  const q = (x) => frames[Math.min(frames.length - 1, Math.floor(x * frames.length))] ?? 0;
  const long = frames.filter((f) => f > 34).length;
  rows.push({ name: s.name, frames: frames.length, p50: q(0.5), p95: q(0.95), long, fps: 1000 / q(0.5) });
  await ctx.close();
}
await browser.close();
console.log(`CPU ×${rate}, 390×844 @2x`);
console.log("| Сценарий | Кадров | Медиана, мс | p95, мс | Кадров > 34 мс | ~fps |");
console.log("|---|---|---|---|---|---|");
for (const r of rows) console.log(`| ${r.name} | ${r.frames} | ${r.p50.toFixed(1)} | ${r.p95.toFixed(1)} | ${r.long} | ${Math.round(r.fps)} |`);
