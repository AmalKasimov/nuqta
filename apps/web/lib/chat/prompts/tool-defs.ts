// Описания инструментов для Anthropic API.
const fmt = { type: "string", enum: ["coffee", "lavash", "pharmacy", "minimarket"] } as const;
/** Описания инструментов для Anthropic API (input_schema вручную: коротко и стабильно). */
export const TOOL_DEFS = [
  { name: "parse_request", description: "Разобрать текст запроса: формат, район, бюджет, аренда, часы. Показывает карточку «Понял так».",
    input_schema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] } },
  { name: "find_shortlist", description: "Шорт-лист 3–4 адресов со скором. Показывает карточку шорт-листа.",
    input_schema: { type: "object", properties: { format: fmt, districts: { type: "array", items: { type: "string" } }, rentMaxUsd: { type: "number" },
      near: { type: "object", properties: { lat: { type: "number" }, lon: { type: "number" }, radiusM: { type: "number" } }, required: ["lat", "lon", "radiusM"] } }, required: ["format"] } },
  { name: "get_place", description: "Карточка адреса. В результате есть measurement.measurementId, если замер уже сделан.",
    input_schema: { type: "object", properties: { placeId: { type: "string" }, format: fmt }, required: ["placeId"] } },
  { name: "compare", description: "Сравнить 2–4 адреса по компонентам скора.",
    input_schema: { type: "object", properties: { ids: { type: "array", items: { type: "string" } }, format: fmt }, required: ["ids"] } },
  { name: "offer_measurement", description: "Сроки замера камерой и что даёт каждый. Показывает карточку предложения.",
    input_schema: { type: "object", properties: { placeId: { type: "string" } }, required: ["placeId"] } },
  { name: "order_measurement", description: "Заказать замер (только когда человек явно согласился).",
    input_schema: { type: "object", properties: { placeId: { type: "string" }, days: { type: "number", enum: [1, 3, 7, 30] }, startDate: { type: "string", description: "YYYY-MM-DD" } }, required: ["placeId", "days", "startDate"] } },
  { name: "get_measurement", description: "Итог замера. Показывает карточку результата.",
    input_schema: { type: "object", properties: { measurementId: { type: "string" } }, required: ["measurementId"] } },
  { name: "start_passport", description: "Создать паспорт точки арендодателя. Показывает карточку паспорта.",
    input_schema: { type: "object", properties: { address: { type: "string" }, areaM2: { type: "number" }, freeFrom: { type: "string" } }, required: ["address", "areaM2", "freeFrom"] } },
] as const;

