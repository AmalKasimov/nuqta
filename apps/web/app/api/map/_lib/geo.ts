// Grid and district layers for GET /api/map/*. Scores per format come from packages/score in both modes:
// Scores data/grid_500m_tashkent.csv here in both modes (same scorer as places). MAP_FROM_DB=1 reads cell_scores instead
// (needs grid_cells + cell_scores seeded, ~2 MB; the cloud demo DB keeps only user data).
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DistrictsFeatureCollection, Format, GridFeatureCollection } from "@nuqta/contracts";
import { loadWorld } from "@nuqta/places/node";
import { scoreCell } from "@nuqta/score";
import { fetchDistrictsFromDb, fetchGridFromDb } from "@/lib/data/supabase";

type Ring = [number, number][];
type CsvRow = Record<string, string>;

function dataDir(): string {
  const candidates = [resolve(process.cwd(), "data"), resolve(process.cwd(), "../../data")];
  const dir = candidates.find((d) => existsSync(resolve(d, "grid_500m_tashkent.csv")));
  if (!dir) throw new Error(`data/ directory not found from ${process.cwd()}`);
  return dir;
}

function readCsv(file: string): CsvRow[] {
  const [head, ...lines] = readFileSync(resolve(dataDir(), file), "utf8").trim().split("\n");
  const cols = head!.split(",");
  return lines.map((l) => {
    const cells = l.split(",");
    return Object.fromEntries(cols.map((c, i) => [c, (cells[i] ?? "").trim()]));
  });
}

const r4 = (n: number) => Math.round(n * 1e4) / 1e4;

type GridCell = { id: string; district: string; scores: Record<Format, number>; ring: Ring };
let cells: GridCell[] | undefined;

/** Scored cells only: cells without district statistics have no score and are not drawn. */
function loadCells(): GridCell[] {
  if (cells) return cells;
  // те же ячейки, что у шорт-листа и карточки: конкуренты/кластер по точкам Overture (PATCH-01)
  const scores = new Map(loadWorld(dataDir()).cells.map((c) => [
    c.id, Object.fromEntries(Format.options.map((f) => [f, scoreCell(c, f).score])) as Record<Format, number>,
  ]));
  const geo = JSON.parse(readFileSync(resolve(dataDir(), "grid_500m_tashkent.geojson"), "utf8")) as {
    features: { properties: { cell_id: string; district: string }; geometry: { coordinates: Ring[] } }[];
  };
  cells = geo.features.flatMap((f) => {
    const s = scores.get(f.properties.cell_id);
    if (!s) return [];
    return [{
      id: f.properties.cell_id, district: f.properties.district, scores: s,
      ring: f.geometry.coordinates[0]!.map(([x, y]): [number, number] => [r4(x!), r4(y!)]),
    }];
  });
  return cells;
}

/** Andrew's monotone chain; closed ring. */
function convexHull(points: [number, number][]): Ring {
  const pts = [...new Map(points.map((p) => [`${p[0]},${p[1]}`, p])).values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (input: [number, number][]) => {
    const h: [number, number][] = [];
    for (const p of input) {
      while (h.length >= 2 && cross(h[h.length - 2]!, h[h.length - 1]!, p) <= 0) h.pop();
      h.push(p);
    }
    h.pop();
    return h;
  };
  const hull = [...half(pts), ...half([...pts].reverse())];
  return [...hull, hull[0]!];
}

export async function buildGrid(format: Format) {
  if (process.env.MAP_FROM_DB === "1") return GridFeatureCollection.parse(await fetchGridFromDb(format));
  return GridFeatureCollection.parse({
    type: "FeatureCollection",
    features: loadCells().map((c) => ({
      type: "Feature", geometry: { type: "Polygon", coordinates: [c.ring] }, properties: { id: c.id, score: c.scores[format], district: c.district },
    })),
  });
}

export async function buildDistricts(format: Format) {
  if (process.env.MAP_FROM_DB === "1") return DistrictsFeatureCollection.parse(await fetchDistrictsFromDb(format));
  const all = loadCells();
  const features = readCsv("districts_tashkent.csv").flatMap((d) => {
    const own = all.filter((c) => c.district === d.district);
    if (own.length === 0) return [];
    return [{
      type: "Feature" as const,
      geometry: { type: "Polygon" as const, coordinates: [convexHull(own.flatMap((c) => c.ring))] },
      properties: {
        district: d.district!, population: Math.round(Number(d.population_k) * 1000), tradeGrowthPct: Number(d.trade_growth_pct),
        bestScore: Math.max(...own.map((c) => c.scores[format])),
      },
    }];
  });
  return DistrictsFeatureCollection.parse({ type: "FeatureCollection", features });
}
