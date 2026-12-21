import { NUMBER_WORDS, THOUSAND_SUFFIX } from "./prompts/lexicon";
// Проверка «каждая цифра есть в результатах инструментов».
/** Английская запись тысяч: «9,840». */
const EN_THOUSANDS = /^[1-9]\d{0,2}(?:,\d{3})+$/;
const NUM_RE = /[1-9]\d{0,2}(?:,\d{3})+(?![\d,])|\d{1,3}(?:[\s ]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?/g;

export function extractNumbers(text: string): number[] {
  return [...text.matchAll(NUM_RE)].map((m) => Number(EN_THOUSANDS.test(m[0]) ? m[0].replace(/,/g, "") : m[0].replace(/[\s ]/g, "").replace(",", "."))).filter(Number.isFinite);
}

/** Шкала оценки: «оценка 73 из 100» — обязательный формат (CLAUDE.md), 100 — не цифра из данных, а сама шкала. */
export const SCALE_NUMBERS: readonly number[] = [100];

/** Все числа из JSON-значения (числа и числа внутри строк) + длины массивов, индексы и доли в процентах. */
export function collectNumbers(value: unknown, into = new Set<number>(SCALE_NUMBERS)): Set<number> {
  if (typeof value === "number") {
    into.add(value);
    if (value > 0 && value < 1) into.add(Math.round(value * 100));
  } else if (typeof value === "string") {
    for (const n of extractNumbers(value)) into.add(n);
  } else if (Array.isArray(value)) {
    for (let i = 1; i <= value.length; i++) into.add(i);
    for (const v of value) collectNumbers(v, into);
  } else if (value && typeof value === "object") {
    for (const v of Object.values(value)) collectNumbers(v, into);
  }
  return into;
}

export function ungroundedNumbers(text: string, ...sources: unknown[]): number[] {
  const allowed = new Set<number>();
  for (const s of sources) collectNumbers(s, allowed);
  return extractNumbers(text).filter((n) => !allowed.has(n));
}

/** Числа, которые человек действительно назвал: цифрами, с «к/тыс», словами. Для проверки слотов от модели. */
export function spokenNumbers(text: string): Set<number> {
  const lower = text.toLowerCase();
  const out = new Set(extractNumbers(lower));
  for (const m of lower.matchAll(THOUSAND_SUFFIX)) out.add(Math.round(Number(m[1]!.replace(",", ".")) * 1000));
  const words = NUMBER_WORDS.filter(([re]) => re.test(lower)).map(([, n]) => n);
  for (const n of words) out.add(n);
  if (words.includes(1000)) for (const n of [...out]) if (n < 1000) out.add(n * 1000);
  return out;
}
