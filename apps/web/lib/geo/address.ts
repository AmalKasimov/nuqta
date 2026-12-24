// Разбор адреса по справочнику улиц Ташкента (OSM, data/raw/derived/streets.json).
// Nominatim понимает только своё написание («Qatortol 2-ko'chasi 38a») и не прощает опечаток,
// поэтому сначала находим улицу сами — по любому её названию (рус., узб., лат., старое), с опечатками и
// номером переулка, — и только потом спрашиваем Nominatim дом на уже правильной улице.

export type StreetRow = [name: string, lat: number, lon: number, aliases: string[], oldNames?: string[]];
/** Вид улицы: основная, проезд (o'tish, проезд, yo'li), тупик (berk, тупик). Одно имя часто у всех трёх. */
export type StreetKind = "main" | "pass" | "dead";
type Key = { core: string; lane: number | null; kind: StreetKind; avenue: boolean; old: boolean };
/** cyr — кириллическое название из OSM (name:ru), если есть: подсказки русскому интерфейсу. */
export type Street = { name: string; lat: number; lon: number; keys: Key[]; cyr?: string; /** За границей районов Ташкента (область): уступает одноимённой городской. */ outside?: boolean };
export type ParsedAddress = { street: string; core: string; lane: number | null; kind: StreetKind; avenue: boolean; house: string | null };
export type StreetMatch = { street: Street; score: number };

const CYR: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "j", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n",
  о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "",
  э: "e", ю: "yu", я: "ya", ў: "u", қ: "k", ғ: "g", ҳ: "h",
};

/** Слова-типы улиц, которые не различают улицы: «улица», «ko'chasi», «проезд», «тупик»… */
const TYPE_RAW = [
  "ulitsa", "ulitsy", "ul", "ulica", "kuchasi", "kucha", "kuchasining", "street", "st", "str", "prospekt", "prospekti", "pr", "prt",
  "proezd", "pereulok", "per", "tupik", "berk", "tor", "shoh", "kuchasi", "maydoni", "ploshad", "pl", "bulvar", "bulvari", "naberejnaya",
  "shosse", "massiv", "mavzesi", "kvartal", "avenue", "lane", "road", "yuli", "yul", "otish", "tupigi", "dom", "d", "uy",
  "улица", "ул", "проспект", "пр-т", "переулок", "пер", "проезд", "тупик", "площадь", "бульвар", "шоссе", "массив", "квартал", "дом",
  "ko'chasi", "ko'cha", "kocha", "kochasi", "berk", "o'tish", "yo'li", "tor", "dahasi", "mahalla", "mahallasi",
];
const KIND_RAW: Record<string, StreetKind> = {
  "o'tish": "pass", "проезд": "pass", proezd: "pass", "yo'li": "pass", "berk": "dead", "тупик": "dead", tupik: "dead", "tupigi": "dead",
};

/** Окончания номера переулка после свёртки: «2-я», «2-ya», «2-chi», «2nd», «2-ko'chasi» → 2. */
const LANE_SUFFIX = new Set(["", "a", "i", "ai", "ii", "ui", "chi", "nchi", "st", "nd", "rd", "th", "kuchasi", "kucha", "tar", "berk", "e", "ei", "ga"]);

