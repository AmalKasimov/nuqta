import type { ComponentKey, Format } from "@nuqta/contracts";
import { roundHalfDown } from "./rounding";
import { COMPONENT_KEYS, type Cell, type ComponentReport, type FormatWeights, type ScoredCell } from "./types";
import { FORMAT_WEIGHTS } from "./weights";

/** Скор ячейки под формат: Σ вес × процентиль, 0–100, округление половина вниз. */
export function scoreCell(cell: Cell, format: Format, table: Record<Format, FormatWeights> = FORMAT_WEIGHTS): ScoredCell {
  const { weights, invertCompetition } = table[format];
  const comps = cell.components[format];
  let exact = 0;
  const components: ComponentReport[] = COMPONENT_KEYS.map((key: ComponentKey) => {
    const c = comps[key];
    const eff = key === "competition" && invertCompetition ? 100 - c.percentile : c.percentile;
    const contribution = weights[key] * eff;
    exact += contribution;
    return { key, percentile: c.percentile, weight: weights[key], contribution, raw: c.raw, rawUnit: c.rawUnit, source: c.source };
  });
  return {
    cellId: cell.id,
    district: cell.district,
    lat: cell.lat,
    lon: cell.lon,
    format,
    score: roundHalfDown(exact),
    scoreExact: Math.round(exact * 1e6) / 1e6,
    components,
  };
}

export function dailyOf(s: ScoredCell): number {
  return s.components.find((c) => c.key === "daytime")?.percentile ?? 0;
}
