"use client";
import { cx } from "./cn";
import { Chip } from "./Chip";
import { useRovingSelect } from "./roving";

export interface ChipGroupProps<T extends string> {
  items: Array<{ value: T; label: string; count?: number | null }>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}

/** Ряд чипов с одним выбранным. Стрелки и Home/End двигают выбор; ряд листается вбок без полосы прокрутки. */
export function ChipGroup<T extends string>({ items, value, onChange, ariaLabel, className }: ChipGroupProps<T>) {
  const values = items.map((i) => i.value);
  const nav = useRovingSelect(values, value, onChange, "[role=radio]", { vertical: true, edges: true });
  return (
    <div ref={nav.ref} onKeyDown={nav.onKeyDown} role="radiogroup" aria-label={ariaLabel} className={cx("nq-hscroll flex gap-2", className)}>
      {items.map(({ value: v, label, count }) => {
        const on = v === value;
        return <Chip key={v} role="radio" label={label} count={count} selected={on} tabIndex={on ? 0 : -1} onClick={() => onChange(v)} />;
      })}
    </div>
  );
}
