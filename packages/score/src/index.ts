// Скоринг под 4 формата (docs/03 §4) — зона be-data. Чистый TS, без I/O.
export type { Format, ComponentKey } from "@nuqta/contracts";
export { roundHalfDown } from "./rounding";
export { percentileRanks } from "./percentile";
export { FORMAT_WEIGHTS, FORMAT_AGGLOMERATION, FORMAT_ANCHORS, clusterValue, distanceWeight } from "./weights";
export { scoreCell } from "./score";
export { shortlist, rankCells, compareScored } from "./shortlist";
export type { CsvRow, CompetitorCounts, AnchorIndex } from "./grid";
export { anchorIndex, percentileOf, pointCell, cellsFromGridCsv, cellsFromGridRows, competitorCounts, parseCsv, rawComponents, COMPONENT_SOURCES, COMPETITOR_COLUMN } from "./grid";
export * from "./types";
