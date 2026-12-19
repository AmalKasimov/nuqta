/** Процентиль 0–100 по городу: доля значений строго меньше + половина равных (mid-rank), округлено до целого. */
export function percentileRanks(values: readonly number[]): number[] {
  const n = values.length;
  if (n === 0) return [];
  const sorted = [...values].sort((a, b) => a - b);
  const first = new Map<number, number>();
  const count = new Map<number, number>();
  sorted.forEach((v, i) => {
    if (!first.has(v)) first.set(v, i);
    count.set(v, (count.get(v) ?? 0) + 1);
  });
  return values.map((v) => {
    const below = first.get(v) ?? 0;
    const equal = count.get(v) ?? 1;
    return Math.round(((below + (equal - 1) / 2) / Math.max(n - 1, 1)) * 100);
  });
}
