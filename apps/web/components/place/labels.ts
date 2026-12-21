// Подписи места из API для экрана: одно написание района, грамматика ориентира, узбекский апостроф.
// Только вид строки — слова и числа остаются из API, подписи района берутся из словаря (messages).
import type { Locale } from "@nuqta/ui-kit";

type T = (key: string, params?: Record<string, string | number>) => string;

/** Канонические ключи районов (как в API и в словаре chat.district.*). */
export const DISTRICT_KEYS = [
  "Bektemir", "Chilonzor", "Mirobod", "Mirzo Ulugbek", "Olmazor", "Sergeli", "Shayhontohur",
  "Uchtepa", "Yakkasaroy", "Yashnobod", "Yangihayot", "Yunusobod", "Yangi Toshkent",
] as const;

/** Узбекские oʻ/gʻ и тутук: ' ‘ ’ ` → ʻ (как в словаре). */
export function uzApostrophe(s: string): string {
  return s.replace(/(?<=\p{L})['‘’`ʼ](?=\p{L})/gu, "ʻ");
}

/** Ориентир в именительном падеже после «у» → в кавычки: «у Частная клиника» → «у «Частная клиника»».
 *  Аббревиатуры и латиница («у ТЦ Integro», «у EVOS») не трогаем. */
export function fixNear(title: string): string {
  return title.replace(/(^|, )у ([А-ЯЁ][а-яё]+(?:[ -][^,]*)?)$/u, (_m, pre: string, lm: string) => `${pre}у «${lm.trim()}»`);
}

/** Жаргон и разнописания из API → простые слова из словаря (place.jargon.*: from → to), без учёта регистра первой буквы. */
const JARGON = ["pyatak", "strong", "weak", "word", "street"] as const;
export function plainWords(s: string, t: T): string {
  let out = s;
  for (const k of JARGON) {
    const from = t(`place.jargon.${k}.from`);
    const to = t(`place.jargon.${k}.to`);
    if (from.startsWith("place.jargon.") || !from) continue;
    const re = new RegExp(`(?<!\\p{L})${from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\p{L})`, "giu");
    out = out.replace(re, (m) => (m[0] === m[0]!.toLocaleUpperCase() ? to[0]!.toLocaleUpperCase() + to.slice(1) : to));
  }
  return out;
}

/** Дефис внутри имени («Yunus-obod», «Мирзо-Улугбек») не место для переноса: словосоединитель вокруг него (QA 20.12). */
export const keepHyphen = (s: string) => s.replace(/(?<=\p{L})-(?=\p{L})/gu, "\u2060-\u2060");

/** Заголовок места для экрана. */
export function placeTitle(title: string, locale: Locale, t?: T): string {
  const s = t ? plainWords(title, t) : title;
  return keepHyphen(locale === "uz" ? uzApostrophe(s) : locale === "en" ? s : fixNear(s));
}

/** «р-н» не рвётся переносом на «р-/н»: словосоединитель вокруг дефиса. */
export const keepRn = (s: string) => s.replace(/р-н/g, "р\u2060-\u2060н");

/** Строка района из API («р-н Чиланзар, Ташкент» / «Chilonzor tumani, Toshkent») → словарная («Чиланзарский р-н, Ташкент»). */
export function areaText(areaLine: string | null | undefined, t: T, locale: Locale): string | null {
  const out = areaRaw(areaLine, t, locale);
  return out && keepRn(out);
}

function areaRaw(areaLine: string | null | undefined, t: T, locale: Locale): string | null {
  if (!areaLine) return null;
  if (locale === "en") return areaLine; // API уже отдаёт «Chilanzar District, Tashkent»
  const s = locale === "uz" ? uzApostrophe(areaLine) : areaLine;
  const m = locale === "uz" ? /^(.+?) tumani(?:, (.+))?$/u.exec(s) : /^р-н (.+?)(?:, (.+))?$/u.exec(s);
  if (!m) return s;
  const short = m[1]!.trim();
  const key = DISTRICT_KEYS.find((k) => t(`chat.districtShort.${k}`) === short);
  if (!key) return s;
  const full = t(`chat.district.${key}`);
  if (full === `chat.district.${key}`) return s;
  return [full, m[2] ?? t("chat.city")].join(", ");
}

/** Заголовок объявления OLX для списка: первая часть до «|» (дальше обычно тот же текст на другом языке), без «Срочно», «!!!»,
 *  КАПСА и хвостовых знаков. Смысл не меняем — только вид. */
export function cleanListingTitle(raw: string): string {
  let s = raw.split("|").map((x) => x.trim()).find(Boolean) ?? raw;
  s = s.replace(/(^|\s)(срочно|srochno|tezda)[!.,:]*(?=\s|$)/giu, " ");
  s = s.replace(/!+/g, "").replace(/\s*([,.;:])(?=\S)/g, "$1 ").replace(/\s{2,}/g, " ").trim();
  s = s.replace(/[\s,.;:\-–—/]+$/u, "").replace(/^[\s,.;:\-–—/]+/u, "");
  // КАПС: слова из 4+ заглавных — строчными (аббревиатуры «ЖК», «ТЦ», «Ц1» остаются), предлог рядом с ними — тоже
  const caps = (w: string) => /^\p{Lu}{4,}$/u.test(w.replace(/[^\p{L}]/gu, ""));
  const words = s.split(" ");
  s = words
    .map((w, i) => (caps(w) || (/^\p{Lu}$/u.test(w) && (caps(words[i - 1] ?? "") || caps(words[i + 1] ?? ""))) ? w.toLocaleLowerCase() : w))
    .join(" ");
  return s ? s[0]!.toLocaleUpperCase() + s.slice(1) : raw.trim();
}
