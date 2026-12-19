import { OrderMeasurementRequest } from "@nuqta/contracts";
import { getData } from "@/lib/data";
import { errorResponse, sessionIdFrom } from "@/lib/http";
import { readJson, sessionFor } from "../_lib/handlers";

export const runtime = "nodejs";

/** GET /api/measurements?sessionId= */
export async function GET(req: Request): Promise<Response> {
  try {
    return Response.json(await getData().listMeasurements(sessionFor(req)));
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/measurements — order_measurement. */
export async function POST(req: Request): Promise<Response> {
  try {
    const sessionId = sessionIdFrom(req);
    const body = OrderMeasurementRequest.parse(await readJson(req));
    return Response.json(await getData().orderMeasurement(sessionId, body));
  } catch (e) {
    return errorResponse(e);
  }
}
