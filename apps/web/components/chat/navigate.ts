// Действия карточек, которые ведут на другой экран (остальные уходят в чат как action).
import type { CardAction, Format } from "@nuqta/contracts";
import { routes } from "@/lib/app/routes";

const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);

/** Действия места без формата получают формат чата: одно место — одна оценка на карте, в карточке и в чате места. */
export function withFormat(a: CardAction, format?: Format): CardAction {
  if (!format || str(a.payload.format)) return a;
  if (a.kind !== "open_map" && a.kind !== "open_place") return a;
  return { ...a, payload: { ...a.payload, format } };
}

/** URL для навигационного действия или null — тогда действие отправляется в чат. */
export function actionHref(a: CardAction): string | null {
  const p = a.payload;
  switch (a.kind) {
    case "open_map": {
      const ids = Array.isArray(p.ids) ? p.ids.filter((x): x is string => typeof x === "string") : str(p.placeId) ? [str(p.placeId)!] : [];
      if (!ids.length) return null;
      return routes.map({ ids, focus: str(p.focus) ?? str(p.placeId) ?? ids[0], format: str(p.format) });
    }
    case "open_measurement":
      return str(p.measurementId) ? routes.measurement(str(p.measurementId)!) : null;
    case "share_passport":
      return str(p.passportId) ? routes.passport(str(p.passportId)!) : null;
    case "order_measure":
      return p.open && str(p.placeId) ? routes.order(str(p.placeId)!) : null;
    default:
      return null;
  }
}
