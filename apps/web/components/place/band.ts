import { scoreBand, type ScoreBand } from "@nuqta/places/band";

/** Полоса подписи: «рискованно» из вердикта API главнее порога по числу (QA 20.12: «рискованно» рядом с «Сильное место 72»). */
export type BandKind = ScoreBand | "risky";
/** Вердикт API про риск конкуренции (build.ts verdict.risky: «… рискованно: N конкурентов» / «… xavfli: …»). */
export const isRiskyVerdict = (verdict?: string | null) => !!verdict && /рискован|xavfli/i.test(verdict);
export const bandKind = (score: number, verdict?: string | null): BandKind => (isRiskyVerdict(verdict) ? "risky" : scoreBand(score));
