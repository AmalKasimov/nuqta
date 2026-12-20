// Сводит последние снапшоты в компактный data/raw/derived/points.json — вход place-билдера (режим fixtures) и сида.
// Запуск: pnpm tsx scripts/ingest/derive.ts. Повторяемо: те же снапшоты дают тот же файл.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dataDir, latestSnapshot, rawDir } from "./lib";
import { normalizeAtms, normalizeMvdCameras, normalizeOverturePlaces, normalizeRent, parseOlxPages } from "./normalize";

const r5 = (n: number) => Math.round(n * 1e5) / 1e5;

export type DerivedPoints = {
  asOf: Record<"overture" | "atms" | "cameras" | "rent", string>;
  /** [lat, lon, cat, name, conf] */
  pois: [number, number, string, string, number][];
  atms: [number, number][];
  cameras: [number, number][];
  /** [lat, lon, priceUsd, areaM2|null] — координаты OLX приблизительные */
  /** lat, lon, цена $/мес, площадь м², ссылка на объявление, заголовок. */
  rent: [number, number, number, number | null, string, string][];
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
  return {
    asOf: { overture: "2026-12-16", atms: snapshotDate(atmsSnap.path), cameras: snapshotDate(camSnap.path), rent: snapshotDate(rentSnap.path) },
    pois: pois.filter((p) => p.name).map((p) => [r5(p.lat), r5(p.lon), p.cat, p.name, Math.round((p.conf ?? 0) * 100) / 100]),
    atms: atms.map((a) => [r5(a.lat), r5(a.lon)]),
    cameras: cams.map((c) => [r5(c.lat), r5(c.lon)]),
    rent: rent.filter((r) => r.lat !== null && r.lon !== null).map((r) => [r5(r.lat!), r5(r.lon!), r.priceUsd, r.areaM2, r.url, r.title.slice(0, 90)]),
  };
}

if (process.argv[1]?.endsWith("derive.ts")) {
  const out = join(rawDir(), "derived", "points.json");
  mkdirSync(join(rawDir(), "derived"), { recursive: true });
  const d = derive();
  writeFileSync(out, JSON.stringify(d));
  console.log(`wrote ${out}: pois ${d.pois.length}, atms ${d.atms.length}, cameras ${d.cameras.length}, rent ${d.rent.length}`);
}
