// Чистый модуль без данных мира: можно импортировать на клиенте (@nuqta/places/band).
import type { Lang } from "@nuqta/contracts";

/** Полосы оценки места. Один источник порогов для вердикта (build.ts) и для карточек на фронте. */
export const SCORE_BANDS = { strong: 70, ok: 55 } as const;
export type ScoreBand = "strong" | "ok" | "weak";

export function scoreBand(score: number): ScoreBand {
  if (score >= SCORE_BANDS.strong) return "strong";
  if (score >= SCORE_BANDS.ok) return "ok";
  return "weak";
}

export type ReasonFactor = { label: string; value: number };
export type ParsedReason = { factors: [ReasonFactor, ReasonFactor]; rest: string };

// Обратный разбор PLACE_DICT[lang].reason.top: «A 87 из 100, b 97 из 100.» / «A 100 dan 87, b 100 dan 97.»
const TOP: Record<Lang, RegExp> = {
  ru: /^(.+?) (\d{1,3}) из 100, (.+?) (\d{1,3}) из 100\.\s*([\s\S]*)$/,
  uz: /^(.+?) 100 dan (\d{1,3}), (.+?) 100 dan (\d{1,3})\.\s*([\s\S]*)$/,
  en: /^(.+?) (\d{1,3}) of 100, (.+?) (\d{1,3}) of 100\.\s*([\s\S]*)$/,
};

const cap = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);

/** Причина из шорт-листа → два ведущих фактора с числами + остаток текста. Не узнали формат — null (показываем текст как есть). */
export function parseReason(reason: string, lang: Lang): ParsedReason | null {
  const m = TOP[lang].exec(reason.trim());
  if (!m) return null;
  const a = Number(m[2]);
  const b = Number(m[4]);
  if (a > 100 || b > 100) return null;
  return { factors: [{ label: m[1]!, value: a }, { label: cap(m[3]!), value: b }], rest: m[5]!.trim() };
}
