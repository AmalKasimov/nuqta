import type { ComponentKey, Format } from "@nuqta/contracts";
import { roundHalfDown } from "./rounding";
import { COMPONENT_KEYS, type Cell, type ComponentReport, type FormatWeights, type ScoredCell } from "./types";
import { FORMAT_WEIGHTS } from "./weights";

/** Скор ячейки под формат: Σ вес × компонента 0–100, округление половина вниз. Знак конкуренции уже внутри компоненты (PATCH-01). */
export function scoreCell(cell: Cell, format: Format, table: Record<Format, FormatWeights> = FORMAT_WEIGHTS): ScoredCell {
  const { weights } = table[format];
  const comps = cell.components[format];
  let exact = 0;
  const components: ComponentReport[] = COMPONENT_KEYS.map((key: ComponentKey) => {
    const c = comps[key];
    const contribution = weights[key] * c.percentile;
    exact += contribution;
    return { key, percentile: c.percentile, weight: weights[key], contribution, raw: c.raw, rawUnit: c.rawUnit, source: c.source, ...(c.kind ? { kind: c.kind } : {}) };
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
