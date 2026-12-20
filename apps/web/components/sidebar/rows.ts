// S7: единый список мест. Склейка трёх ответов API по placeId (docs/08): треды мест, сохранённые места, замеры.
// Замеры в списке не несут placeId — связь берём из треда (measurementId) и из PlaceDetail.measurement.
import type { ChatThread, Format, MeasurementStatus, MeasurementsListResponse, PlaceDetail, PlaceTeaser } from "@nuqta/contracts";

type MeasurementItem = MeasurementsListResponse["items"][number];

export type PlaceRow = {
  key: string;
  placeId?: string;
  title: string;
  /** Улица/ориентир из PlaceDetail.address, если API его отдаёт. */
  address?: string;
  score?: number;
  /** Формат, к которому относится оценка (однозначно по PlaceDetail.formats). */
  format?: Format;
  threadId?: string;
  measurement?: { id: string; status: MeasurementStatus | string; from?: string; days?: number };
};

/** Формат, у которого скор совпадает с показанной оценкой; при неоднозначности — не показываем. */
export function formatForScore(score: number, formats: PlaceDetail["formats"] | undefined): Format | undefined {
  const hits = (formats ?? []).filter((f) => f.score === score);
  return hits.length === 1 ? hits[0]!.format : undefined;
}

export function buildRows(input: {
  threads: ChatThread[];
  places: PlaceTeaser[];
  measurements: MeasurementItem[];
  details: Map<string, PlaceDetail | null>;
}): PlaceRow[] {
  const { threads, places, measurements, details } = input;
  const order: string[] = [];
  const push = (id: string) => !order.includes(id) && order.push(id);
  threads.forEach((t) => push(t.placeId)); // свежие треды сверху
  places.forEach((p) => push(p.placeId));

  const byMeasurement = new Map(measurements.map((m) => [m.measurementId, m]));
  const used = new Set<string>();

  const rows: PlaceRow[] = order.map((placeId) => {
    const thread = threads.find((t) => t.placeId === placeId);
    const teaser = places.find((p) => p.placeId === placeId);
    const detail = details.get(placeId) ?? null;
    const mId = thread?.measurementId ?? threads.find((t) => t.placeId === placeId && t.measurementId)?.measurementId ?? detail?.measurement?.measurementId;
    const item = mId ? byMeasurement.get(mId) : undefined;
    if (mId) used.add(mId);
    const score = teaser?.score ?? detail?.score;
    return {
      key: placeId,
      placeId,
      title: detail?.title ?? teaser?.title ?? thread?.title ?? placeId,
      address: detail?.address || undefined,
      score,
      format: score !== undefined ? formatForScore(score, detail?.formats) : undefined,
      threadId: thread?.threadId,
      measurement: mId
        ? { id: mId, status: item?.status ?? detail?.measurement?.status ?? "scheduled", from: item?.day, days: item?.days }
        : undefined,
    };
  });

  // Замеры без найденного места (демо-замер сессии) — тоже строка места, тап ведёт в результат замера.
  for (const m of measurements) {
    if (used.has(m.measurementId)) continue;
    rows.push({ key: `m-${m.measurementId}`, title: m.placeTitle, measurement: { id: m.measurementId, status: m.status, from: m.day, days: m.days } });
  }
  return rows;
}
