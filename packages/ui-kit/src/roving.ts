"use client";
import { useRef, type KeyboardEvent } from "react";

type Step = "next" | "prev" | "first" | "last";

const STEPS: Record<string, Step> = {
  ArrowRight: "next",
  ArrowLeft: "prev",
  ArrowDown: "next",
  ArrowUp: "prev",
  Home: "first",
  End: "last",
};

/**
 * Выбор стрелками внутри группы (radiogroup, tablist): меняет значение и переводит фокус
 * на новый элемент. `vertical` — реагировать ли на ↑/↓, `edges` — на Home/End.
 */
export function useRovingSelect<T>(
  values: readonly T[],
  current: T,
  onSelect: (v: T) => void,
  itemSelector: string,
  opts: { vertical?: boolean; edges?: boolean } = {},
) {
  const ref = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = STEPS[e.key];
    if (!step) return;
    if (!opts.vertical && (e.key === "ArrowUp" || e.key === "ArrowDown")) return;
    if (!opts.edges && (step === "first" || step === "last")) return;
    const n = values.length;
    if (n === 0) return;
    const at = values.indexOf(current);
    const target = step === "first" ? 0 : step === "last" ? n - 1 : (at + (step === "next" ? 1 : -1) + n) % n;
    e.preventDefault();
    onSelect(values[target] as T);
    ref.current?.querySelectorAll<HTMLElement>(itemSelector).item(target)?.focus();
  };
  return { ref, onKeyDown };
}
