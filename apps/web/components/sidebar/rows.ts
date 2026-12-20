// S7 «Мои места» — только места, с которыми человек работал (решение 20.12): чат места (тред), своя проверка адреса
// в главном чате («Мой адрес») и замер. Результаты шорт-листа сюда не попадают — их много, человек их не выбирал.
// Оценка и формат свежие: details — GET /api/places/:id?format= текущего построителя под формат строки, а не сохранённые числа.
import type { ChatThread, Format, MeasurementStatus, MeasurementsListResponse, PlaceDetail } from "@nuqta/contracts";
import type { AddressCheck } from "@/lib/app/checks";

type MeasurementItem = MeasurementsListResponse["items"][number];

export type PlaceRow = {
  key: string;
  placeId?: string;
  /** Первая строка адреса — title места на языке интерфейса (из PlaceDetail). */
  title: string;
  /** Вторая строка: «р-н Чиланзар, Ташкент» (areaLine из API). */
  areaLine?: string;
  score?: number;
  threadId?: string;
  /** Формат оценки в строке: треда, проверки адреса или лучший у места (замер без формата). */
  format?: Format;
  measurement?: { id: string; status: MeasurementStatus | string; from?: string; days?: number };
};

/** Ключ запроса деталей: место + формат (одно место под разные форматы — разные оценки). */
export const detailKey = (placeId: string, format?: Format) => `${placeId}|${format ?? ""}`;

/** Какие места и под какой формат запросить у API (до buildRows). */
export function rowTargets(input: { threads: ChatThread[]; checks: AddressCheck[]; measurements: MeasurementItem[] }): { placeId: string; format?: Format }[] {
  const out = new Map<string, { placeId: string; format?: Format }>();
  for (const s of sources(input)) out.set(detailKey(s.placeId, s.format), { placeId: s.placeId, format: s.format });
  return [...out.values()];
}

type Source = { placeId: string; format?: Format; thread?: ChatThread; check?: AddressCheck };
function sources({ threads, checks, measurements }: { threads: ChatThread[]; checks: AddressCheck[]; measurements: MeasurementItem[] }): Source[] {
  const seen = new Set<string>();
  const out: Source[] = [];
  const push = (s: Source) => {
    if (seen.has(s.placeId)) return; // одна строка на место: свежий тред, иначе проверка, иначе замер
    seen.add(s.placeId);
    out.push(s);
  };
  threads.forEach((t) => push({ placeId: t.placeId, format: t.format, thread: t }));
  checks.forEach((c) => push({ placeId: c.placeId, format: c.format, check: c }));
  measurements.forEach((m) => m.placeId && push({ placeId: m.placeId }));
  return out;
}

export function buildRows(input: {
  threads: ChatThread[];
  checks?: AddressCheck[];
  measurements: MeasurementItem[];
  /** detailKey(placeId, format) → место из API (null — не загрузилось). */
  details: Map<string, PlaceDetail | null>;
}): PlaceRow[] {
  const { threads, measurements, details } = input;
  const checks = input.checks ?? [];
  const rows: PlaceRow[] = sources({ threads, checks, measurements }).map(({ placeId, format, thread, check }) => {
    const detail = details.get(detailKey(placeId, format)) ?? null;
    const item = measurements.find((m) => m.placeId === placeId);
    const fromDetail = detail?.measurement;
    // формат строки: известный — свой; нет (замер) — лучший у места по API, и оценка под него
    const best = !format && detail ? [...detail.formats].sort((a, b) => b.score - a.score)[0] : undefined;
    return {
      key: placeId,
      placeId,
      // свой адрес — как человек его ввёл; остальное — заголовок API на языке интерфейса
      title: check?.title ?? detail?.title ?? item?.placeTitle ?? thread?.title ?? placeId,
      areaLine: detail?.areaLine,
      score: best ? best.score : detail?.score,
      threadId: thread?.threadId,
      format: format ?? best?.format,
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
