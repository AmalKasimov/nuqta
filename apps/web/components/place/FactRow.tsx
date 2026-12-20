"use client";
import type { Fact, SourceRef } from "@nuqta/contracts";
import { cx, useLocale, useT } from "@nuqta/ui-kit";
import { formatAsOf, formatFactValue } from "./format";

/** Подпись источника: «SIAT · 2025». */
export function SourceLine({ source, className }: { source: SourceRef; className?: string }) {
  const t = useT();
  const locale = useLocale();
  return <span className={cx("text-[13px] text-ink-3", className)}>{t("place.source", { name: source.name, date: formatAsOf(source.asOf, locale) })}</span>;
}

const toneClass = { good: "text-success-ink", bad: "text-danger", neutral: "text-ink-2" } as const;

/** Строка факта: значение + подпись, справа метка (tag), снизу источник и дата. */
export function FactRow({ fact, divider = true }: { fact: Fact; divider?: boolean }) {
  const locale = useLocale();
  return (
    <div className={cx("flex flex-col gap-1 py-3", divider && "border-t border-line")}>
      <p className="text-[16px] leading-snug">
        <span className="font-medium tabular-nums">{formatFactValue(fact, locale)}</span> <span className="text-ink-2">{fact.label}</span>
      </p>
      <p className="text-[13px] leading-snug">
        {fact.tag && <span className={cx("font-medium", toneClass[fact.tag.tone])}>{fact.tag.text} · </span>}
        <SourceLine source={fact.source} />
      </p>
    </div>
  );
}
