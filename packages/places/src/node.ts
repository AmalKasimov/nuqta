// Загрузка «мира» с диска (Node): data/grid_500m_tashkent.csv, data/districts_tashkent.csv,
// data/raw/derived/points.json (scripts/ingest/derive.ts), data/raw/derived/cell_population.csv (scripts/ingest/cell_population.py).
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseCsv } from "@nuqta/score";
import { RENT_SNAPSHOT_FILE, type RentSnapshot } from "./rent";
import { buildWorld, type CellPopulation, type DerivedPoints, type World } from "./world";

export function findDataDir(from: string = process.cwd()): string {
  const candidates = [resolve(from, "data"), resolve(from, "../data"), resolve(from, "../../data")];
  const dir = candidates.find((d) => existsSync(resolve(d, "grid_500m_tashkent.csv")));
  if (!dir) throw new Error(`data/ directory not found from ${from}`);
  return dir;
}

let cached: World | undefined;
export function loadWorld(dataDir: string = findDataDir()): World {
  if (cached) return cached;
  const read = (p: string) => readFileSync(resolve(dataDir, p), "utf8");
  const cellPopulation = new Map<string, CellPopulation>();
  for (const r of parseCsv(read("raw/derived/cell_population.csv"))) {
    if (!r.population) continue;
    cellPopulation.set(r.cell_id!, {
      population: Number(r.population),
      women: r.women_share ? Number(r.women_share) : null,
      youth: r.youth_share ? Number(r.youth_share) : null,
    });
  }
  cached = buildWorld({
    gridRows: parseCsv(read("grid_500m_tashkent.csv")),
    districtRows: parseCsv(read("districts_tashkent.csv")),
    points: JSON.parse(read("raw/derived/points.json")) as DerivedPoints,
    cellPopulation,
    // Снапшот аренды $/м² (scripts/rent-snapshot.ts) — единственный очищенный источник аренды: карточка, фильтр бюджета, бейдж.
    ...(existsSync(resolve(dataDir, RENT_SNAPSHOT_FILE)) ? { rentSnapshot: JSON.parse(read(RENT_SNAPSHOT_FILE)) as RentSnapshot } : {}),
  });
  return cached;
}
