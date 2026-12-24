// Геокодер адреса: улица — по нашему справочнику OSM (lib/geo/address.ts), дом — у Nominatim уже на правильной улице.
// Итог один из трёх: точка (дом найден или середина улицы, если дома нет в OSM), варианты улиц на выбор, или ничего.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cellAt } from "@nuqta/places";
import { findDataDir, loadWorld } from "@nuqta/places/node";
import { knownLandmark, landmarkPhrase, landmarkQueries } from "./landmark";
import { buildStreets, fold, isClear, matchStreets, parseAddress, type Street, type StreetMatch, type StreetRow } from "./address";

export type GeoHit = {
  displayName: string;
  district?: string;
  lat?: number;
  lon?: number;
  /** Дома нет в OSM — точка в середине улицы. */
  approx?: boolean;
  /** Улица неоднозначна — варианты, которые покажем кнопками. */
  options?: string[];
};
export type Geocoder = (query: string) => Promise<GeoHit | null>;

const TASHKENT_BOX = "69.1,41.42,69.45,41.18";
/** Ориентир, а не улица: ищем у Nominatim как есть, прежде чем подбирать улицу. */
const LANDMARK_RE = /(^|\s)(тц|трц|рынок|рынк[аеу]|рынком|базар|бозор|метро|станция|bekat|универ|институт|школа|больниц|клиник|парк|mall|market|bazaar|center|центр|savdo|ресторан|кафе|отель|hotel|мечеть|бц|квартал|kvartal|массив|massiv|mavze|мавзе|махалл|mahalla)/i;
type NomRow = { display_name?: string; lat?: string; lon?: string; address?: Record<string, string> };

