#!/usr/bin/env node
// Fails if a color literal appears outside the token file.
// Usage: node scripts/check-tokens.mjs [files...]   (no args = whole src/)
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const TOKEN_FILE = "apps/web/app/globals.css";
const EXT = /\.(tsx?|css|mdx?)$/;
const COLOR =
  /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|color-mix)\(|\b(?:bg|text|border|fill|stroke|from|to|via|ring|outline|shadow|decoration)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/g;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === "node_modules" || name === ".next") continue;
    if (statSync(p).isDirectory()) walk(p, out);
    else if (EXT.test(p)) out.push(p);
  }
  return out;
}

const files = (process.argv.length > 2 ? process.argv.slice(2) : walk("apps/web"))
  .map((f) => relative(process.cwd(), f))
  .filter(
    (f) =>
      f.startsWith("apps/web/") &&
      EXT.test(f) &&
      f !== TOKEN_FILE &&
      !f.startsWith("apps/web/components/ui/"),
  );

let hits = 0;
for (const f of files) {
  readFileSync(f, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (line.includes("tokens-ok")) return; // escape hatch: `// tokens-ok: <reason>`
      for (const m of line.matchAll(COLOR)) {
        hits++;
        console.log(
          `${f}:${i + 1}: color literal "${m[0]}" — use a semantic token from ${TOKEN_FILE}`,
        );
      }
    });
}
if (hits) {
  console.log(
    `\n${hits} hardcoded color(s). Add a token in ${TOKEN_FILE} and use it.`,
  );
  process.exit(1);
}
console.log(`tokens ok (${files.length} files)`);
