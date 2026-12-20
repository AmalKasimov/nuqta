"use client";
import type { ReactNode } from "react";
import type { Fact, SourceRef } from "@nuqta/contracts";
import { cx, useLocale, useT } from "@nuqta/ui-kit";
import { formatAsOf, formatFactValue, shortSource } from "./format";
import { usePlaceLabels } from "./usePlaceLabels";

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
  const L = usePlaceLabels();
  return (
    <div className={cx("flex flex-col gap-1 py-3", divider && "border-t border-line")}>
      <p className="text-[16px] leading-snug">
        <span className="font-medium tabular-nums">{formatFactValue(fact, locale)}</span> <span className="text-ink-2">{L.plain(fact.label)}</span>
      </p>
      <p className="text-[13px] leading-snug">
        {fact.tag && <span className={cx("font-medium", toneClass[fact.tag.tone])}>{L.plain(fact.tag.text)} · </span>}
        <SourceLine source={fact.source} />
      </p>
    </div>
  );
}

/** Плотная строка главного факта (шторка S6): плитка-иконка; значение + подпись; ниже короткий источник и метка справа. */
export function KeyFactRow({ fact, icon, divider = true }: { fact: Fact; icon: ReactNode; divider?: boolean }) {
  const locale = useLocale();
  const L = usePlaceLabels();
  return (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
        {icon}
      </span>
      <div className={cx("min-w-0 flex-1 py-2", divider && "border-t border-line")}>
        <p className="text-[15px] leading-snug [overflow-wrap:break-word]">
          <span className="font-medium tabular-nums">{formatFactValue(fact, locale)}</span> <span className="text-ink-2">{L.plain(fact.label)}</span>
        </p>
        <p className="flex items-baseline justify-between gap-3 text-[12px] leading-snug">
          <span className="min-w-0 truncate text-ink-3">{shortSource(fact.source.name, fact.source.asOf)}</span>
          {fact.tag && <span className={cx("shrink-0 truncate", toneClass[fact.tag.tone])}>{L.plain(fact.tag.text)}</span>}
        </p>
      </div>
    </div>
  );
}
