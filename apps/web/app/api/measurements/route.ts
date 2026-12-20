import { OrderMeasurementRequest } from "@nuqta/contracts";
import { now } from "@/lib/clock";
import { DataError, getData } from "@/lib/data";
import { errorResponse, langOf, privateJson, sessionIdFrom } from "@/lib/http";
import { offeredDays, validateOrder } from "@/lib/measure-order";
import { enforceLimit } from "@/lib/rate-limit";
import { langBody, langParam, readJson, sessionFor } from "../_lib/handlers";

export const runtime = "nodejs";

/** Целое число дней, которого нет в продаже (например 2), — min_days, а не bad_request: фронт показывает минимальный срок. */
function unofferedDays(raw: unknown): void {
  const days = raw && typeof raw === "object" ? (raw as { days?: unknown }).days : undefined;
  if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 366) return;
  const offered = offeredDays();
  if (!offered.includes(days)) throw new DataError("min_days", `days ${days} not offered`, { minDays: Math.min(...offered) });
}

/** GET /api/measurements?sessionId= */
export async function GET(req: Request): Promise<Response> {
  try {
    return privateJson(await getData().listMeasurements(sessionFor(req), langParam(new URL(req.url))));
  } catch (e) {
    return errorResponse(e, req);
  }
}

/** POST /api/measurements — order_measurement. Ошибки: 400 bad_request | bad_date | min_days, 404, 429 rate_limited. */
export async function POST(req: Request): Promise<Response> {
  let raw: unknown = null;
  try {
    const sessionId = sessionIdFrom(req);
    raw = await readJson(req);
    langBody(raw);
    unofferedDays(raw);
    const body = OrderMeasurementRequest.parse(raw);
    validateOrder(body, now());
    await enforceLimit(req, "measurements", sessionId);
    return privateJson(await getData().orderMeasurement(sessionId, body));
  } catch (e) {
    return errorResponse(e, langOf(req, raw));
  }
}
