// Запуск загрузок: `pnpm ingest <source>` или `pnpm ingest:all`. Источники регистрирует be-data в sources.ts.
import { sources } from "./sources";

async function main(argv: string[]): Promise<number> {
  const all = argv.includes("--all");
  const names = all ? Object.keys(sources) : argv.filter((a) => !a.startsWith("--"));
  if (names.length === 0) {
    console.error(`usage: pnpm ingest <source> | pnpm ingest:all\nknown: ${Object.keys(sources).join(", ") || "(none yet)"}`);
    return all ? 0 : 1;
  }
  let failed = 0;
  for (const name of names) {
    const run = sources[name];
    if (!run) {
      console.error(`unknown source ${name}; known: ${Object.keys(sources).join(", ") || "(none yet)"}`);
      failed++;
      continue;
    }
    try {
      const r = await run();
      console.log(`${name}: ${r.rows} rows${r.warnings.length ? `, warnings: ${r.warnings.join("; ")}` : ""}`);
    } catch (e) {
      console.error(`${name}: failed — ${e instanceof Error ? e.message : String(e)}`);
      failed++;
    }
  }
  return failed ? 1 : 0;
}

main(process.argv.slice(2)).then((code) => process.exit(code));
