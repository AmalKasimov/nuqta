// Похоже, линию у двери поставили неверно. Ноль вошедших выглядит как «никто не зашёл», и ошибку замечают вечером.
import type { Tally } from "./counter";

export type Doubt = "noDoor" | "reversed" | "noPassers";
/** Столько прохожих без единого прохода через дверь: заходит и мало людей, поэтому текст спрашивает, а не утверждает. */
const PASSERS = 20;
const DOOR = 5;

export function lineDoubt(tally: Tally, passed: number): Doubt | null {
  const { in: entered, out: left } = tally.person;
  if (entered === 0 && left >= DOOR) return "reversed";
  if (entered + left === 0 && passed >= PASSERS) return "noDoor";
  if (passed === 0 && entered + left >= DOOR) return "noPassers";
  return null;
}
