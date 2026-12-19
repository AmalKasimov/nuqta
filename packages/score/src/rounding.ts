/** Округление скора: половина вниз (76,5 → 76) — контроль docs/08 §3, решение 20.12. Явно, не Math.round. */
export function roundHalfDown(x: number): number {
  const clean = Math.round(x * 1e6) / 1e6; // убираем шум float (76.50000000000001)
  return Math.ceil(clean - 0.5);
}
