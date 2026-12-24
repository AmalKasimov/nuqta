// Ориентир в свободном тексте (метро, рынок, ТЦ): чистая функция, без сети.
import { fold } from "./address";
import { METRO } from "./metro";
/** «в районе метро ойбек» → «метро ойбек»: сам ориентир без лишних слов вокруг, его Nominatim и находит. */
export const LANDMARK_PHRASE_RE = /(?:^|[\s,(])((?:метро|станци[яиюей]|ст\.\s*м\.|bekat|metro|тц|трц|рын(?:ок|ка|ке|ком|ку)|базар\p{L}*|bozor|бозор)\s+[\p{L}ʻ'’-]{3,}(?:\s+(?!и\s|или\s|до\s|за\s)[\p{L}ʻ'’-]{3,})?|[\p{L}ʻ'’-]{3,}\s+(?:metrosi|metro|bekati|bozori))/iu;

/** Падеж в именительный: «рынком Чорсу» → «рынок Чорсу», «станции метро Ойбек» → «метро Ойбек». */
const NOMINATIVE: [RegExp, string][] = [
  [/^станци\p{L}*\s+(метро\s)/iu, "$1"],
  [/^станци\p{L}*\s/iu, "станция "],
  [/^рын(?:ка|ке|ком|ку)\s/iu, "рынок "],
  [/^базар\p{L}+\s/iu, "базар "],
];

export function landmarkPhrase(text: string): string | undefined {
  const raw = LANDMARK_PHRASE_RE.exec(text)?.[1]?.trim();
  if (!raw) return undefined;
  const hit = NOMINATIVE.find(([re]) => re.test(raw));
  return hit ? raw.replace(hit[0], hit[1]) : raw;
}

const LAT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n",
  о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "'", ы: "i", ь: "",
  э: "e", ю: "yu", я: "ya", ў: "o'", қ: "q", ғ: "g'", ҳ: "h",
};
/** Кириллица → узбекская латиница (так подписаны объекты в OSM Ташкента): «ойбек» → «Oybek». */
export function toUzLatin(s: string): string {
  const t = [...s.toLowerCase()].map((ch) => LAT[ch] ?? ch).join("");
  return t.replace(/(^|\s)(\p{L})/gu, (_, sp: string, c: string) => sp + c.toUpperCase());
}

/** Запросы для Nominatim по ориентиру: как написано и по-узбекски («метро ойбек» → «Oybek metrosi»). */
export function landmarkQueries(phrase: string): string[] {
  const m = /^(метро|станция|рынок|базар|тц|трц)\s+(.+)$/iu.exec(phrase.trim());
  if (!m) return [phrase];
  const kind = m[1]!.toLowerCase(), name = toUzLatin(m[2]!);
  const uz = kind === "метро" || kind === "станция" ? `${name} metrosi` : kind === "рынок" || kind === "базар" ? `${name} bozori` : name;
  return [...new Set([uz, phrase])];
}

/**
 * Ориентиры, которые Nominatim по-русски не находит или находит латиницей («у Чорсу», «возле Tashkent City»):
 * своя короткая таблица с районом и точкой — название для ответа на языке чата (QA 20.12, M3).
 */
export type KnownLandmark = { ru: string; uz: string; en: string; district: string; lat: number; lon: number; re: RegExp };
export const KNOWN_LANDMARKS: KnownLandmark[] = [
  { ru: "рынок Чорсу", uz: "Chorsu bozori", en: "Chorsu market", district: "Shayhontohur", lat: 41.3264, lon: 69.2355, re: /(?<![\p{L}])(?:чорсу|chorsu)(?![\p{L}])/iu },
  { ru: "Tashkent City", uz: "Tashkent City", en: "Tashkent City", district: "Shayhontohur", lat: 41.3157, lon: 69.2487, re: /tashkent\s*city|ташкент[\s-]*сити|toshkent\s*siti/iu },
  { ru: "метро Ойбек", uz: "Oybek metrosi", en: "Oybek metro", district: "Mirobod", lat: 41.2994, lon: 69.2742, re: /(?:метро|станци\p{L}*|metro|bekat\p{L}*)\s+(?:ойбек|oybek)|(?:ойбек|oybek)\s+(?:metrosi|metro|bekati)/iu },
  // Точки — OSM (public/data/landmarks.json), район — по сетке 500 м, на которой стоит оценка.
  { ru: "Magic City", uz: "Magic City", en: "Magic City", district: "Chilonzor", lat: 41.303556, lon: 69.24522, re: /magic\s*city|м[эе]джик\s*сити/iu },
  { ru: "ТЦ Самарканд Дарваза", uz: "Samarqand Darvoza", en: "Samarqand Darvoza mall", district: "Shayhontohur", lat: 41.316271, lon: 69.230984, re: /самарканд\p{L}*\s+дарв[оа]з\p{L}*|samar[qk]and\s+darvo?a?z\p{L}*/iu },
  { ru: "Алайский рынок", uz: "Oloy bozori", en: "Oloy market", district: "Mirzo Ulugbek", lat: 41.318756, lon: 69.285067, re: /алайск\p{L}*\s+(?:рын\p{L}*|базар\p{L}*)|oloy\s+bozor\p{L}*/iu },
  { ru: "Паркентский рынок", uz: "Parkent bozori", en: "Parkent market", district: "Yashnobod", lat: 41.314579, lon: 69.322853, re: /паркентск\p{L}*\s+(?:рын\p{L}*|базар\p{L}*)|parkent\s+bozor\p{L}*/iu },
  { ru: "Фархадский рынок", uz: "Farhod bozori", en: "Farhod market", district: "Uchtepa", lat: 41.285274, lon: 69.18895, re: /фархадск\p{L}*\s+(?:рын\p{L}*|базар\p{L}*)|farhod\s+bozor\p{L}*/iu },
  { ru: "Куйлюкский рынок", uz: "Qo'yliq bozori", en: "Qo'yliq market", district: "Bektemir", lat: 41.235158, lon: 69.327077, re: /куйлюкск\p{L}*\s+(?:рын\p{L}*|базар\p{L}*)|qo'yliq\s+bozor\p{L}*/iu },
  { ru: "ТРЦ Next", uz: "Next savdo markazi", en: "Next mall", district: "Yakkasaroy", lat: 41.297687, lon: 69.249249, re: /(?:тц|трц|трк|mall)\s+(?:next|некст)|next\s+mall/iu },
  { ru: "ТРЦ Mega Planet", uz: "Mega Planet", en: "Mega Planet mall", district: "Yunusobod", lat: 41.367261, lon: 69.291055, re: /mega\s*planet|мега\s*планет\p{L}*/iu },
  { ru: "ТРЦ Riviera", uz: "Riviera savdo markazi", en: "Riviera mall", district: "Olmazor", lat: 41.339886, lon: 69.254215, re: /(?:тц|трц)\s+(?:riviera|ривьер\p{L}*)|riviera\s+mall/iu },
  { ru: "ТРЦ Compass", uz: "Compass savdo markazi", en: "Compass mall", district: "Mirobod", lat: 41.239043, lon: 69.328565, re: /(?:тц|трц)\s+(?:compass|компас\p{L}*)|compass\s+mall/iu },
  { ru: "Humo Arena", uz: "Humo Arena", en: "Humo Arena", district: "Chilonzor", lat: 41.307955, lon: 69.251927, re: /(?:humo|хумо)\s*(?:arena|арен\p{L}*)|арен\p{L}*\s+хумо/iu },
];
const METRO_BEFORE = "(?:ст\\.\\s*м\\.|(?:станци\\p{L}*\\s+)?метро|станци\\p{L}*|metro)";
const METRO_AFTER = "(?:metrosi\\p{L}*|metro\\p{L}*|bekati\\p{L}*)";
const WORDS = "([\\p{L}'-]{3,}(?:\\s+[\\p{L}'-]{2,}){0,2})";
const METRO_RU_RE = new RegExp(`(?<![\\p{L}])${METRO_BEFORE}\\s+${WORDS}`, "iu");
const METRO_UZ_RE = new RegExp(`${WORDS}\\s+${METRO_AFTER}(?![\\p{L}])`, "iu");
const STATIONS = METRO.map(([ru, uz, district, lat, lon]) => ({
  names: [fold(ru), fold(uz)],
  hit: { ru: `метро ${ru}`, uz: `${uz} metrosi`, en: `${uz} metro`, district, lat, lon } satisfies Omit<KnownLandmark, "re">,
}));

/** «возле метро Буюк Ипак Йули», «Chilonzor metrosi» → станция из нашего списка; самое длинное совпадение главнее. */
function metroIn(text: string): (Omit<KnownLandmark, "re"> & { phrase: string }) | undefined {
  const clean = text.replace(/[ʻʼ‘’`´]/g, "'");
  for (const [re, tail] of [[METRO_RU_RE, false], [METRO_UZ_RE, true]] as const) {
    const m = re.exec(clean);
    if (!m) continue;
    const words = m[1]!.split(/\s+/);
    for (let n = words.length; n > 0; n--) {
      // Название — сразу после «метро» (или сразу перед «metrosi»).
      const name = fold((tail ? words.slice(-n) : words.slice(0, n)).join(" "));
      const st = STATIONS.find((s) => s.names.includes(name));
      if (st) return { ...st.hit, phrase: m[0] };
    }
  }
  return undefined;
}
/** Улица с таким же словом («ул. Чорсу 5») — адрес, а не ориентир. */
const STREET_BEFORE_RE = /(?:ул\.?|улица|проспект|пр-т|переулок|ko'chasi|кўчаси)\s*$/iu;

export function knownLandmark(text: string): (Omit<KnownLandmark, "re"> & { phrase: string }) | undefined {
  const plain = text.replace(/[ʻʼ‘’`´]/g, "'");
  for (const l of KNOWN_LANDMARKS) {
    const m = l.re.exec(plain);
    if (m && !STREET_BEFORE_RE.test(text.slice(0, m.index))) return { ...l, phrase: m[0] };
  }
  return metroIn(text);
}
