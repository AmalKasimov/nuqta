// «Кучи» на запасных координатах (аудит 20.12, п. 8–9): геокодер Overture/OLX без адреса ставит точку в дефолтный центр
// города или района. Десятки разных мест на одной точке — не скопление, а «адрес неизвестен». Такие точки не считаем
// ни в спросе, ни в конкурентах, ни в аренде рядом. Без импортов: используется и ingest (scripts/ingest/derive.ts), и «мир».

/** С этого числа точек на одной координате (до 5 знаков) координата считается запасной. */
export const PILE_MIN = 10;

const key = (lat: number, lon: number) => `${lat.toFixed(5)},${lon.toFixed(5)}`;

/** Координаты, на которых стоит ≥ min точек. */
export function pileCoords(points: readonly { lat: number; lon: number }[], min: number = PILE_MIN): Set<string> {
  const n = new Map<string, number>();
  for (const p of points) {
    const k = key(p.lat, p.lon);
    n.set(k, (n.get(k) ?? 0) + 1);
  }
  return new Set([...n].filter(([, c]) => c >= min).map(([k]) => k));
}

export const isOnPile = (piles: ReadonlySet<string>, lat: number, lon: number): boolean => piles.has(key(lat, lon));

/** Разделить точки на стоящие на своих координатах и на запасных. */
export function splitPiles<T extends { lat: number; lon: number }>(points: readonly T[], min: number = PILE_MIN): { kept: T[]; piled: T[]; piles: number } {
  const piles = pileCoords(points, min);
  const kept: T[] = [], piled: T[] = [];
  for (const p of points) (isOnPile(piles, p.lat, p.lon) ? piled : kept).push(p);
  return { kept, piled, piles: piles.size };
}
