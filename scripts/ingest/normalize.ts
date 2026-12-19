// Чистые нормализаторы: сырьё источника → типизированные строки (без I/O, под тесты). docs/07 §A.
import { inTashkent } from "./lib";

export const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length === 0 ? NaN : s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** Канонический район по произвольному написанию (латиница egov/SIAT, кириллица OLX). */
const DISTRICT_STEMS: [RegExp, string][] = [
  [/chilonzor|чиланзар/i, "Chilonzor"],
  [/olmazor|алмазар/i, "Olmazor"],
  [/uchtepa|учтепа|учтепин/i, "Uchtepa"],
  [/yakkasaroy|яккасарай/i, "Yakkasaroy"],
  [/yunusobod|юнусабад/i, "Yunusobod"],
  [/yashnobod|яшнабад/i, "Yashnobod"],
  [/mirobod|мирабад/i, "Mirobod"],
  [/ulug.?bek|улугбек|улугбек/i, "Mirzo Ulugbek"],
  [/shayxontoxur|shayhontohur|шайхантахур/i, "Shayhontohur"],
  [/sergeli|sirg.?ali|сергел/i, "Sergeli"],
  [/bektemir|бектемир/i, "Bektemir"],
  [/yangihayot|янгихает|янгиха/i, "Yangihayot"],
];
export function canonicalDistrict(name: string | null | undefined): string | null {
  if (!name) return null;
  for (const [re, canon] of DISTRICT_STEMS) if (re.test(name)) return canon;
  return null;
}

// ---------- egov (A5–A7) ----------
export type GeoPoint = { lat: number; lon: number };
const UZ = { minLat: 37, maxLat: 46, minLon: 55, maxLon: 74 };
const inUz = (lat: number, lon: number): boolean => lat >= UZ.minLat && lat <= UZ.maxLat && lon >= UZ.minLon && lon <= UZ.maxLon;

/** lat/lon у egov-детсадов перепутаны (docs/07 A7): если в Узбекистан попадает только перестановка — меняем. */
export function fixSwapped(lat: number, lon: number): { lat: number; lon: number; swapped: boolean } | null {
  if (inUz(lat, lon)) return { lat, lon, swapped: false };
  if (inUz(lon, lat)) return { lat: lon, lon: lat, swapped: true };
  return null;
}

export type MvdCamera = GeoPoint & { kind: string; address: string; district: string | null };
export type Atm = GeoPoint & { id: string; bank: string; address: string; district: string | null };
export type Kindergarten = GeoPoint & { id: string; name: string; kind: string; address: string; swappedFixed: boolean };

/** «Toshkent shahri» (банкоматы) / «Toshkent shahar / город Ташкент» (камеры); область «Toshkent viloyati» — не город. */
const isTashkentCity = (viloyat: string | undefined): boolean => /^toshkent shah(ar|ri)/i.test(viloyat ?? "");

const parseRows = (raw: string): Record<string, string>[] => {
  const j = JSON.parse(raw) as unknown;
  if (!Array.isArray(j)) throw new Error("egov: ожидался JSON-массив");
  return j as Record<string, string>[];
};
const dedupe = <T>(rows: T[], key: (r: T) => string): { rows: T[]; dropped: number } => {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const r of rows) {
    const k = key(r);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(r);
    }
  }
  return { rows: out, dropped: rows.length - out.length };
};
const checkCount = (label: string, n: number, expected: number, warnings: string[]): void => {
  if (Math.abs(n - expected) / expected > 0.2) warnings.push(`${label}: ${n} строк в Ташкенте, ожидалось ~${expected} (docs/07)`);
};

export function normalizeMvdCameras(raw: string): { rows: MvdCamera[]; warnings: string[] } {
  const warnings: string[] = [];
  const all = parseRows(raw);
  let outside = 0;
  const pts: MvdCamera[] = [];
  for (const r of all) {
    const lat = Number(r.Kenglik);
    const lon = Number(r.Uzunlik);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue; // строка-заголовок
    if (!isTashkentCity(r.Viloyat)) continue;
    if (!inTashkent(lat, lon)) {
      outside++;
      continue;
    }
    pts.push({ lat, lon, kind: r.Turi ?? "", address: r.Joylashganjoyi ?? "", district: canonicalDistrict(r.Tuman) });
  }
  const d = dedupe(pts, (p) => `${p.lat},${p.lon},${p.kind}`);
  if (d.dropped) warnings.push(`камеры: удалено дублей ${d.dropped}`);
  checkCount("камеры МВД", d.rows.length, 833, warnings);
  if (outside) warnings.push(`камеры: ${outside} точек города с координатами вне bbox отброшено`);
  return { rows: d.rows, warnings };
}

