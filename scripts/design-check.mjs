#!/usr/bin/env node
// Measure a built screen against its reference. Adapted from Mentorium-Creative-Studio design_check.cjs (git fc5fde9^).
// Spec: docs/screens/<screen>/spec.json
//   { "route": "/collection", "ref": { "d": "ref-desktop.png", "m": "ref-mobile.png" },
//     "blocks": [{ "name": "hero title", "sel": "[data-block=hero-title]",
//                  "d": { "x": 80, "y": 120, "w": 860, "h": 210 }, "m": { "x": 20, "y": 96, "w": 350, "h": null } }] }
//   Coordinates are CSS px at the viewport width (d = 1440×900, m = 390×844), measured on the reference scaled to that width.
//   h/y null = depends on data, only x/w checked.
//   Optional "viewports": [{ "key": "d", "w": 1920, "h": 1080 }, { "key": "l", "w": 1440, "h": 810, "scaleFrom": "d", "ref": "d" }]
//     replaces the default d = 1440x900 / m = 390x844. A block without its own coordinates for a
//     scaleFrom viewport uses the source coordinates scaled by w / source w. "ref" picks spec.ref[key].
//   A ref containing "/" is relative to the repo root, otherwise to docs/screens/<screen>/.
// Optional "init" (script run before page load) and "steps" (see below) for states reached by interaction.
// Run (dev server up): node scripts/design-check.mjs <screen>
// Out: .shots/<screen>/overlay-<W>.jpg (pink = reference boxes + 50% ref image, blue = page), report.md. Exit 1 if any block > 5 %.
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const LIMIT = 5;
const screen = process.argv[2];
if (!screen) {
  console.error("usage: node scripts/design-check.mjs <screen>");
  process.exit(2);
}
const dir = join("docs/screens", screen);
const spec = JSON.parse(readFileSync(join(dir, "spec.json"), "utf8"));
const base = process.env.BASE_URL ?? "http://localhost:3000";
const out = join(".shots", screen);
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
let bad = 0;
const lines = [`# ${screen}`, "", "Pink = reference, blue = page.", ""];
const viewports = spec.viewports ?? [
  { key: "d", w: 1440, h: 900 },
  { key: "m", w: 390, h: 844 },
];
for (const vp of viewports) {
  const [mode, W, H] = [vp.key, vp.w, vp.h];
  if (vp.scaleFrom) {
    const from = viewports.find((v) => v.key === vp.scaleFrom);
    const k = W / from.w;
    const sc = (v) => (v == null ? v : Math.round(v * k * 10) / 10);
    for (const b of spec.blocks) {
      const t = b[vp.scaleFrom];
      if (!b[mode] && t)
        b[mode] = { x: sc(t.x), y: sc(t.y), w: sc(t.w), h: sc(t.h) };
    }
  }
  // "refOffsetY": the ref has an iOS status bar on top (≈45 css px) that the page does not draw — shift ref y up by it.
  if (spec.refOffsetY && !vp.scaleFrom)
    for (const b of spec.blocks) if (b[mode] && b[mode].y != null && !b[mode]._shifted) b[mode] = { ...b[mode], y: b[mode].y - spec.refOffsetY, _shifted: true };
  if (!spec.blocks.some((b) => b[mode])) continue;
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const problems = [];
  page.on(
    "console",
    (m) =>
      m.type() === "error" &&
      problems.push(`console: ${m.text().slice(0, 120)}`),
  );
  page.on("pageerror", (e) =>
    problems.push(`pageerror: ${e.message.slice(0, 120)}`),
  );
  page.on(
    "response",
    (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`),
  );
  if (spec.init) await page.addInitScript(spec.init); // e.g. clear sessionStorage for a clean chat
  // "load", not "networkidle": map tiles and dev HMR keep the network busy.
  await page.goto(base + spec.route, { waitUntil: "load" });
  await page.waitForTimeout(1500);
  // Optional "steps" bring the screen to the state of the reference (chat answer, open sheet, menu):
  //   { "click": sel } | { "fill": [sel, text] } | { "press": key } | { "wait": ms } | { "waitFor": sel } | { "scroll": y }
  for (const st of spec.steps ?? []) {
    if (st.click) await page.locator(st.click).first().click();
    else if (st.fill) await page.locator(st.fill[0]).first().fill(st.fill[1]);
    else if (st.press) await page.keyboard.press(st.press);
    else if (st.wait) await page.waitForTimeout(st.wait);
    else if (st.waitFor) await page.locator(st.waitFor).first().waitFor({ timeout: 15000 });
    else if (st.scroll != null) await page.evaluate((y) => window.scrollTo(0, y), st.scroll);
  }
  await Promise.race([
    page.evaluate(() => document.fonts.ready.then(() => 1)),
    page.waitForTimeout(3000),
  ]);
  await page.waitForTimeout(1200); // entrance animations

  const boxes = [];
  for (const b of spec.blocks) {
    const loc = page.locator(b.sel).first();
    boxes.push((await loc.count()) ? await loc.boundingBox() : null);
  }
  const scroll = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  lines.push(
    `## ${W}px`,
    "",
    "| Block | Ref x y w h | Page x y w h | Δx % | Δy % | Δw % | Δh % |",
    "|---|---|---|---|---|---|---|",
  );
  spec.blocks.forEach((b, i) => {
    const t = b[mode];
    if (!t) return;
    const p = boxes[i];
    if (!p) {
      bad++;
      lines.push(
        `| ${b.name} | ${t.x} ${t.y} ${t.w} ${t.h} | **missing** | | | | |`,
      );
      return;
    }
    const d = [
      (Math.abs(p.x - t.x) / W) * 100,
      t.y == null ? 0 : (Math.abs(p.y - t.y) / H) * 100,
      (Math.abs(p.width - t.w) / t.w) * 100,
      t.h == null ? 0 : (Math.abs(p.height - t.h) / t.h) * 100,
    ].map((v) => Math.round(v * 10) / 10);
    if (d.some((v) => v > LIMIT)) bad++;
    lines.push(
      `| ${b.name} | ${t.x} ${t.y ?? "—"} ${t.w} ${t.h ?? "—"} | ${[p.x, p.y, p.width, p.height].map(Math.round).join(" ")} | ${d.map((v) => (v > LIMIT ? `**${v}**` : v)).join(" | ")} |`,
    );
  });
  if (scroll > 0) {
    bad++;
    lines.push("", `**Horizontal overflow: ${scroll}px**`);
  }
  if (problems.length) {
    bad++;
    lines.push("", "**Errors:** " + [...new Set(problems)].join("; "));
  }
  lines.push("");

  await page.screenshot({
    path: join(out, `page-${W}.jpg`),
    type: "jpeg",
    quality: 75,
    fullPage: true,
  });
  const refName = spec.ref?.[vp.ref ?? mode];
  const refFile =
    refName && (refName.includes("/") ? refName : join(dir, refName));
  const img =
    refFile && existsSync(refFile)
      ? `data:image/png;base64,${readFileSync(refFile).toString("base64")}`
      : null;
  await page.evaluate(
    ({ blocks, boxes, mode, W, img, spec }) => {
      const root = document.createElement("div");
      root.style.cssText =
        "position:absolute;left:0;top:0;width:100%;pointer-events:none;z-index:99999"; // tokens-ok: debug overlay
      if (img) {
        const i = document.createElement("img");
        i.src = img;
        i.style.cssText = `position:absolute;left:0;top:${-(spec.refOffsetY ?? 0)}px;width:${W}px;opacity:.5`;
        root.appendChild(i);
      }
      const rect = (b, color, label) => {
        const d = document.createElement("div");
        d.style.cssText = `position:absolute;left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;outline:2px solid ${color};font:10px monospace;color:${color}`;
        d.textContent = label;
        root.appendChild(d);
      };
      blocks.forEach(
        (b) =>
          b[mode] &&
          b[mode].y != null &&
          rect({ ...b[mode], h: b[mode].h ?? 4 }, "#ff00aa", b.name),
      ); // tokens-ok
      boxes.forEach(
        (p) =>
          p && rect({ x: p.x, y: p.y, w: p.width, h: p.height }, "#00c2ff", ""),
      ); // tokens-ok
      document.body.appendChild(root);
    },
    { blocks: spec.blocks, boxes, mode, W, img, spec: { refOffsetY: spec.refOffsetY } },
  );
  await page.waitForTimeout(300);
  await page.screenshot({
    path: join(out, `overlay-${W}.jpg`),
    type: "jpeg",
    quality: 75,
    fullPage: true,
  });
  await page.close();
}
await browser.close();
writeFileSync(join(out, "report.md"), lines.join("\n") + "\n");
console.log(lines.join("\n"));
console.log(
  `${bad ? "FAIL" : "PASS"} ${screen}: ${bad} block(s) out of tolerance (${LIMIT} %)`,
);
process.exit(bad ? 1 : 0);
