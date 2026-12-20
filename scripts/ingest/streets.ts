// Справочник улиц Ташкента из OpenStreetMap (Overpass): все именованные дороги с русскими, узбекскими,
// английскими и старыми названиями. Нужен разбору адреса: человек пишет «2-я улица Катартал» или «катарта 38а»,
// а Nominatim понимает только «Qatortol 2-ko'chasi». Запуск: `pnpm tsx scripts/ingest/streets.ts`.
// Выход: data/raw/derived/streets.json — [name, lat, lon, aliases[], oldNames[]][], одна строка на название.
// Плюс data/raw/derived/houses.json — номера домов по улицам: { [addr:street]: [house, lat, lon][] }.
// OSM_FILE / OSM_HOUSES_FILE=путь — взять уже скачанные ответы Overpass вместо запросов.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BBOX = "41.18,69.10,41.42,69.45";
const QUERY = `[out:json][timeout:170];way["highway"]["name"](${BBOX});out tags center;`;
const HOUSES_QUERY = `[out:json][timeout:270];nwr["addr:housenumber"](${BBOX});out tags center;`;
const ALIAS_KEYS = ["name", "name:ru", "name:uz", "name:en", "name:uz-Cyrl", "alt_name", "alt_name:ru", "loc_name"];
const OLD_KEYS = ["old_name", "old_name:ru", "old_name:uz"];

type Way = { tags: Record<string, string>; center?: { lat: number; lon: number }; lat?: number; lon?: number };

async function overpass(query: string, file?: string): Promise<Way[]> {
  if (file) return (JSON.parse(readFileSync(file, "utf8")) as { elements: Way[] }).elements;
  const res = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: { "user-agent": "nuqta-hackathon/0.1", "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ data: query }),
  });
  if (!res.ok) throw new Error(`overpass ${res.status}`);
  return ((await res.json()) as { elements: Way[] }).elements;
}

const r5 = (x: number) => Math.round(x * 1e5) / 1e5;

async function main() {
  const ways = await overpass(QUERY, process.env.OSM_FILE);
  const addrs = await overpass(HOUSES_QUERY, process.env.OSM_HOUSES_FILE);
  const byName = new Map<string, { lats: number[]; lons: number[]; aliases: Set<string>; old: Set<string> }>();
  for (const w of ways) {
    const name = w.tags.name;
    if (!name || !w.center) continue;
    const acc = byName.get(name) ?? { lats: [], lons: [], aliases: new Set<string>(), old: new Set<string>() };
    acc.lats.push(w.center.lat);
    acc.lons.push(w.center.lon);
    for (const k of ALIAS_KEYS) for (const v of (w.tags[k] ?? "").split(";")) if (v.trim()) acc.aliases.add(v.trim());
    for (const k of OLD_KEYS) for (const v of (w.tags[k] ?? "").split(";")) if (v.trim()) acc.old.add(v.trim());
    byName.set(name, acc);
  }
  // Дома: улица → [номер, lat, lon]. Улицы, известные только по адресам домов, тоже попадают в справочник.
  const houses = new Map<string, [string, number, number][]>();
  for (const a of addrs) {
    const street = a.tags["addr:street"], num = a.tags["addr:housenumber"];
    const lat = a.center?.lat ?? a.lat, lon = a.center?.lon ?? a.lon;
    if (!street || !num || lat === undefined || lon === undefined) continue;
    const list = houses.get(street) ?? [];
    list.push([num, r5(lat), r5(lon)]);
    houses.set(street, list);
    if (!byName.has(street)) byName.set(street, { lats: [], lons: [], aliases: new Set<string>(), old: new Set<string>() });
    const acc = byName.get(street)!;
    if (acc.aliases.size === 0 && acc.lats.length < 50) { acc.lats.push(lat); acc.lons.push(lon); }
  }
  const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
  const rows = [...byName].filter(([, a]) => a.lats.length > 0).map(([name, a]) => [name, r5(med(a.lats)), r5(med(a.lons)), [...a.aliases].filter((x) => x !== name), [...a.old].filter((x) => !a.aliases.has(x))]);
  rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const out = join(process.cwd(), "data/raw/derived/streets.json");
  writeFileSync(out, JSON.stringify({ source: "OpenStreetMap contributors (ODbL), Overpass API", asOf: new Date().toISOString().slice(0, 10), streets: rows }));
  console.log(`wrote ${out}: ${rows.length} streets from ${ways.length} ways`);
  const hout = join(process.cwd(), "data/raw/derived/houses.json");
  writeFileSync(hout, JSON.stringify({ source: "OpenStreetMap contributors (ODbL), Overpass API", asOf: new Date().toISOString().slice(0, 10), houses: Object.fromEntries(houses) }));
  console.log(`wrote ${hout}: ${[...houses.values()].reduce((n, l) => n + l.length, 0)} houses on ${houses.size} streets`);
}

void main();