export function normalizeAtms(raw: string): { rows: Atm[]; warnings: string[] } {
  const warnings: string[] = [];
  const pts: Atm[] = [];
  for (const r of parseRows(raw)) {
    const lat = Number(r.latitude);
    const lon = Number(r.longitude);
    if (!isTashkentCity(r.Viloyat) || !Number.isFinite(lat) || !Number.isFinite(lon) || !inTashkent(lat, lon)) continue;
    pts.push({ id: r.ID ?? "", bank: r.Bank ?? "", address: r.Joylashuvi ?? "", district: canonicalDistrict(r.Tumanshahar) ?? canonicalDistrict(r.Joylashuvi), lat, lon });
  }
  const d = dedupe(pts, (p) => p.id || `${p.lat},${p.lon},${p.bank}`);
  if (d.dropped) warnings.push(`банкоматы: удалено дублей ${d.dropped}`);
  checkCount("банкоматы", d.rows.length, 2443, warnings);
  return { rows: d.rows, warnings };
}

export function normalizeKindergartens(raw: string): { rows: Kindergarten[]; warnings: string[] } {
  const warnings: string[] = [];
  const pts: Kindergarten[] = [];
  let swapped = 0;
  for (const r of parseRows(raw)) {
    const fixed = fixSwapped(Number(r.latitude), Number(r.longitude));
    if (!fixed || !inTashkent(fixed.lat, fixed.lon)) continue;
    if (fixed.swapped) swapped++;
    pts.push({ id: r.ID ?? "", name: r.Nomi ?? "", kind: r.Turi ?? "", address: r.Manzili ?? "", lat: fixed.lat, lon: fixed.lon, swappedFixed: fixed.swapped });
  }
  const d = dedupe(pts, (p) => p.id || `${p.lat},${p.lon}`);
  warnings.push(`детсады: lat/lon исправлены у ${swapped} из ${d.rows.length} точек (egov перепутал)`);
  checkCount("детсады", d.rows.length, 649, warnings);
  return { rows: d.rows, warnings };
}

// ---------- SIAT (A1, A3) ----------
export type SiatRow = { tableId: string; code: string; name: string; district: string | null; dims: Record<string, string>; values: Record<string, number> };

/** Ответ `/sdmx/<id>/table/download/?download_format=json` — ссылка на файл; сам файл: [{metadata, data:[{Code, Klassifikator_en, "2025": n, …}]}]. */
export function siatFileUrl(downloadMeta: string): string {
  const j = JSON.parse(downloadMeta) as { file?: string };
  if (!j.file) throw new Error("SIAT: в ответе нет поля file");
  return j.file;
}
/** Ташкент в СОАТО = 1726…; строки районов — коды длиннее 4 знаков. */
export function normalizeSiat(tableId: string, raw: string): { rows: SiatRow[]; warnings: string[] } {
  if (raw.startsWith("district,")) return normalizeDistrictsCsv(tableId, raw);
  const j = JSON.parse(raw) as { data?: Record<string, unknown>[] }[];
  const data = j[0]?.data ?? [];
  const hasTashkent = data.some((r) => String(r.Code ?? "").startsWith("1726"));
  const rows: SiatRow[] = [];
  for (const r of data) {
    const code = String(r.Code ?? "");
    if (hasTashkent && !code.startsWith("1726")) continue;
    const values: Record<string, number> = {};
    const dims: Record<string, string> = {};
    for (const [k, v] of Object.entries(r)) {
      if (/^\d{4}(Q\d)?$/.test(k) && typeof v === "number") values[k] = v;
      else if (!/^(Code|Klassifikator.*)$/.test(k)) dims[k] = String(v);
    }
    const name = String(r.Klassifikator_en ?? r.Klassifikator ?? "");
    rows.push({ tableId, code, name, district: canonicalDistrict(name) ?? canonicalDistrict(String(r.Klassifikator ?? "")), values, dims });
  }
  const warnings: string[] = [];
  if (rows.length === 0) warnings.push(`SIAT ${tableId}: таблица пуста — формат изменился?`);
  else if (!hasTashkent) warnings.push(`SIAT ${tableId}: нет разреза по районам Ташкента (код 1726…), сохранена вся таблица как есть (республика / виды деятельности)`);
  return { rows, warnings };
}