/** Транслит и фонетическая свёртка: Катартал = Qatortol = Katartal; ко'часи = kuchasi. */
export function fold(s: string): string {
  let t = s.toLowerCase().replace(/[ʻʼ’‘`´']/g, "'");
  t = [...t].map((ch) => CYR[ch] ?? ch).join("");
  t = t.replace(/o'/g, "u").replace(/g'/g, "g").replace(/'/g, "");
  t = t.replace(/kh/g, "h").replace(/q/g, "k").replace(/x/g, "h").replace(/w/g, "v");
  t = t.replace(/o/g, "a").replace(/yu/g, "u").replace(/ya/g, "a").replace(/ts/g, "s").replace(/y/g, "i");
  return t.replace(/(.)\1+/g, "$1");
}

const TYPE_WORDS = new Set(TYPE_RAW.map((w) => fold(w)));
const KIND_WORDS = new Map(Object.entries(KIND_RAW).map(([w, k]) => [fold(w), k]));

/** Проспект: «проспект», «пр-т», «shoh ko'chasi», «avenue». В городе по нескольку одноимённых улиц, и проспект — главная из них. */
const AVENUE_RE = /(^|[\s,.])(проспект\p{L}*|пр-т|пр-кт|prospekt\p{L}*|shoh|avenue)(?=[\s,.]|$)/iu;

function keyOf(raw0: string): { core: string; lane: number | null; kind: StreetKind; avenue: boolean } {
  const avenue = AVENUE_RE.test(raw0);
  const text = raw0.replace(/(^|[\s,.])пр-к?т(?=[\s,.]|$)/giu, "$1проспект");
  let lane: number | null = null;
  let kind: StreetKind = "main";
  const words: string[] = [];
  for (const raw of text.toLowerCase().split(/[\s,.()«»"№]+/)) {
    if (!raw) continue;
    const lm = /^(\d{1,3})-?(.*)$/u.exec(raw);
    let rest = raw;
    if (lm) {
      // «2-я», «2-chi» — номер; «1-o'tish», «3-berk» — номер и вид улицы в одном слове.
      lane ??= Number(lm[1]);
      rest = LANE_SUFFIX.has(fold(lm[2] ?? "")) ? "" : lm[2] ?? "";
    }
    for (const part of rest.split("-")) {
      const f = fold(part);
      const k = KIND_WORDS.get(f);
      if (k && kind === "main") kind = k;
      if (f && !TYPE_WORDS.has(f) && !k) words.push(f);
    }
  }
  return { core: words.join(" "), lane, kind, avenue };
}

export function buildStreets(rows: readonly StreetRow[]): Street[] {
  return rows.map(([name, lat, lon, aliases, oldNames = []]) => {
    const keys = new Map<string, Key>();
    for (const [list, old] of [[[name, ...aliases], false], [oldNames, true]] as const) {
      for (const a of list) {
        const k = keyOf(a);
        const id = `${k.core}|${k.lane}|${k.kind}|${k.avenue}`;
        if (k.core && !keys.has(id)) keys.set(id, { ...k, old });
      }
    }
    const cyr = [name, ...aliases].find((x) => /[а-яё]/i.test(x));
    return { name, lat, lon, keys: [...keys.values()], ...(cyr ? { cyr } : {}) };
  });
}

/** Отделяет дом от улицы: «2-я улица Катартал, 38 А» → улица «2-я улица Катартал», дом «38А». */
export function parseAddress(input: string): ParsedAddress {
  const s = input.replace(/\s+/g, " ").trim().replace(/^(г\.?\s*)?(ташкент|tashkent|toshkent)[,\s]+/i, "");
  const m = /(?:^|[\s,])(?:дом|д\.|uy|house)?\s*(\d{1,4}\s?[а-яa-z]?(?:\/\d{1,4})?)\s*$/iu.exec(s);
  let street = s, house: string | null = null;
  if (m && m.index > 0) {
    house = m[1]!.replace(/\s/g, "").toUpperCase();
    street = s.slice(0, m.index).replace(/[\s,]+$/, "");
  }
  const k = keyOf(street);
  return { street, core: k.core, lane: k.lane, kind: k.kind, avenue: k.avenue, house };
}

function lev(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = t;
    }
  }
  return prev[b.length]!;
}

const sim = (a: string, b: string) => 1 - lev(a, b) / Math.max(a.length, b.length, 1);

/** Улицы, похожие на введённую, лучшие первыми. Порог 0,75 — опечатка в 1–2 буквы проходит, другая улица нет. */
export function matchStreets(streets: readonly Street[], p: ParsedAddress, limit = 3): StreetMatch[] {
  if (p.core.length < 3) return [];
  const out: StreetMatch[] = [];
  for (const st of streets) {
    let best = 0;
    for (const [i, k] of st.keys.entries()) {
      let sc = sim(p.core, k.core);
      // Начало слова набрано, а конец нет («катарт») — не штрафуем за недописанное.
      if (k.core.startsWith(p.core) && p.core.length >= 4) sc = Math.max(sc, 0.9);
      if (p.lane !== null) sc -= k.lane === p.lane ? 0 : k.lane === null ? 0.2 : 0.35;
      else if (k.lane !== null) sc -= 0.1;
      if (k.kind !== p.kind) sc -= 0.08;
      // Назвали проспект — нужен проспект; назвали просто «Навои» — при равных именах он же, как главная улица.
      if (p.avenue) sc += k.avenue ? 0.03 : -0.1;
      else if (k.avenue && k.kind === p.kind) sc += 0.02;
      if (st.outside) sc -= 0.1;
      if (k.old) sc -= 0.05;
      if (i === 0) sc += 0.02; // совпало основное имя улицы, а не псевдоним

      best = Math.max(best, sc);
    }
    if (best >= 0.75) out.push({ street: st, score: Math.round(best * 1000) / 1000 });
  }
  return out.sort((a, b) => b.score - a.score || a.street.name.localeCompare(b.street.name)).slice(0, limit);
}

/** Одна улица явно лучше остальных — берём её; иначе спросим человека. */
export const isClear = (m: StreetMatch[]) => m.length > 0 && (m.length === 1 || m[0]!.score - m[1]!.score >= 0.05);
