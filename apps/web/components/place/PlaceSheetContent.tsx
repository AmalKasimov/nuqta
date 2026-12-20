"use client";
import type { Fact, PlaceDetail } from "@nuqta/contracts";
import { Skeleton, useLocale, useT } from "@nuqta/ui-kit";
import { CardEnter } from "@/components/motion";
import { FactRow } from "./FactRow";
import { ScoreBar } from "./ScoreBar";
import { placeAddress } from "./address";
import { formatNumber } from "./format";

/** Шапка шторки (видна в peek): формат, «Оценка N из 100», полный адрес. Высота фиксирована — скелетон той же высоты. */
export const SHEET_HEADER_H = 112;

export function PlaceSheetHeader({ place, formatLabel }: { place: PlaceDetail | null; formatLabel?: string }) {
  const t = useT();
  if (!place)
    return (
      <div aria-busy="true" className="flex flex-col gap-3" style={{ height: SHEET_HEADER_H }}>
        <div className="flex justify-between">
          <Skeleton width={96} height={32} className="rounded-pill" />
          <Skeleton width={140} height={32} className="rounded-pill" />
        </div>
        <Skeleton width="75%" height={26} />
        <Skeleton width="50%" height={16} />
      </div>
    );
  const a = placeAddress(place);
  return (
    <div data-block="sheet-header" className="flex flex-col" style={{ height: SHEET_HEADER_H }}>
      <div className="flex h-8 items-center justify-between gap-2">
        {formatLabel ? <span className="inline-flex h-8 items-center rounded-pill bg-accent-soft px-3 text-[15px] font-medium text-accent-ink">{formatLabel}</span> : <span />}
        <span className="inline-flex h-8 items-center rounded-pill bg-accent-soft px-3 text-[15px] tabular-nums text-ink">{t("place.score", { n: place.score })}</span>
      </div>
      <h2 className="mt-3 truncate text-[22px] font-bold leading-[1.2]">{a.line1}</h2>
      {a.line2 && <p className="mt-1 truncate text-[16px] text-ink-2">{a.line2}</p>}
    </div>
  );
}

/** Главные факты для half: сначала с меткой (tag), затем первые по секциям; максимум 3. */
export function keyFacts(place: PlaceDetail, n = 3): Fact[] {
  const all = place.sections.filter((s) => s.key !== "sources").flatMap((s) => s.facts);
  const tagged = all.filter((f) => f.tag);
  const rest = all.filter((f) => !f.tag);
  return [...tagged, ...rest].slice(0, n);
}

export function PlaceSheetBody({ place }: { place: PlaceDetail }) {
  const t = useT();
  const locale = useLocale();
  const top = keyFacts(place);
  const topSet = new Set(top);
  return (
    <div className="flex flex-col gap-6">
      <CardEnter>
        <p data-block="sheet-verdict" className="text-[22px] font-bold leading-[1.2] text-accent">{place.verdict}</p>
        <div data-block="sheet-facts" className="mt-3 border-t border-line">
          {top.map((f, i) => (
            <CardEnter key={f.label} index={i + 1}>
              <FactRow fact={f} divider={i > 0} />
            </CardEnter>
          ))}
        </div>
      </CardEnter>

      {place.components.length > 0 && (
        <CardEnter index={4}>
          <section className="rounded-card bg-sunken p-5">
            <h3 className="text-[18px] font-bold">{t("place.sheet.components")}</h3>
            <div className="mt-2">
              {place.components.map((c, i) => (
                <ScoreBar key={c.key} label={c.label} value={c.value} index={i} />
              ))}
            </div>
          </section>
        </CardEnter>
      )}

      {place.sections.map((s) => {
        const facts = s.facts.filter((f) => !topSet.has(f));
        if (facts.length === 0 && !s.list?.length) return null;
        return (
          <section key={s.key}>
            <h3 className="text-[18px] font-bold">{s.title}</h3>
            <div className="mt-1">
              {facts.map((f, i) => (
                <FactRow key={f.label} fact={f} divider={i > 0} />
              ))}
            </div>
            {s.list && s.list.length > 0 && (
              <ul className="mt-2 flex flex-col gap-1 rounded-row bg-sunken p-4">
                {s.list.map((it) => (
                  <li key={`${it.name}-${it.distanceM}`} className="flex items-baseline justify-between gap-3 text-[15px]">
                    <span className="min-w-0 truncate">{it.name}</span>
                    <span className="shrink-0 tabular-nums text-ink-2">{t("place.meters", { n: formatNumber(it.distanceM, locale) })}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
