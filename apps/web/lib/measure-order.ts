// Проверка заказа замера до записи (аудит 20.12, п. 7): несуществующая дата, дата в прошлом, срок, который сейчас не продаётся (с SALES_BOT — меньше MIN_DAYS).
import { measureOptions, salesOptions } from "@nuqta/measure";
import type { OrderMeasurementRequest } from "@nuqta/contracts";
import { DataError } from "./data/errors";
import { salesBotOn } from "./flags";

/** Сдвиг Ташкента от UTC: «сегодня» для заказа — местная дата. */
const TASHKENT_OFFSET_MS = 5 * 3600 * 1000;
/** Дальше года вперёд не заказываем. */
const MAX_AHEAD_DAYS = 366;

export function tashkentToday(at: Date): string {
  return new Date(at.getTime() + TASHKENT_OFFSET_MS).toISOString().slice(0, 10);
}

/** YYYY-MM-DD, которая реально есть в календаре (2026-02-30 — нет). */
export function isCalendarDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === s;
}

/** Сроки, которые сейчас продаются (те же, что в GET /api/places/:id/measure-options). */
export function offeredDays(): number[] {
  return [...new Set((salesBotOn() ? salesOptions() : measureOptions()).map((o) => o.days))];
}

/** Бросает DataError bad_date / min_days. */
export function validateOrder(req: OrderMeasurementRequest, at: Date): void {
  if (!isCalendarDate(req.startDate)) throw new DataError("bad_date", `no such date ${req.startDate}`);
  const today = tashkentToday(at);
  if (req.startDate < today) throw new DataError("bad_date", `start date ${req.startDate} is in the past`);
  const ahead = (Date.parse(req.startDate) - Date.parse(today)) / 86_400_000;
  if (ahead > MAX_AHEAD_DAYS) throw new DataError("bad_date", `start date ${req.startDate} is too far ahead`);
  const offered = offeredDays();
  if (!offered.includes(req.days)) {
    throw new DataError("min_days", `days ${req.days} not offered`, { minDays: Math.min(...offered) });
  }
}
