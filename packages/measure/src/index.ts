// Замеры: язык-нейтральные данные (MeasurementData) → MeasurementDetail на ru/uz. Чистый TS.
export * from "./types";
export { DICT as MEASURE_DICT } from "./i18n";
export { syntheticMeasurement, incomeIndexOf, measuredIncomeIndex, addDays, ageShares, MIN_SENIOR_SHARE, HOURLY_SHAPE, CAR_TIERS } from "./synthetic";
export { renderMeasurement, measurementSummary, measureOptions, salesOptions, scheduledMeasurement, peakHour, KPI_KEYS, TARIFF_USD } from "./render";
export { EVOS_DEMO, KATORTOL_DEMO, DEMO_MEASUREMENTS } from "./demo";
export * from "./pricing";
export { measurementFromWindows, liveStatus, windowUsable, windowInOrder, MIN_DAY_HOURS } from "./camera";
