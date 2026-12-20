// Сводит последние снапшоты в компактный data/raw/derived/points.json — вход place-билдера (режим fixtures) и сида.
// Запуск: pnpm tsx scripts/ingest/derive.ts. Повторяемо: те же снапшоты дают тот же файл.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir, latestSnapshot, rawDir } from "./lib";
import { normalizeAtms, normalizeMvdCameras, normalizeOverturePlaces, normalizeRent, parseOlxPages } from "./normalize";
import { PILE_MIN, splitPiles } from "../../packages/places/src/piles";

const r5 = (n: number) => Math.round(n * 1e5) / 1e5;

export type DerivedPoints = {
  asOf: Record<"overture" | "atms" | "cameras" | "rent", string>;
  /** [lat, lon, cat, name, conf] */
  pois: [number, number, string, string, number][];
  atms: [number, number][];
  cameras: [number, number][];
  /** lat, lon, цена $/мес, площадь м², ссылка на объявление, заголовок, район по OLX (канон) или null.
   * Координаты OLX приблизительные; «кучи» на запасных координатах здесь остаются (район по OLX у них верный),
   * в «рядом» их отсекает @nuqta/places (rent.ts, cleanRent). */
  rent: [number, number, number, number | null, string, string, string | null][];
  /** Сколько POI отброшено как стоящие на запасных координатах (≥ PILE_MIN на одной точке), аудит 20.12 п. 8. */
  droppedPiledPois?: { pois: number; coords: number; min: number };
};

function snapshotDate(path: string): string {
  return path.match(/(\d{4}-\d{2}-\d{2})/)?.[1] ?? "";
}

export function derive(): DerivedPoints {
  const atmsSnap = latestSnapshot("egov_atms");
  const camSnap = latestSnapshot("egov_cameras");
  const rentSnap = latestSnapshot("olx_rent");
  if (!atmsSnap || !camSnap || !rentSnap) throw new Error("missing snapshots: run pnpm ingest:all first");
  const pois = normalizeOverturePlaces(readFileSync(join(dataDir(), "overture_places_tashkent_all.csv"), "utf8")).rows;
  const atms = normalizeAtms(atmsSnap.text).rows;
  const cams = normalizeMvdCameras(camSnap.text).rows;
  const rentRaw = JSON.parse(rentSnap.text) as { uzsPerUsd: number | null; pages: string[] };
  const rent = normalizeRent(parseOlxPages(rentRaw.pages), rentRaw.uzsPerUsd ?? 12_100).rows;
  // Сначала округляем (как в файле), потом ищем кучи: 2 845 POI на 40 дефолтных точках раздували спрос и конкурентов в центре.
  const named = pois.filter((p) => p.name).map((p) => ({ ...p, lat: r5(p.lat), lon: r5(p.lon) }));
  const { kept, piled, piles } = splitPiles(named);
  return {
    asOf: { overture: "2026-12-16", atms: snapshotDate(atmsSnap.path), cameras: snapshotDate(camSnap.path), rent: snapshotDate(rentSnap.path) },
    pois: kept.map((p) => [p.lat, p.lon, p.cat, p.name, Math.round((p.conf ?? 0) * 100) / 100]),
    droppedPiledPois: { pois: piled.length, coords: piles, min: PILE_MIN },
    atms: atms.map((a) => [r5(a.lat), r5(a.lon)]),
    cameras: cams.map((c) => [r5(c.lat), r5(c.lon)]),
    rent: rent.filter((r) => r.lat !== null && r.lon !== null).map((r) => [r5(r.lat!), r5(r.lon!), r.priceUsd, r.areaM2, r.url, r.title.slice(0, 90), r.district]),
  };
}

if (process.argv[1]?.endsWith("derive.ts")) {
  const out = join(rawDir(), "derived", "points.json");
  mkdirSync(join(rawDir(), "derived"), { recursive: true });
  const d = derive();
  writeFileSync(out, JSON.stringify(d));
  console.log(`wrote ${out}: pois ${d.pois.length} (dropped ${d.droppedPiledPois?.pois} on ${d.droppedPiledPois?.coords} shared coords), atms ${d.atms.length}, cameras ${d.cameras.length}, rent ${d.rent.length}`);
}
