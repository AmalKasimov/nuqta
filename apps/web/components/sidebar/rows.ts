// S7: единый список мест. Склейка трёх ответов API по placeId (docs/08): треды мест, сохранённые места, замеры.
import type { ChatThread, Format, MeasurementStatus, MeasurementsListResponse, PlaceDetail, PlaceTeaser } from "@nuqta/contracts";

type MeasurementItem = MeasurementsListResponse["items"][number];

export type PlaceRow = {
  key: string;
  placeId?: string;
  /** Первая строка адреса — title места. */
  title: string;
  /** Вторая строка: «р-н Чиланзар, Ташкент» (areaLine из API). */
  areaLine?: string;
  score?: number;
  threadId?: string;
  /** Формат, под который смотрели место в треде (ChatThread.format). */
  format?: Format;
  measurement?: { id: string; status: MeasurementStatus | string; from?: string; days?: number };
};

export function buildRows(input: {
  threads: ChatThread[];
  places: PlaceTeaser[];
  measurements: MeasurementItem[];
  details: Map<string, PlaceDetail | null>;
}): PlaceRow[] {
  const { threads, places, measurements, details } = input;
  const order: string[] = [];
  const push = (id: string | undefined) => id && !order.includes(id) && order.push(id);
  threads.forEach((t) => push(t.placeId)); // свежие треды сверху
  places.forEach((p) => push(p.placeId));
  measurements.forEach((m) => push(m.placeId));

  const rows: PlaceRow[] = order.map((placeId) => {
    const thread = threads.find((t) => t.placeId === placeId);
    const teaser = places.find((p) => p.placeId === placeId);
    const detail = details.get(placeId) ?? null;
    const item = measurements.find((m) => m.placeId === placeId);
    const fromDetail = detail?.measurement;
    return {
      key: placeId,
      placeId,
      title: detail?.title ?? teaser?.title ?? item?.placeTitle ?? thread?.title ?? placeId,
      areaLine: detail?.areaLine ?? teaser?.areaLine,
      score: teaser?.score ?? detail?.score,
      threadId: thread?.threadId,
      format: thread?.format,
      measurement: item
        ? { id: item.measurementId, status: item.status, from: item.day, days: item.days }
        : fromDetail
          ? { id: fromDetail.measurementId, status: fromDetail.status }
          : undefined,
    };
  });

  // Замер без placeId в ответе — всё равно строка, тап ведёт в результат замера.
  for (const m of measurements) {
    if (m.placeId) continue;
    rows.push({ key: `m-${m.measurementId}`, title: m.placeTitle, measurement: { id: m.measurementId, status: m.status, from: m.day, days: m.days } });
  }
  return rows;
}
