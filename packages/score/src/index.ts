// Скоринг под 4 формата (docs/03 §4) — зона be-data. Чистый TS, без I/O.
export type { Format, ComponentKey } from "@nuqta/contracts";
export { roundHalfDown } from "./rounding";
export { percentileRanks } from "./percentile";
export { FORMAT_WEIGHTS, FORMAT_AGGLOMERATION, FORMAT_ANCHORS, FORMAT_DEFAULT_AREA_M2, FOOD_CATS, PYATAK_RADIUS_M, clusterValue, distanceWeight } from "./weights";
export { scoreCell } from "./score";
export { shortlist, rankCells, compareScored, rentEstimateUsd } from "./shortlist";
export type { CsvRow, CompetitorCounts, AnchorIndex, FoodCounts, GridOpts } from "./grid";
export { SCORE_AS_OF, anchorIndex, foodCounts, countWithin, NEUTRAL_PERCENTILE, percentileRanksOrNeutral, statsMissing, percentileOf, pointCell, poiCoverage, formatShares, minCoverage, rivalValue, COVERAGE_RADIUS_M, MIN_EXPECTED_COMPETITORS, cellsFromGridCsv, cellsFromGridRows, competitorCounts, parseCsv, rawComponents, COMPONENT_SOURCES, COMPETITOR_COLUMN } from "./grid";
export * from "./types";
