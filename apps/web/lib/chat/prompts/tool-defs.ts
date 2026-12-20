// Описания инструментов для Anthropic API.
import { Format } from "@nuqta/contracts";
import { DISTRICTS } from "./lexicon";
const fmt = { type: "string", enum: ["coffee", "lavash", "pharmacy", "minimarket"] } as const;
/** Описания инструментов для Anthropic API (input_schema вручную: коротко и стабильно). */
export const TOOL_DEFS = [
  { name: "parse_request", description: "Разобрать текст запроса: формат, район, бюджет, аренда, часы. Показывает карточку «Понял так».",
    input_schema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] } },
  { name: "find_shortlist", description: "Шорт-лист 3–4 адресов со скором. Показывает карточку шорт-листа.",
    input_schema: { type: "object", properties: { format: fmt, districts: { type: "array", items: { type: "string" } }, rentMaxUsd: { type: "number" },
      near: { type: "object", properties: { lat: { type: "number" }, lon: { type: "number" }, radiusM: { type: "number" } }, required: ["lat", "lon", "radiusM"] } }, required: ["format"] } },
  { name: "get_place", description: "Карточка адреса под формат бизнеса. format не указан — берётся формат диалога; если и его нет, инструмент вернёт ошибку — спросите формат. В результате есть measurement.measurementId, если замер уже сделан.",
    input_schema: { type: "object", properties: { placeId: { type: "string" }, format: fmt }, required: ["placeId"] } },
  { name: "compare", description: "Сравнить 2–4 адреса по компонентам скора.",
    input_schema: { type: "object", properties: { ids: { type: "array", items: { type: "string" } }, format: fmt }, required: ["ids"] } },
  { name: "offer_measurement", description: "Сроки замера камерой и что даёт каждый. Показывает карточку предложения.",
    input_schema: { type: "object", properties: { placeId: { type: "string" } }, required: ["placeId"] } },
  { name: "order_measurement", description: "Заказать замер (только когда человек явно согласился и назвал срок и дату). Срок от 3 дней; дата начала не раньше сегодня. Повторный вызов с теми же параметрами вернёт уже созданный заказ (alreadyOrdered).",
    input_schema: { type: "object", properties: { placeId: { type: "string" }, days: { type: "number", enum: [3, 7, 30] }, startDate: { type: "string", description: "YYYY-MM-DD" } }, required: ["placeId", "days", "startDate"] } },
  { name: "get_measurement", description: "Итог замера. hourly.weekday/weekend — люди в час по часам 07:00…23:00 (ключ — час). Показывает карточку результата.",
    input_schema: { type: "object", properties: { measurementId: { type: "string" } }, required: ["measurementId"] } },
  { name: "start_passport", description: "Создать паспорт точки арендодателя. Показывает карточку паспорта.",
    input_schema: { type: "object", properties: { address: { type: "string" }, areaM2: { type: "number" }, freeFrom: { type: "string" } }, required: ["address", "areaM2", "freeFrom"] } },
] as const;


/** Haiku, фаза сбора слотов (docs/09): вызывается принудительно (tool_choice). */
export const SET_SLOTS = {
  name: "set_slots",
  description: "Записать слоты, которые явно есть в сообщении. Чего нет в тексте — не заполнять.",
  input_schema: {
    type: "object",
    properties: {
      mode: { type: "string", enum: ["pick", "address", "landlord"], description: "landlord — человек сдаёт помещение; address — проверить свой адрес; pick — подобрать место" },
      format: { type: "string", enum: [...Format.options, "other"] },
      districts: { type: "array", items: { type: "string", enum: DISTRICTS.map((d) => d.name) } },
      any_area: { type: "boolean", description: "человек просит подобрать район сам" },
      address: { type: "string", description: "адрес или ориентир дословно из текста" },
      rent_max_usd: { type: "number" },
      sqm_max: { type: "number" },
      hours: { type: "string", enum: ["morning", "day", "evening", "24h"] },
      area_m2: { type: "number", description: "площадь помещения арендодателя" },
      free_from: { type: "string", description: "YYYY-MM-DD, если дата названа" },
    },
  },
} as const;
