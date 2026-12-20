import { OrderMeasurementRequest } from "@nuqta/contracts";
import { now } from "@/lib/clock";
import { getData } from "@/lib/data";
import { errorResponse, langOf, sessionIdFrom } from "@/lib/http";
import { validateOrder } from "@/lib/measure-order";
import { enforceLimit } from "@/lib/rate-limit";
import { langBody, langParam, readJson, sessionFor } from "../_lib/handlers";

export const runtime = "nodejs";

/** GET /api/measurements?sessionId= */
export async function GET(req: Request): Promise<Response> {
  try {
    return Response.json(await getData().listMeasurements(sessionFor(req), langParam(new URL(req.url))));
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
    const body = OrderMeasurementRequest.parse(raw);
    validateOrder(body, now());
    await enforceLimit(req, "measurements", sessionId);
    return Response.json(await getData().orderMeasurement(sessionId, body));
  } catch (e) {
    return errorResponse(e, langOf(req, raw));
  }
}
