"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { parseReason } from "@nuqta/places/band";
import type { PlaceTeaser } from "@nuqta/contracts";
import { Skeleton, cx, useLocale, useT } from "@nuqta/ui-kit";
import { ArrowRightIcon } from "@/components/icons";
import { MapView } from "@/components/map";
import { CardEnter } from "@/components/motion";
import { ScoreBar } from "@/components/place/ScoreBar";
import { BandLabel, ScoreMark } from "@/components/place/ScoreMark";
import { ScreenError } from "@/components/place/ScreenState";
import { useLoad } from "@/components/place/useLoad";
import { usePlaceLabels } from "@/components/place/usePlaceLabels";
import { useApi } from "@/lib/app/ApiProvider";
import { routes } from "@/lib/app/routes";
import { Page } from "./Page";
import { SearchForm, parseQuery, type Query } from "./SearchForm";

export function FindScreen() {
  const t = useT();
  const sp = useSearchParams();
  const query = useMemo(() => parseQuery(sp), [sp]);
  const key = sp.toString();
  const searched = query.mode === "pick" && query.format;
  return (
    <Page title={t("platform.nav.find")} lead={t("platform.find.lead")}>
      <div className="grid items-start gap-4 lg:grid-cols-[380px_minmax(0,1fr)] lg:gap-6">
        <div className="nq-panel p-4 lg:sticky lg:top-6 lg:p-5">
          <SearchForm key={key} initial={query} />
        </div>
        {searched ? <Results key={key} query={query} /> : <HowItWorks />}
      </div>
    </Page>
  );
}

function HowItWorks() {
  const t = useT();
  return (
    <ol className="grid gap-6 px-1 pt-2 lg:px-4 lg:pt-6">
      {([1, 2, 3] as const).map((n) => (
        <li key={n} className="flex gap-4">
          <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft font-medium text-accent-ink">{n}</span>
          <div>
            <h2 className="text-[18px] font-medium">{t(`platform.find.how${n}`)}</h2>
            <p className="mt-1 max-w-[52ch] text-[15px] leading-snug text-ink-2">{t(`platform.find.how${n}Text`)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Results({ query }: { query: Query }) {
  const t = useT();
  const api = useApi();
  const locale = useLocale();
  const [hot, setHot] = useState<string | undefined>();
  const format = query.format!;
  const res = useLoad(() => api.shortlist({ format, ...(query.district ? { districts: [query.district] } : {}), ...(query.rent ? { rentMaxUsd: query.rent } : {}) }), [locale]);
  if (res.status === "loading")
    return (
      <div aria-busy="true" className="flex flex-col gap-4">
        <Skeleton shape="block" height={260} className="rounded-card" />
        {[0, 1, 2].map((i) => <Skeleton key={i} shape="block" height={132} className="rounded-card" />)}
      </div>
    );
  if (res.status === "error") return <div className="nq-panel p-5"><ScreenError kind={res.kind} message={res.message} onRetry={res.retry} /></div>;
  const { places } = res.data;
  const pins = places.map((p) => ({ id: p.placeId, lng: p.lon, lat: p.lat, score: p.score, rank: p.n }));
  return (
    <section aria-label={t("chat.shortlist.title")} className="flex min-w-0 flex-col gap-4">
      <MapView
        center={[pins[0]!.lng, pins[0]!.lat]}
        fit={pins.map((p) => [p.lng, p.lat] as [number, number])}
        pins={pins}
        selectedId={hot ?? pins[0]!.id}
        onSelect={setHot}
        className="h-56 rounded-[22px] lg:h-80"
      />
      <ul className="flex flex-col gap-3">
        {places.map((p, i) => (
          <CardEnter key={p.placeId} index={i}>
            <li><Result p={p} best={i === 0} hot={hot === p.placeId} href={routes.place(p.placeId, format)} onHot={setHot} /></li>
          </CardEnter>
        ))}
      </ul>
    </section>
  );
}

function Result({ p, best, hot, href, onHot }: { p: PlaceTeaser; best: boolean; hot: boolean; href: string; onHot: (id?: string) => void }) {
  const t = useT();
  const lang = useLocale();
  const L = usePlaceLabels();
  const parsed = parseReason(p.reason, lang);
  return (
    <Link
      href={href}
      onPointerEnter={() => onHot(p.placeId)}
      onFocus={() => onHot(p.placeId)}
      className={cx("nq-panel block p-4 transition-shadow duration-150 lg:p-5", hot && "shadow-[inset_0_0_0_2px_var(--color-accent)]")}
    >
      <div className="flex items-start gap-3">
        <span className={cx("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full text-[14px] font-bold tabular-nums", best ? "bg-accent text-on-accent" : "bg-sunken")}>{p.n}</span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[17px] font-medium leading-snug">{L.title(p.title)}</h2>
          {p.areaLine && <p className="text-[14px] text-ink-2">{L.area(p.areaLine)}</p>}
          <BandLabel score={p.score} best={best} className="mt-1" />
        </div>
        <ScoreMark score={p.score} />
      </div>
      <div className="mt-2 pl-10">
        {parsed ? (
          <div className="grid gap-x-8 sm:grid-cols-2">
            {parsed.factors.map((f, k) => <ScoreBar key={f.label} label={L.plain(f.label)} value={f.value} index={k} dense />)}
          </div>
        ) : (
          <p className="text-[14px] text-ink-2">{L.plain(p.reason)}</p>
        )}
        {parsed?.rest && <p className="mt-1 text-[14px] text-ink-2">{L.plain(parsed.rest)}</p>}
        <span className="mt-2 inline-flex items-center gap-1.5 text-[15px] font-medium text-accent-ink">
          {t("place.sheet.more")} <ArrowRightIcon width={17} height={17} />
        </span>
      </div>
    </Link>
  );
}
