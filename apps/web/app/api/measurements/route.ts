import { OrderMeasurementRequest } from "@nuqta/contracts";
import { getData } from "@/lib/data";
import { salesBotOn } from "@/lib/flags";
import { MIN_DAYS } from "@/lib/pricing";
import { errorResponse, sessionIdFrom } from "@/lib/http";
import { langBody, langParam, readJson, sessionFor } from "../_lib/handlers";

export const runtime = "nodejs";

/** GET /api/measurements?sessionId= */
export async function GET(req: Request): Promise<Response> {
  try {
    return Response.json(await getData().listMeasurements(sessionFor(req), langParam(new URL(req.url))));
  } catch (e) {
    return errorResponse(e);
  }
}

/** POST /api/measurements — order_measurement. */
export async function POST(req: Request): Promise<Response> {
  try {
    const sessionId = sessionIdFrom(req);
    const raw = await readJson(req);
    langBody(raw);
    const body = OrderMeasurementRequest.parse(raw);
    if (salesBotOn() && body.days < MIN_DAYS) {
      const uz = (raw as { lang?: unknown } | null)?.lang === "uz";
      const message = uz ? "Eng kam o'lchov — 3 kun: kamerani o'rnatish va yechish pul turadi" : "Минимальный замер — 3 дня: монтаж и демонтаж камеры стоят денег";
      return Response.json({ error: { code: "MIN_DAYS", message } }, { status: 400 });
    }
    return Response.json(await getData().orderMeasurement(sessionId, body));
  } catch (e) {
    return errorResponse(e);
  }
}
