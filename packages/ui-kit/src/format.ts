import type { Locale } from "./translate";

/** Узкий неразрывный пробел: разделяет разряды. */
export const NNBSP = "\u202F";
/** Обычный неразрывный пробел: число и единица. */
export const NBSP = "\u00A0";

/** Целое с разрядами: 9840 → «9 840», −1060 → «−1 060». Для ru и uz одинаково, en — запятая: 9,840. */
export function formatInt(n: number, locale: Locale = "ru"): string {
  const digits = String(Math.round(Math.abs(n)));
  const groups: string[] = [];
  for (let end = digits.length; end > 0; end -= 3) groups.unshift(digits.slice(Math.max(0, end - 3), end));
  return `${n < 0 ? "\u2212" : ""}${groups.join(locale === "en" ? "," : NNBSP)}`;
}

export function formatPercent(n: number): string {
  return `${Math.round(n)}%`;
}
