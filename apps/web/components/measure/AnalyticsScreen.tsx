"use client";
// S11 — детальная аналитика замера (refs/batch/b7-analytics.png): табы Поток · Люди · Машины · Время,
// на каждом вывод одной строкой (считается из данных), большой график и плитки 2×2.
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import type { Fact, MeasurementDetail } from "@nuqta/contracts";
import { Badge, Card, SegmentedControl, Skeleton, ease, useLocale, useReducedMotion, useT } from "@nuqta/ui-kit";
import { CardEnter } from "@/components/motion";
import { Glow } from "@/components/shell";
import { routes } from "@/lib/app/routes";
import { Bars } from "./Bars";
import { LineChart } from "./LineChart";
import { MeasureHeader } from "./MeasureHeader";
import { ErrorState, bandText } from "./MeasurementScreen";
import { KPI, factMissing, factUnit, factValue, formatNumber, hasData, hourOf, hourRange, mergedSeries, peakIndex, pct, quietIndex, topBy, weekdayVsWeekend } from "./stats";
import { TABS, type Tab } from "./tabs";
import { useDays, useMeasurement, useMeasurementPlace } from "./useMeasurement";

const CHART_H = 200;
/** Сколько моделей машин помещается столбиками на 390 px. */
const CAR_BARS = 6;

