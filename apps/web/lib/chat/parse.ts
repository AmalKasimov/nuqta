// parse_request: текст → ParsedField[] + Question[]. Правила + словарь; координаты не выдумываем:
// «рядом с X» уходит в геокодер (Nominatim), не нашёл — вопрос с вариантами.
import type { Format, Lang, ParsedField, ParseRequestResponse, Question } from "@nuqta/contracts";
import {
  DINE_IN_RE, DISTRICTS, FORMAT_WORDS, HOURS_RE, MONEY_RE, NEAR_RE, RENT_WORDS, ROUND_CLOCK, TAKEAWAY_RE,
} from "./prompts/lexicon";
import { STRINGS, t } from "./prompts/strings";
import { USD_RATE_UZS } from "@nuqta/measure";
import { normApostrophes } from "./text";

export type { GeoHit, Geocoder } from "@/lib/geo/geocode";
import type { Geocoder } from "@/lib/geo/geocode";

const FORMATS = Object.keys(FORMAT_WORDS) as Format[];

function detectFormat(text: string): Format | undefined {
  return FORMATS.find((f) => FORMAT_WORDS[f].test(text));
}

export function detectDistricts(text: string): string[] {
  return DISTRICTS.filter((d) => d.re.test(text)).map((d) => d.name);
}

function toNumber(raw: string, suffix?: string): number {
  const n = Number(raw.replace(/[\s ,]/g, ""));
  return suffix ? n * 1000 : n;
}

/** Валюта — сумы: «8 000 000 сум», «8 млн so'm». */
// «8 mln so'mgacha», «8 million so'm», «8 миллионов сум»: множитель любым словом, хвост «gacha/dan» после валюты (QA 20.12).
const UZS_MULT = "млн|миллион\\p{L}*|million\\p{L}*|mln|тыс\\.?|тысяч\\p{L}*|ming";
const UZS_CUR = "(?:сум|сўм|so'm|som|sum|uzs)(?:gacha|dan|ga)?(?![\\p{L}])";
export const UZS_RE = new RegExp(`\\d\\s*(?:${UZS_MULT})?\\s*${UZS_CUR}`, "iu");
const UZS_AMOUNT_RE = new RegExp(`(\\d{1,3}(?:[\\s\u00a0]\\d{3})+|\\d+(?:[.,]\\d+)?)\\s*(${UZS_MULT})?\\s*${UZS_CUR}`, "giu");

/** Суммы в долларах: делим на «аренда» (слово рядом слева) и бюджет. Сумы переводим в доллары по курсу с датой (@nuqta/measure). */
export function detectMoney(text: string): { budget?: number; rent?: number } {
  const out: { budget?: number; rent?: number } = {};
  const put = (value: number, at: number) => {
    if (!Number.isFinite(value) || value <= 0) return;
    const before = text.slice(Math.max(0, at - 25), at);
    if (RENT_WORDS.test(before)) out.rent ??= value;
    else out.budget ??= value;
  };
  for (const m of text.matchAll(MONEY_RE)) put(toNumber(m[1] ?? m[3] ?? "", m[2] ?? m[4]), m.index ?? 0);
  for (const m of text.matchAll(UZS_AMOUNT_RE)) {
    const raw = Number(m[1]!.replace(/[\s ]/g, "").replace(",", "."));
    const mult = !m[2] ? 1 : /^(тыс|ming)/iu.test(m[2]) ? 1_000 : 1_000_000;
    put(Math.round((raw * mult) / USD_RATE_UZS), m.index ?? 0);
  }
  return out;
}

function detectHours(text: string): string | undefined {
  if (ROUND_CLOCK.test(text)) return "00:00-24:00";
  const m = HOURS_RE.exec(text);
  if (m?.[1] && m[2]) return `${m[1].padStart(2, "0")}:00-${m[2].padStart(2, "0")}:00`;
  return undefined;
}

function field(key: ParsedField["key"], value: ParsedField["value"]): ParsedField {
  return { key, value, origin: "from_text", confirmed: false };
}

export function formatQuestion(lang: Lang): Question {
  return {
    key: "format",
    text: t(lang, "questionFormat"),
    options: FORMATS.map((f) => ({ label: STRINGS[lang].formats[f], value: f })),
  };
}

export function districtQuestion(lang: Lang, geo = false): Question {
  return {
    key: "districts",
    text: t(lang, geo ? "questionDistrictGeo" : "questionDistrict"),
    options: DISTRICTS.slice(0, 6).map((d) => ({ label: d.name, value: d.name })),
  };
}

