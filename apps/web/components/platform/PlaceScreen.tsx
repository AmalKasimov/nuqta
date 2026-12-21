"use client";
// Страница места: вывод и оценка сверху, подробности разложены по вкладкам вместо одной длинной шторки.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Format, type PlaceDetail } from "@nuqta/contracts";
import { Button, Skeleton, Tabs, useLocale, useT } from "@nuqta/ui-kit";
import { useOpenThread } from "@/components/chat/useOpenThread";
import { ArrowRightIcon, BackIcon, CameraIcon, SparkIcon } from "@/components/icons";
import { MapView, placeZone } from "@/components/map";
import { placeAddress } from "@/components/place/address";
import { FactRow } from "@/components/place/FactRow";
import { formatNumber } from "@/components/place/format";
import { cleanListingTitle } from "@/components/place/labels";
import { keyFacts } from "@/components/place/PlaceSheetContent";
import { ScoreBar } from "@/components/place/ScoreBar";
import { BandLabel, ScoreMark } from "@/components/place/ScoreMark";
import { ScreenError } from "@/components/place/ScreenState";
import { useLoad } from "@/components/place/useLoad";
import { usePlaceLabels } from "@/components/place/usePlaceLabels";
import { useApi } from "@/lib/app/ApiProvider";
import { useBack } from "@/lib/app/back";
import { loadChecks } from "@/lib/app/checks";
import { routes, yandexMapsUrl } from "@/lib/app/routes";
import { Panel } from "./Page";

const TABS = ["overview", "people", "nearby", "rent"] as const;
type Tab = (typeof TABS)[number];
type Section = PlaceDetail["sections"][number];
const SECTIONS: Record<Exclude<Tab, "overview">, Section["key"][]> = { people: ["people", "district"], nearby: ["nearby", "demand"], rent: ["rent", "money"] };

export function PlaceScreen({ id }: { id: string }) {
  const t = useT();
  const api = useApi();
  const locale = useLocale();
  const sp = useSearchParams();
  const format = Format.safeParse(sp.get("format")).data;
  const res = useLoad(() => api.place(id, format), [id, format, locale]);
  const back = useBack(routes.find());
  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 pb-10 pt-3 sm:px-6 lg:px-9 lg:pt-7">
      <button type="button" onClick={back} className="-ml-1 inline-flex h-11 items-center gap-1 pr-3 text-[15px] text-ink-2 hover:text-ink">
        <BackIcon width={20} height={20} /> {t("place.back")}
      </button>
      {res.status === "loading" && (
        <div aria-busy="true" className="flex flex-col gap-4 pt-2">
          <Skeleton width="60%" height={34} />
          <Skeleton width="35%" height={18} />
          <Skeleton shape="block" height={360} className="mt-3 rounded-card" />
        </div>
      )}
      {res.status === "error" && <ScreenError kind={res.kind} message={res.message} onRetry={res.retry} />}
      {res.status === "ok" && <Ready place={res.data} format={format} />}
    </div>
  );
}

