"use client";
import type { Fact, Format, PlaceDetail } from "@nuqta/contracts";
import { Skeleton, useLocale, useT } from "@nuqta/ui-kit";
import { CardEnter } from "@/components/motion";
import { FactRow, KeyFactRow } from "./FactRow";
import { FormatIcon, MapPinIcon, PeopleIcon } from "./icons";
import { ScoreBar } from "./ScoreBar";
import { placeAddress } from "./address";
import { formatNumber } from "./format";
import { FACT_RADIUS_M } from "@/components/map/zone";
import { cleanListingTitle } from "./labels";
import { usePlaceLabels } from "./usePlaceLabels";
import { yandexMapsUrl } from "@/lib/app/routes";

/** Шапка шторки (видна в peek): формат, «Оценка N из 100», полный адрес (до 2 строк). Высота фиксирована — скелетон той же высоты. */
export const SHEET_HEADER_H = 118;

export function PlaceSheetHeader({ place, formatLabel }: { place: PlaceDetail | null; formatLabel?: string }) {
  const t = useT();
  const L = usePlaceLabels();
  if (!place)
    return (
      <div aria-busy="true" className="flex flex-col gap-3" style={{ height: SHEET_HEADER_H }}>
        <div className="flex justify-between">
          <Skeleton width={96} height={30} className="rounded-pill" />
          <Skeleton width={140} height={30} className="rounded-pill" />
        </div>
        <Skeleton width="75%" height={26} />
        <Skeleton width="50%" height={16} />
      </div>
    );
  const a = placeAddress(place);
  return (
    <div data-block="sheet-header" className="flex flex-col" style={{ height: SHEET_HEADER_H }}>
      <div className="flex h-7.5 items-center justify-between gap-2">
        {formatLabel ? <span className="inline-flex h-7.5 items-center rounded-pill bg-accent-soft px-3 text-[15px] font-medium text-accent-ink">{formatLabel}</span> : <span />}
        <span className="inline-flex h-7.5 items-center rounded-pill bg-accent-soft px-3 text-[15px] tabular-nums text-ink">{t("place.score", { n: place.score })}</span>
      </div>
      <h2 className="mt-3 line-clamp-2 text-balance text-[21px] font-bold leading-[26px]">{L.title(a.line1)}</h2>
      <div className="mt-0.5 flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate text-[15px] leading-snug text-ink-2" title={L.area(a.line2) ?? undefined}>{L.area(a.line2)}</p>
        <a
          href={yandexMapsUrl(place.lat, place.lon)}
          target="_blank"
          rel="noopener noreferrer"
          data-block="yandex-link"
          className="shrink-0 text-[15px] font-medium text-accent-ink underline decoration-1 underline-offset-4"
        >
          {t("place.sheet.yandex")}
        </a>
      </div>
    </div>
  );
}

/** Главные факты для half: сначала с меткой (tag), затем первые по секциям; максимум 3. */
export type KeyFact = { fact: Fact; section: PlaceDetail["sections"][number]["key"] };
export function keyFacts(place: PlaceDetail, n = 3): KeyFact[] {
  const all = place.sections.filter((s) => s.key !== "sources").flatMap((s) => s.facts.map((fact) => ({ fact, section: s.key })));
  const tagged = all.filter((k) => k.fact.tag);
  const rest = all.filter((k) => !k.fact.tag);
  return [...tagged, ...rest].slice(0, n);
}

/** Иконка строки факта по секции; «Что рядом» — иконка формата, под который считали оценку. */
function factIcon(section: KeyFact["section"], format?: Format) {
  if (section === "people") return <PeopleIcon />;
  if (section === "nearby") return <FormatIcon format={format ?? "minimarket"} />;
  return <MapPinIcon />;
}

export function PlaceSheetBody({ place, format }: { place: PlaceDetail; format?: Format }) {
  const L = usePlaceLabels();
  const t = useT();
  const locale = useLocale();
  const top = keyFacts(place);
  const topSet = new Set(top.map((k) => k.fact));
  return (
    <div className="flex flex-col gap-6">
      <CardEnter>
        <p data-block="sheet-verdict" className="text-[20px] font-bold leading-[1.25] text-accent">{place.verdict}</p>
        {place.searchZoneM && (
          <p data-block="sheet-zone" className="mt-3 flex gap-2.5 rounded-row bg-sunken px-3.5 py-3 text-[14px] leading-snug text-ink-2">
            <ZoneIcon />
            <span>{t("place.sheet.zone", { d: formatNumber(FACT_RADIUS_M, locale) })}</span>
          </p>
        )}
        <div data-block="sheet-facts" className="mt-3 border-t border-line pt-1">
          {top.map((k, i) => (
            <CardEnter key={k.fact.label} index={i + 1}>
              <KeyFactRow fact={k.fact} icon={factIcon(k.section, format)} divider={i > 0} />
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
                <ScoreBar key={c.key} label={L.plain(c.label)} value={c.value} index={i} />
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
                {s.list.map((it) =>
                  it.url ? (
                    // Объявление: заголовок ссылкой на OLX, под ним цена и площадь.
                    <li key={it.url} className="text-[15px]">
                      <a href={it.url} target="_blank" rel="noopener noreferrer" className="flex items-baseline justify-between gap-3 py-0.5 active:opacity-70">
                        <span className="min-w-0 truncate text-accent-ink underline decoration-accent/40 underline-offset-2" title={it.name}>{cleanListingTitle(it.name)}</span>
                        <span className="shrink-0 tabular-nums text-ink-2">{t("place.meters", { n: formatNumber(it.distanceM, locale) })}</span>
                      </a>
                      <span className="block text-[13px] tabular-nums text-ink-3">{it.category}</span>
                    </li>
                  ) : (
                    <li key={`${it.name}-${it.distanceM}`} className="flex items-baseline justify-between gap-3 text-[15px]">
                      <span className="min-w-0 truncate">{it.name}</span>
                      <span className="shrink-0 tabular-nums text-ink-2">{t("place.meters", { n: formatNumber(it.distanceM, locale) })}</span>
                    </li>
                  ),
                )}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

/** Пунктирный круг — как зона поиска на карте. */
export const ZoneIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" className="mt-px shrink-0 text-accent">
    <circle cx="9" cy="9" r="7.25" stroke="currentColor" strokeWidth={1.5} strokeDasharray="2.5 2.5" />
    <circle cx="9" cy="9" r="2" fill="currentColor" />
  </svg>
);