export async function parseRequest(rawText: string, lang: Lang = "ru", geocode?: Geocoder): Promise<ParseRequestResponse> {
  const text = normApostrophes(rawText);
  const fields: ParsedField[] = [];
  const missing: Question[] = [];

  const format = detectFormat(text);
  if (format) fields.push(field("format", format));
  else missing.push(formatQuestion(lang));

  let districts = detectDistricts(text);
  let geoFailed = false;
  if (districts.length === 0) {
    const near = NEAR_RE.exec(text)?.[1]?.trim();
    if (near && geocode) {
      const hit = await geocode(near).catch(() => null);
      const byName = hit?.district ? detectDistricts(hit.district) : [];
      if (byName.length) districts = byName;
      else geoFailed = true;
    }
  }
  if (districts.length) fields.push(field("districts", districts));
  else missing.push(districtQuestion(lang, geoFailed));

  const { budget, rent } = detectMoney(text);
  if (budget !== undefined) fields.push(field("budget_usd", budget));
  if (rent !== undefined) fields.push(field("rent_max_usd", rent));
  const hours = detectHours(text);
  if (hours) fields.push(field("hours", hours));
  if (TAKEAWAY_RE.test(text)) fields.push(field("seating", "takeaway"));
  else if (DINE_IN_RE.test(text)) fields.push(field("seating", "dine_in"));

  return { fields, missing };
}

/** Nominatim: только Узбекистан, без выдумывания: нет результата — null. */
/** Подсказки адреса (S2): до 3 вариантов в Ташкенте с районом. Nominatim — не чаще 1 запроса/с: фронт ждёт паузу ввода, сервер кэширует. */
export type GeoSuggest = (query: string) => Promise<{ label: string; district?: string; lat: number; lon: number }[]>;
export function nominatimSuggest(fetchFn: typeof fetch = fetch, base = "https://nominatim.openstreetmap.org"): GeoSuggest {
  const cache = new Map<string, Awaited<ReturnType<GeoSuggest>>>();
  return async (query) => {
    const q = query.trim().toLowerCase();
    const hit = cache.get(q);
    if (hit) return hit;
    const url = `${base}/search?format=jsonv2&addressdetails=1&limit=3&countrycodes=uz&${TASHKENT_BOX}&q=${encodeURIComponent(addressVariants(query)[1] ?? query)}`;
    const res = await fetchFn(url, { headers: { "user-agent": "nuqta-hackathon/0.1" }, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return [];
    const rows = (await res.json()) as { display_name?: string; lat?: string; lon?: string; address?: Record<string, string> }[];
    const out = rows.flatMap((r) => {
      const lat = Number(r.lat), lon = Number(r.lon);
      if (!r.display_name || !Number.isFinite(lat) || !Number.isFinite(lon)) return [];
      const a = r.address ?? {};
      const street = [a.road, a.house_number].filter(Boolean).join(", ");
      const district = a.city_district ?? a.suburb ?? a.county;
      return [{ label: street || r.display_name.split(",").slice(0, 2).join(",").trim(), ...(district ? { district } : {}), lat, lon }];
    }).slice(0, 3);
    if (cache.size > 500) cache.clear();
    cache.set(q, out);
    return out;
  };
}

const TASHKENT_BOX = "viewbox=69.1,41.42,69.45,41.18&bounded=1";

/**
 * Варианты запроса для Nominatim: как написал человек, затем без «улица»/«ул.», с номером переулка впереди
 * («2-я улица Катартал» → «2 Катартал»), с буквой дома слитно («38 а» → «38а») и, наконец, без буквы.
 */
export function addressVariants(query: string): string[] {
  const base = query.replace(/\s+/g, " ").trim();
  const n = base
    .replace(/(^|[\s,])(улица|ул\.?|проспект|пр-т|переулок|пер\.?|кўчаси|ko[ʻ'’]?chasi|street|st\.?)(?=[\s,]|$)/giu, "$1")
    .replace(/(\d+)\s*-?\s*(?:я|й|ая|ый|ий|ой)(?=\s)/giu, "$1")
    .replace(/(\d+)\s+([а-яa-z])(?=\s*$|\s*,)/giu, "$1$2")
    .replace(/[\s,]+/g, " ").trim();
  const noLetter = n.replace(/(\d+)[а-яa-z](?=\s*$)/iu, "$1");
  const noPrefix = n.replace(/^\d+\s+(?=\D)/u, "");
  return [...new Set([base, n, noPrefix, noLetter, noLetter.replace(/^\d+\s+(?=\D)/u, "")])].filter(Boolean);
}

export function nominatimGeocoder(fetchFn: typeof fetch = fetch, base = "https://nominatim.openstreetmap.org"): Geocoder {
  return async (query) => {
    for (const q of addressVariants(query).slice(0, 3)) {
      const url = `${base}/search?format=jsonv2&addressdetails=1&limit=1&countrycodes=uz&${TASHKENT_BOX}&q=${encodeURIComponent(q)}`;
      const res = await fetchFn(url, { headers: { "user-agent": "nuqta-hackathon/0.1" }, signal: AbortSignal.timeout(5000) });
      if (!res.ok) return null;
      const rows = (await res.json()) as { display_name?: string; lat?: string; lon?: string; address?: Record<string, string> }[];
      const row = rows[0];
      if (!row?.display_name) continue;
      const a = row.address ?? {};
      const lat = Number(row.lat), lon = Number(row.lon);
      return {
        displayName: row.display_name, district: a.city_district ?? a.suburb ?? a.county,
        ...(Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : {}),
      };
    }
    return null;
  };
}