/** Человек назвал именно улицу: «ул.», «улица», «ko'chasi». */
const MAIN_WORD_RE = /(^|[\s,])(ул\.?|улица|проспект|пр-т|ko['ʻ’]?chasi|кўчаси)(?=[\s,.]|$)/iu;

/** Дом на улице: точный, ближайший по номеру (до 10) — примерно, иначе середина улицы — примерно. */
function onStreet(st: Street, label: string, house: string, H: Houses): GeoHit {
  const list = H[st.name] ?? [];
  const exact = list.find((h) => houseKey(h[0]) === house);
  if (exact) return { displayName: `${st.name}, ${exact[0]}`, lat: exact[1], lon: exact[2] };
  const n = parseInt(house, 10);
  const best = list.map((h) => ({ h, d: Math.abs(parseInt(h[0], 10) - n) })).filter((x) => Number.isFinite(x.d)).sort((a, b) => a.d - b.d)[0];
  if (best && best.d <= 10) return { displayName: `${st.name}, ${label}`, lat: best.h[1], lon: best.h[2], approx: true };
  return { displayName: `${st.name}, ${label}`, lat: st.lat, lon: st.lon, approx: true };
}

let cached: Street[] | null = null;
const g = globalThis as { __nuqtaNomQueue?: Promise<void> };
export function loadStreets(dataDir: string = findDataDir()): Street[] {
  if (cached) return cached;
  const raw = JSON.parse(readFileSync(join(dataDir, "raw/derived/streets.json"), "utf8")) as { streets: StreetRow[] };
  cached = buildStreets(raw.streets).map((s) => (gridDistrict(s.lat, s.lon) ? s : { ...s, outside: true }));
  return cached;
}


/** Ключ дома: «38 А» = «38а» = «38A» = «38a». */
export const houseKey = (h: string) => h.toLowerCase().replace(/\s/g, "").replace(/а/g, "a").replace(/б/g, "b").replace(/в/g, "v").replace(/г/g, "g").replace(/д/g, "d").replace(/е/g, "e");

export type Houses = Record<string, [string, number, number][]>;
let cachedHouses: Houses | null = null;
export function loadHouses(dataDir: string = findDataDir()): Houses {
  cachedHouses ??= (JSON.parse(readFileSync(join(dataDir, "raw/derived/houses.json"), "utf8")) as { houses: Houses }).houses;
  return cachedHouses;
}

/** Варианты без дублей одной улицы в разном написании («ko'chasi» / «koʻchasi»), не больше трёх. */
const distinct = (labels: string[]) => [...new Map(labels.map((l) => [fold(l).replace(/[^a-z0-9]/g, ""), l])).values()].slice(0, 3);

function toHit(r: NomRow): GeoHit | null {
  const lat = Number(r.lat), lon = Number(r.lon);
  if (!r.display_name || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const a = r.address ?? {};
  return { displayName: r.display_name, district: a.city_district ?? a.district ?? a.suburb ?? a.county, lat, lon };
}

export function streetGeocoder(opts: { fetchFn?: typeof fetch; base?: string; streets?: () => Street[]; houses?: () => Houses } = {}): Geocoder {
  const fetchFn = opts.fetchFn ?? fetch;
  const base = opts.base ?? "https://nominatim.openstreetmap.org";
  const streets = opts.streets ?? (() => loadStreets());
  const houses = opts.houses ?? (() => loadHouses());
  const cache = new Map<string, GeoHit | null>();

  // Nominatim разрешает не больше запроса в секунду: очередь с шагом 1,05 с на весь процесс.
  async function search(params: Record<string, string>): Promise<NomRow[]> {
    const turn = (g.__nuqtaNomQueue ?? Promise.resolve()).then(() => new Promise<void>((r) => setTimeout(r, 1050)));
    const mine = g.__nuqtaNomQueue ?? Promise.resolve();
    g.__nuqtaNomQueue = turn;
    await mine;
    const q = new URLSearchParams({ format: "jsonv2", addressdetails: "1", limit: "5", countrycodes: "uz", viewbox: TASHKENT_BOX, bounded: "1", ...params });
    const res = await fetchFn(`${base}/search?${q}`, { headers: { "user-agent": "nuqta-hackathon/0.1" }, signal: AbortSignal.timeout(5000) });
    return res.ok ? ((await res.json()) as NomRow[]) : [];
  }

  async function resolve(query: string): Promise<GeoHit | null> {
    const place = knownLandmark(query);
    if (place) return { displayName: place.ru, district: place.district, lat: place.lat, lon: place.lon };
    const p = parseAddress(query);
    if (LANDMARK_RE.test(query)) {
      // Ориентир или квартал — подобрать «похожую улицу» тут хуже, чем честно переспросить.
      const rows = await search({ q: query });
      if (rows[0]) return toHit(rows[0]);
      // Фраза целиком не нашлась («в районе метро ойбек»): сам ориентир, сначала по-узбекски, как подписан в OSM.
      const phrase = landmarkPhrase(query);
      if (!phrase) return null;
      for (const q of landmarkQueries(phrase).filter((x) => x !== query.trim())) {
        const again = await search({ q });
        if (again[0]) return toHit(again[0]);
      }
      return null;
    }
    const matches = matchStreets(streets(), p, 5);
    if (matches.length === 0) {
      // Не улица (ориентир, «ТЦ Чиланзар») — пусть Nominatim попробует как есть.
      const rows = await search({ q: query });
      return rows[0] ? toHit(rows[0]) : null;
    }
    const near = matches.filter((m) => matches[0]!.score - m.score <= 0.12);

    const house = p.house ? houseKey(p.house) : null;
    if (house) {
      const H = houses();
      const at = (m: StreetMatch) => (H[m.street.name] ?? []).find((h) => houseKey(h[0]) === house);
      // 1) Дом на одной из близких улиц — она и правильная.
      for (const m of near.filter((x) => near[0]!.score - x.score <= 0.03)) {
        const h = at(m);
        if (h) return { displayName: `${m.street.name}, ${h[0]}`, lat: h[1], lon: h[2] };
      }
      // 2) Номер переулка не указан или не тот («катарта 38а», «32-я Катартал»): ищем дом на всех улицах
      //    с тем же названием — «Qatortol», «Qatortol 1-…», «Qatortol 2-…». Один такой дом — берём, несколько — спросим.
      const cores = new Set(near[0]!.street.keys.filter((k) => !k.old).map((k) => k.core));
      const siblings = streets().filter((st) => st.keys.some((k) => !k.old && cores.has(k.core)));
      // «ул. Катартал, 12» — сама улица, а не её проезды «Qatortol 2-chi o'tish yo'li, 12» (QA 20.12, M3):
      // названа именно улица (без номера проезда) — дом на ней, ближайший номер или середина улицы.
      const main = MAIN_WORD_RE.test(query) && p.lane === null && p.kind === "main"
        ? [...near.map((m) => m.street), ...siblings].find((st) => st.keys.some((k) => !k.old && cores.has(k.core) && k.kind === "main" && k.lane === null))
        : undefined;
      if (main) return onStreet(main, p.house!, house, houses());
      const found = siblings.flatMap((st) => (H[st.name] ?? []).filter((h) => houseKey(h[0]) === house).map((h) => ({ st, h })));
      const uniq = [...new Map(found.map((f) => [f.st.name, f])).values()];
      if (uniq.length === 1) return { displayName: `${uniq[0]!.st.name}, ${uniq[0]!.h[0]}`, lat: uniq[0]!.h[1], lon: uniq[0]!.h[2] };
      if (uniq.length > 1) return { displayName: "", options: distinct(uniq.map((f) => `${f.st.name}, ${f.h[0]}`)) };
      // 3) Такого номера в OSM нет — ближайший по номеру дом на этой улице.
      if (isClear(near)) {
        const m = near[0]!, n = parseInt(house, 10);
        const list = (H[m.street.name] ?? []).map((h) => ({ h, d: Math.abs(parseInt(h[0], 10) - n) })).filter((x) => Number.isFinite(x.d));
        const best = list.sort((x, y) => x.d - y.d)[0];
        if (best && best.d <= 10) return { displayName: `${m.street.name}, ${p.house}`, lat: best.h[1], lon: best.h[2], approx: true };
      }
    }
    // «улица Катартал» без дома — сама улица, а не выбор из проездов.
    if (MAIN_WORD_RE.test(query) && p.lane === null && p.kind === "main") {
      const main = near.find((m) => m.street.keys.some((k) => !k.old && k.kind === "main" && k.lane === null));
      if (main) return { displayName: main.street.name, lat: main.street.lat, lon: main.street.lon, approx: true };
    }
    // 4) Дома нет в OSM, но улица ясна — середина улицы, честно помеченная как примерная.
    if (isClear(near)) {
      const m = near[0]!;
      return { displayName: [m.street.name, p.house].filter(Boolean).join(", "), lat: m.street.lat, lon: m.street.lon, approx: true };
    }
    // 5) Несколько похожих улиц — спросим, какая.
    return { displayName: "", options: distinct(near.map((m) => [m.street.name, p.house].filter(Boolean).join(", "))) };
  }

  return async (query) => {
    const key = query.trim().toLowerCase();
    if (cache.has(key)) return cache.get(key)!;
    const hit = await resolve(query);
    if (cache.size > 500) cache.clear();
    cache.set(key, hit);
    return hit;
  };
}

export type Suggestion = { label: string; district?: string; lat: number; lon: number };

/** Район точки по гриду 500 м (канонический, как в API мест: «Chilonzor»). Нет данных — undefined. */
function gridDistrict(lat: number, lon: number): string | undefined {
  try {
    return cellAt(loadWorld(), lat, lon)?.district || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Подсказки под полем адреса — из справочника, без внешних запросов: улица (и дом, если он есть в OSM) + район точки,
 * чтобы человек видел, если улица нашлась не в том районе (QA 20.12: «Бунёдкор 5» → Бектемир). Запрос кириллицей —
 * название кириллицей, где оно есть в OSM.
 */
export function streetSuggest(opts: { streets?: () => Street[]; houses?: () => Houses; districtOf?: (lat: number, lon: number) => string | undefined } = {}) {
  const streets = opts.streets ?? (() => loadStreets());
  const houses = opts.houses ?? (() => loadHouses());
  const districtOf = opts.districtOf ?? gridDistrict;
  return async (query: string): Promise<Suggestion[]> => {
    const p = parseAddress(query);
    const house = p.house ? houseKey(p.house) : null;
    const cyrQuery = /[а-яёўқғҳ]/i.test(query);
    const seen = new Set<string>();
    const out: Suggestion[] = [];
    const place = knownLandmark(query);
    if (place) {
      const label = cyrQuery ? place.ru : place.uz;
      seen.add(label);
      out.push({ label, district: place.district, lat: place.lat, lon: place.lon });
    }
    for (const m of matchStreets(streets(), p, 6)) {
      const h = house ? (houses()[m.street.name] ?? []).find((x) => houseKey(x[0]) === house) : undefined;
      const name = cyrQuery && m.street.cyr ? m.street.cyr : m.street.name;
      const label = h ? `${name}, ${h[0]}` : name;
      if (seen.has(label)) continue;
      seen.add(label);
      const [lat, lon] = h ? [h[1], h[2]] : [m.street.lat, m.street.lon];
      const district = districtOf(lat, lon);
      out.push({ label, ...(district ? { district } : {}), lat, lon });
      if (out.length === 3) break;
    }
    return out;
  };
}

/** Ближайший дом к точке (геопозиция телефона) — подпись «улица, дом»; дальше 150 м — только улица не подбирается, null. */
export function nearestHouse(lat: number, lon: number, opts: { houses?: () => Houses; maxM?: number } = {}): Suggestion | null {
  const houses = (opts.houses ?? (() => loadHouses()))();
  const maxM = opts.maxM ?? 150;
  const kx = 111_320 * Math.cos((lat * Math.PI) / 180);
  let best: Suggestion | null = null;
  let bestD = maxM * maxM;
  for (const [street, list] of Object.entries(houses)) {
    for (const [h, la, lo] of list) {
      const dy = (la - lat) * 111_320, dx = (lo - lon) * kx;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = { label: `${street}, ${h}`, lat: la, lon: lo }; }
    }
  }
  return best;
}
