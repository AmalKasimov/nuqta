// Ориентир в свободном тексте (метро, рынок, ТЦ): чистая функция, без сети.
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