export function AnalyticsScreen({ id, initialTab }: { id: string; initialTab: Tab }) {
  const { res, retry } = useMeasurement(id);
  const place = useMeasurementPlace(res.state === "ready" ? res.data.placeId : undefined);
  const t = useT();
  const days = useDays();
  const router = useRouter();
  const reduced = useReducedMotion();
  const [tab, setTab] = useState<Tab>(initialTab);
  const change = (next: Tab) => {
    setTab(next);
    router.replace(routes.analytics(id, next), { scroll: false });
  };

  return (
    <div className="relative mx-auto w-full max-w-[560px] px-[var(--screen-pad)] pb-12">
      <Glow />
      <div className="relative z-10">
        {res.state === "error" && <ErrorState message={res.message} onRetry={res.notFound ? undefined : retry} />}
        {res.state !== "error" && (
          <>
            <MeasureHeader
              align="left"
              back={routes.measurement(id)}
              title={t("measure.analytics.title")}
              lines={
                res.state === "ready"
                  ? [t("measure.analytics.subtitle", { place: place?.title ?? res.data.placeTitle, days: days(res.data.days) }), ...(place ? [place.areaLine] : [])]
                  : [<Skeleton key="s" width="60%" />]
              }
              badge={res.state === "ready" && res.data.demo ? <Badge variant="neutral">{t("measure.demo")}</Badge> : undefined}
            />
            <div className="nq-hscroll -mx-[var(--screen-pad)] mt-5 px-[var(--screen-pad)]">
              <SegmentedControl<Tab>
                ariaLabel={t("measure.analytics.tabsLabel")}
                value={tab}
                onChange={change}
                fullWidth={false}
                className="min-w-full"
                items={TABS.map((v) => ({ value: v, label: t(`measure.analytics.tabs.${v}`) }))}
              />
            </div>
            {res.state === "loading" ? (
              <TabSkeleton />
            ) : (
              // Старый и новый таб в одной ячейке сетки: высота не схлопывается, скролл не прыгает.
              <div className="mt-6 grid">
                <AnimatePresence initial={false}>
                  <motion.div
                    key={tab}
                    className="[grid-area:1/1]"
                    initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: reduced ? 0 : 0.22, ease: ease.out }}
                  >
                    <TabBody tab={tab} m={res.data} />
                  </motion.div>
                </AnimatePresence>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

type Tile = { label: string; value: string; unit?: string } | null;
const tileOf = (f: Fact | undefined, locale: "ru" | "uz"): Tile => (f && !factMissing(f) ? { label: f.label, value: factValue(f, locale), unit: factUnit(f) } : null);

function TabBody({ tab, m }: { tab: Tab; m: MeasurementDetail }) {
  const t = useT();
  const locale = useLocale();
  const k = (i: number) => m.kpis[i];
  const merged = mergedSeries(m.hourly);
  const peakI = peakIndex(merged);
  const quietI = quietIndex(merged);
  const hours = (n: number) => Array.from({ length: n }, (_, i) => String(hourOf(i)));
  const quietTile: Tile = quietI !== null ? { label: t("measure.analytics.flow.quiet"), value: hourRange(quietI) } : null;

  let headline: string | null = null;
  let chart: ReactNode = null;
  let chartLabel = "";
  let tiles: Tile[] = [];

  if (tab === "flow") {
    const cmp = weekdayVsWeekend(m.hourly);
    headline = cmp
      ? cmp.pct === 0
        ? t("measure.analytics.flow.equal")
        : t(cmp.stronger === "weekday" ? "measure.analytics.flow.weekdayStronger" : "measure.analytics.flow.weekendStronger", { n: cmp.pct })
      : null;
    chartLabel = t("measure.analytics.flow.chart");
    if (hasData(m.hourly.weekday) || hasData(m.hourly.weekend)) {
      const n = m.hourly.weekday.length;
      chart = (
        <LineChart
          height={CHART_H}
          ariaLabel={chartLabel}
          series={[
            { values: m.hourly.weekday, tone: "accent", label: t("measure.segment.weekday") },
            { values: m.hourly.weekend, tone: "muted", label: t("measure.segment.weekend") },
          ]}
          xLabels={Array.from({ length: n }, (_, i) => i)
            .filter((i) => i % 2 === 0)
            .map((i) => ({ index: i, text: String(hourOf(i)) }))}
        />
      );
    }
    tiles = [tileOf(k(KPI.peak), locale), quietTile, tileOf(k(KPI.foodCluster), locale), tileOf(k(KPI.weekday), locale)];
  }

  if (tab === "people") {
    const top = topBy(m.audience, (a) => a.share);
    if (top) {
      headline =
        m.womenShare !== null
          ? t("measure.analytics.people.headline", { n: pct(m.womenShare), band: bandText(top.ageBand) })
          : t("measure.analytics.people.headlineNoGender", { band: bandText(top.ageBand) });
    }
    chartLabel = t("measure.analytics.people.chart");
    if (m.audience.length) {
      chart = (
        <div className="pt-7">
          <Bars
            values={m.audience.map((a) => a.share)}
            highlight={top ? m.audience.indexOf(top) : null}
            topLabels={m.audience.map((a) => `${pct(a.share)}%`)}
            labels={m.audience.map((a) => bandText(a.ageBand))}
            height={CHART_H - 40}
            gap={16}
            ariaLabel={chartLabel}
          />
        </div>
      );
    }
    tiles = [
      m.womenShare !== null ? { label: t("measure.analytics.people.women"), value: `${pct(m.womenShare)}%` } : null,
      m.womenShare !== null ? { label: t("measure.analytics.people.men"), value: `${100 - pct(m.womenShare)}%` } : null,
      top ? { label: t("measure.analytics.people.topAge"), value: t("measure.ageBand", { band: bandText(top.ageBand) }) } : null,
      tileOf(k(KPI.weekend), locale),
    ];
  }

  if (tab === "cars") {
    const carsKpi = k(KPI.carsPerDay);
    const top = topBy(m.cars, (c) => c.share);
    if (top && carsKpi && !factMissing(carsKpi)) headline = t("measure.analytics.cars.headline", { cars: factValue(carsKpi, locale), model: top.model });
    chartLabel = t("measure.analytics.cars.chart");
    const shown = [...m.cars].sort((a, b) => b.share - a.share).slice(0, CAR_BARS);
    if (shown.length) {
      chart = (
        <div className="pt-7">
          <Bars
            values={shown.map((c) => c.share)}
            highlight={top ? shown.indexOf(top) : null}
            topLabels={shown.map((c) => `${pct(c.share)}%`)}
            labels={shown.map((c) => c.model)}
            height={CHART_H - 40}
            gap={6}
            ariaLabel={chartLabel}
          />
        </div>
      );
    }
    const top3 = [...m.cars].sort((a, b) => b.share - a.share).slice(0, 3);
    tiles = [
      tileOf(carsKpi, locale),
      tileOf(m.incomeIndex, locale),
      top ? { label: t("measure.analytics.cars.topModel"), value: `${top.model} ${pct(top.share)}%` } : null,
      top3.length === 3 ? { label: t("measure.analytics.cars.top3"), value: `${pct(top3.reduce((s, c) => s + c.share, 0))}%` } : null,
    ];
  }

  if (tab === "time") {
    if (peakI !== null && quietI !== null) headline = t("measure.analytics.time.headline", { peak: hourRange(peakI), quiet: hourRange(quietI) });
    chartLabel = t("measure.analytics.time.chart");
    // Столбики — будни (реальные люди в час); выделен общий пиковый час недели, как в KPI бэкенда.
    const wd = hasData(m.hourly.weekday) ? m.hourly.weekday : m.hourly.weekend;
    if (peakI !== null && wd[peakI] !== null) {
      chart = (
        <div className="pt-9">
          <Bars
            values={wd}
            highlight={peakI}
            highlightLabel={t("measure.perHour", { n: formatNumber(wd[peakI] ?? 0, locale), h: hourRange(peakI) })}
            labels={hours(wd.length)}
            height={CHART_H - 50}
            gap={3}
            ariaLabel={chartLabel}
          />
        </div>
      );
    }
    tiles = [
      peakI !== null ? { label: k(KPI.peak)?.label ?? "", value: hourRange(peakI) } : null,
      quietTile,
      { label: t("measure.analytics.time.noDataHours"), value: formatNumber(m.quality.hoursNoData, locale) },
      { label: t("measure.analytics.time.cameraOk"), value: `${formatNumber(m.quality.cameraOkPct, locale)}%` },
    ];
  }

  const shown = tiles.filter((x): x is NonNullable<Tile> => x !== null);
  if (!headline && !chart && !shown.length) return <p className="text-[17px] text-ink-2">{t("measure.analytics.noData")}</p>;

  return (
    <div className="flex flex-col gap-4">
      <CardEnter>
        <h2 data-block="an-headline" className="text-[24px] font-bold leading-tight">{headline ?? t("measure.analytics.noData")}</h2>
      </CardEnter>
      {chart && (
        <CardEnter index={1}>
          <Card data-block="an-chart">
            <p className="mb-4 text-[16px] text-ink-2">{chartLabel}</p>
            {chart}
          </Card>
        </CardEnter>
      )}
      {shown.length > 0 && (
        <div data-block="an-kpis" className="grid grid-cols-2 gap-3">
          {shown.map((x, i) => (
            <CardEnter key={x.label} index={2 + i}>
              <Card data-block={i === 0 ? "an-kpi-first" : undefined} className="flex h-full min-h-[120px] flex-col justify-between gap-2">
                <p className="text-[15px] leading-snug text-ink-2">{x.label}</p>
                <p className="text-[24px] font-bold leading-tight tabular-nums [overflow-wrap:anywhere]">
                  {x.value}
                  {x.unit && <span className="block text-[15px] font-medium text-ink-2">{x.unit}</span>}
                </p>
              </Card>
            </CardEnter>
          ))}
        </div>
      )}
    </div>
  );
}

function TabSkeleton() {
  return (
    <div aria-busy="true" className="mt-6 flex flex-col gap-4">
      <Skeleton width="80%" height={30} />
      <Skeleton shape="block" height={CHART_H + 110} className="rounded-card" />
      <div className="grid grid-cols-2 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} shape="block" height={120} className="rounded-card" />
        ))}
      </div>
    </div>
  );
}