function Ready({ place, format }: { place: PlaceDetail; format?: Format }) {
  const t = useT();
  const L = usePlaceLabels();
  const locale = useLocale();
  const router = useRouter();
  const openThread = useOpenThread();
  const raw = useSearchParams().get("tab");
  const has = (k: Tab) => k === "overview" || place.sections.some((s) => SECTIONS[k].includes(s.key) && (s.facts.length || s.list?.length));
  const tabs = TABS.filter(has);
  const tab = tabs.find((x) => x === raw) ?? "overview";
  const a = placeAddress(place);
  // Свой адрес показываем так, как его ввёл человек.
  const title = loadChecks().find((c) => c.placeId === place.placeId)?.title ?? L.title(a.line1);
  return (
    <>
      <header className="flex items-start justify-between gap-4 pt-1">
        <div className="min-w-0">
          <h1 className="text-balance text-[26px] font-medium leading-[1.15] tracking-[-0.015em] lg:text-[34px]">{title}</h1>
          <p className="mt-1.5 text-[15px] text-ink-2">
            {[L.area(a.line2), format ? t(`chat.format.${format}`) : null].filter(Boolean).join(" · ")}
          </p>
          <BandLabel score={place.score} verdict={place.verdict} className="mt-2" />
        </div>
        <ScoreMark score={place.score} size="lg" className="pt-1" />
      </header>
      <Tabs<Tab>
        className="mt-4"
        ariaLabel={t("platform.place.tabs")}
        value={tab}
        onChange={(v) => router.replace(routes.place(place.placeId, format, v === "overview" ? undefined : v), { scroll: false })}
        items={tabs.map((value) => ({ value, label: t(`platform.place.${value}`) }))}
      />
      <div className="mt-5 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-5">
        <div className="flex min-w-0 flex-col gap-4">
          {tab === "overview" ? (
            <>
              <Panel>
                <p className="text-[19px] font-medium leading-snug">{place.verdict}</p>
                <div className="mt-2">{keyFacts(place, 4).map((k) => <FactRow key={`${k.section}-${k.fact.label}`} fact={k.fact} />)}</div>
              </Panel>
              <Panel title={t("place.sheet.components")}>
                <div className="grid gap-x-10 sm:grid-cols-2">
                  {place.components.map((c, i) => <ScoreBar key={c.key} label={L.plain(c.label)} value={c.value} index={i} />)}
                </div>
              </Panel>
            </>
          ) : (
            place.sections.filter((s) => SECTIONS[tab].includes(s.key)).map((s) => <SectionPanel key={s.key} s={s} />)
          )}
        </div>
        <aside className="flex flex-col gap-4 lg:sticky lg:top-6">
          <div className="nq-panel overflow-hidden p-1.5">
            <MapView center={[place.lon, place.lat]} zoom={15} pins={[{ id: place.placeId, lng: place.lon, lat: place.lat, score: place.score }]} selectedId={place.placeId} zone={placeZone(place)} className="h-52 rounded-[17px] lg:h-64" />
            <div className="flex items-start justify-between gap-4 px-3 py-3 text-[14px] leading-snug">
              <span className="text-ink-2">{place.searchZoneM ? t("place.sheet.zoneShort", { d: formatNumber(place.searchZoneM, locale) }) : t("platform.place.exact")}</span>
              <a href={yandexMapsUrl(place.lat, place.lon)} target="_blank" rel="noopener noreferrer" className="shrink-0 font-medium text-accent-ink underline underline-offset-4">{t("place.sheet.yandex")}</a>
            </div>
          </div>
          <Panel title={t("platform.place.next")}>
            <p className="-mt-1 mb-4 text-[15px] leading-snug text-ink-2">{t("platform.place.nextText")}</p>
            <div className="flex flex-col gap-2">
              {place.measurement ? (
                <Button fullWidth size="lg" iconRight={<ArrowRightIcon width={18} height={18} />} onClick={() => router.push(routes.measurement(place.measurement!.measurementId))}>{t("place.order.open")}</Button>
              ) : (
                <Button fullWidth size="lg" iconLeft={<CameraIcon width={20} height={20} />} onClick={() => router.push(routes.order(place.placeId))}>{t("place.sheet.checkFlow")}</Button>
              )}
              <Button fullWidth variant="secondary" iconLeft={<SparkIcon width={17} height={17} className="text-accent" />} onClick={() => void openThread(place.placeId, place.measurement?.measurementId, format)}>{t("place.sheet.ask")}</Button>
              <Link href={routes.cameras()} className="flex h-11 items-center justify-center text-[15px] font-medium text-accent-ink">{t("platform.place.tryCamera")}</Link>
            </div>
          </Panel>
        </aside>
      </div>
    </>
  );
}

function SectionPanel({ s }: { s: Section }) {
  const t = useT();
  const locale = useLocale();
  if (!s.facts.length && !s.list?.length) return null;
  const far = (m: number) => <span className="shrink-0 tabular-nums text-ink-2">{t("place.meters", { n: formatNumber(m, locale) })}</span>;
  return (
    <Panel title={s.title}>
      {s.facts.map((f, i) => <FactRow key={f.label} fact={f} divider={i > 0} />)}
      {s.list && s.list.length > 0 && (
        <ul className="mt-2 divide-y divide-line border-t border-line text-[15px]">
          {s.list.map((it) => (
            <li key={it.url ?? `${it.name}-${it.distanceM}`} className="flex items-baseline justify-between gap-4 py-2.5">
              <span className="min-w-0">
                {it.url ? <a href={it.url} target="_blank" rel="noopener noreferrer" className="text-accent-ink underline underline-offset-4">{cleanListingTitle(it.name)}</a> : it.name}
                {it.url && <span className="block text-[14px] tabular-nums text-ink-2">{it.category}</span>}
              </span>
              {far(it.distanceM)}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