/** Фолбэк SIAT: готовая сводка data/districts_tashkent.csv (район → числовые колонки). */
function normalizeDistrictsCsv(tableId: string, csv: string): { rows: SiatRow[]; warnings: string[] } {
  const [head, ...lines] = csv.split(/\r?\n/).filter(Boolean);
  const cols = (head ?? "").split(",");
  const rows = lines.map((l) => {
    const v = l.split(",");
    const values: Record<string, number> = {};
    cols.forEach((c, i) => {
      if (i > 0 && v[i] !== undefined && v[i] !== "" && Number.isFinite(Number(v[i]))) values[c] = Number(v[i]);
    });
    return { tableId, code: "", name: v[0] ?? "", district: canonicalDistrict(v[0]) ?? v[0] ?? null, dims: {}, values };
  });
  return { rows, warnings: [`SIAT ${tableId}: данные из сводки data/districts_tashkent.csv, не из онлайн-таблицы`] };
}

// ---------- OLX (A17, A18) ----------
export type OlxPriceParam = { value?: number; currency?: string; converted_value?: number | null; converted_currency?: string | null };
export type OlxOffer = {
  id: number | string;
  url?: string;
  title?: string;
  created_time?: string;
  params?: { key: string; value: Record<string, unknown> }[];
  map?: { lat?: number; lon?: number };
  location?: { district?: { name?: string } };
};
export type RentListing = { id: string; url: string; title: string; district: string | null; priceUsd: number; areaM2: number | null; usdPerM2: number | null; lat: number | null; lon: number | null; createdAt: string };
export type HousingPrice = { id: string; district: string | null; priceUsd: number; areaM2: number; usdPerM2: number };

const param = (o: OlxOffer, key: string): Record<string, unknown> | undefined => o.params?.find((p) => p.key === key)?.value;

/** Цена в USD. UZS — по курсу ЦБ; «у.е.» (UYE) уже в долларах, а converted_value даёт неявный курс. */
export function olxPriceUsd(o: OlxOffer, uzsPerUsd: number): number | null {
  const p = param(o, "price") as OlxPriceParam | undefined;
  if (!p || typeof p.value !== "number") return null;
  if (p.currency === "UZS") return p.value / uzsPerUsd;
  if (p.currency === "USD" || p.currency === "UYE") return p.value;
  return null;
}
/** Медиана неявных курсов из объявлений в у.е. (converted_value / value) — запасной курс, если ЦБ недоступен. */
export function impliedRate(offers: OlxOffer[]): number | null {
  const rs = offers.flatMap((o) => {
    const p = param(o, "price") as OlxPriceParam | undefined;
    return p && p.currency === "UYE" && p.value && p.converted_value ? [p.converted_value / p.value] : [];
  });
  return rs.length ? median(rs) : null;
}
const areaOf = (o: OlxOffer): number | null => {
  const a = Number((param(o, "total_area") as { key?: string } | undefined)?.key);
  return Number.isFinite(a) && a > 0 ? a : null;
};

export function parseOlxPages(pages: string[]): OlxOffer[] {
  const seen = new Map<string, OlxOffer>();
  for (const p of pages) for (const o of (JSON.parse(p) as { data?: OlxOffer[] }).data ?? []) seen.set(String(o.id), o);
  return [...seen.values()];
}

export function normalizeRent(offers: OlxOffer[], uzsPerUsd: number): { rows: RentListing[]; warnings: string[] } {
  const warnings: string[] = [];
  let noPrice = 0;
  let outside = 0;
  const rows: RentListing[] = [];
  for (const o of offers) {
    const price = olxPriceUsd(o, uzsPerUsd);
    if (price === null || price <= 0) {
      noPrice++;
      continue;
    }
    const lat = o.map?.lat ?? null;
    const lon = o.map?.lon ?? null;
    if (lat !== null && lon !== null && !inTashkent(lat, lon)) {
      outside++;
      continue;
    }
    const area = areaOf(o);
    rows.push({ id: String(o.id), url: o.url ?? "", title: o.title ?? "", district: canonicalDistrict(o.location?.district?.name), priceUsd: Math.round(price), areaM2: area, usdPerM2: area ? Math.round((price / area) * 100) / 100 : null, lat, lon, createdAt: o.created_time ?? "" });
  }
  if (noPrice) warnings.push(`OLX аренда: ${noPrice} объявлений без цены отброшено`);
  if (outside) warnings.push(`OLX аренда: ${outside} объявлений вне Ташкента (координаты приблизительные) отброшено`);
  warnings.push("OLX: координаты приблизительные (radius в ответе), курс UZS/USD — ЦБ на дату загрузки");
  return { rows, warnings };
}

