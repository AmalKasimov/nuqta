// Заказ замера из чата (кнопки и инструмент модели): правила срока и даты + защита от двойного заказа.
import type { OrderMeasurementRequest } from "@nuqta/contracts";
import { MeasureDays } from "@nuqta/contracts";
import { MIN_DAYS } from "@nuqta/measure";
import type { DataSource } from "@/lib/data";
import { tashkentToday } from "./interview";

export type OrderProblem = "minDays" | "badDate";

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Дата YYYY-MM-DD, которая есть в календаре (2026-02-30 — нет). */
export function realDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && isoDay(d) === s;
}

/**
 * Срок не меньше MIN_DAYS и из тарифной сетки; начало — настоящая дата с завтрашнего дня по Ташкенту
 * (монтаж в тот же день не успеть, чипсы тоже начинаются с завтра; UTC в 23:00 отставал на день — QA 20.12).
 */
export function orderProblem(days: number, startDate: string, now: Date): OrderProblem | null {
  if (!MeasureDays.safeParse(days).success || days < MIN_DAYS) return "minDays";
  if (!realDate(startDate) || startDate <= isoDay(tashkentToday(now))) return "badDate";
  return null;
}

export type OrderOutcome = { measurementId: string; status: "scheduled"; duplicate: boolean };

const inflight = new Map<string, Promise<OrderOutcome>>();

/**
 * Идемпотентный заказ: ключ — сессия + место + срок + дата начала. Двойной клик, «Повторить» после обрыва
 * и повторный вызов инструмента моделью возвращают уже созданный заказ, а не второй.
 */
export function orderOnce(data: DataSource, sessionId: string, req: OrderMeasurementRequest): Promise<OrderOutcome> {
  const key = `${sessionId}|${req.placeId}|${req.days}|${req.startDate}`;
  const running = inflight.get(key);
  if (running) return running.then((o) => ({ ...o, duplicate: true }));
  const p = (async (): Promise<OrderOutcome> => {
    const list = await data.listMeasurements(sessionId).catch(() => ({ items: [] }));
    const same = list.items.find((m) => m.placeId === req.placeId && m.days === req.days && m.day === req.startDate && m.status === "scheduled");
    if (same) return { measurementId: same.measurementId, status: "scheduled", duplicate: true };
    const o = await data.orderMeasurement(sessionId, req);
    return { measurementId: o.measurementId, status: "scheduled", duplicate: false };
  })();
  inflight.set(key, p);
  return p.finally(() => inflight.delete(key));
}

/** Замер этой сессии (или демо из списка сессии). Чужой или выдуманный id — false. */
export async function ownMeasurement(data: DataSource, sessionId: string, measurementId: string): Promise<boolean> {
  const list = await data.listMeasurements(sessionId).catch(() => ({ items: [] }));
  return list.items.some((m) => m.measurementId === measurementId);
}
