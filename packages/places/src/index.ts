// Place-билдер (чистый TS): шорт-лист, карточка, паспорт для любой ячейки и формата, ru/uz. Загрузка с диска — "@nuqta/places/node".
export * from "./world";
export * from "./build";
export * from "./rent";
export { PLACE_DICT, DISTRICT_NAMES, districtName } from "./i18n";
export { SCORE_BANDS, scoreBand, parseReason, type ScoreBand, type ParsedReason } from "./band";