export function normalizeHousing(offers: OlxOffer[], uzsPerUsd: number): { rows: HousingPrice[]; warnings: string[] } {
  const rows: HousingPrice[] = [];
  for (const o of offers) {
    const price = olxPriceUsd(o, uzsPerUsd);
    const area = areaOf(o);
    if (price === null || !area || price <= 0) continue;
    const usdPerM2 = price / area;
    if (usdPerM2 < 200 || usdPerM2 > 6000) continue; // выбросы (опечатки в цене / площади)
    rows.push({ id: String(o.id), district: canonicalDistrict(o.location?.district?.name), priceUsd: Math.round(price), areaM2: area, usdPerM2: Math.round(usdPerM2) });
  }
  return { rows, warnings: ["OLX жильё: категория 13 — цены продажи; выбросы вне $200–6000/м² отброшены"] };
}

export type DistrictHousing = { district: string; medianUsdPerM2: number; listings: number };
export function housingByDistrict(rows: HousingPrice[]): DistrictHousing[] {
  const by = new Map<string, number[]>();
  for (const r of rows) if (r.district) by.set(r.district, [...(by.get(r.district) ?? []), r.usdPerM2]);
  return [...by.entries()].map(([district, xs]) => ({ district, medianUsdPerM2: Math.round(median(xs)), listings: xs.length })).sort((a, b) => a.district.localeCompare(b.district));
}

// ---------- Open-Meteo (A19) ----------
export type WeatherHour = { ts: string; temperatureC: number | null; precipitationMm: number | null };
export function normalizeWeather(raw: string): { rows: WeatherHour[]; warnings: string[] } {
  const j = JSON.parse(raw) as { hourly?: { time: string[]; temperature_2m: (number | null)[]; precipitation: (number | null)[] } };
  const h = j.hourly;
  if (!h) throw new Error("Open-Meteo: нет hourly");
  const rows = h.time.map((ts, i) => ({ ts, temperatureC: h.temperature_2m[i] ?? null, precipitationMm: h.precipitation[i] ?? null }));
  const missing = rows.filter((r) => r.temperatureC === null).length;
  return { rows, warnings: missing ? [`погода: ${missing} часов без температуры (архив отстаёт на ~5 дней)`] : [] };
}

// ---------- Overture places (A11) ----------
export type Poi = { id: string; name: string; cat: string; tax: string; status: string; conf: number | null; lon: number; lat: number };
export function normalizeOverturePlaces(csv: string): { rows: Poi[]; warnings: string[] } {
  const lines = csv.split(/\r?\n/).filter(Boolean);
  const split = (line: string): string[] => {
    const out: string[] = [];
    let cur = "";
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (q) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === ",") { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const head = split(lines[0] ?? "");
  const idx = (k: string): number => head.indexOf(k);
  const [iId, iName, iCat, iTax, iSt, iConf, iLon, iLat] = ["id", "name", "cat", "tax", "status", "conf", "lon", "lat"].map(idx) as [number, number, number, number, number, number, number, number];
  const rows: Poi[] = [];
  let bad = 0;
  for (const l of lines.slice(1)) {
    const v = split(l);
    const lat = Number(v[iLat]);
    const lon = Number(v[iLon]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !inTashkent(lat, lon)) {
      bad++;
      continue;
    }
    rows.push({ id: v[iId] ?? "", name: v[iName] ?? "", cat: v[iCat] ?? "", tax: v[iTax] ?? "", status: v[iSt] ?? "", conf: v[iConf] ? Number(v[iConf]) : null, lon, lat });
  }
  const warnings = [`Overture places: загрузка из data/overture_places_tashkent_all.csv (релиз 2026-12-16), онлайн-выгрузка S3 через DuckDB не запускалась`];
  if (bad) warnings.push(`Overture places: ${bad} строк вне bbox Ташкента отброшено`);
  return { rows, warnings };
}
