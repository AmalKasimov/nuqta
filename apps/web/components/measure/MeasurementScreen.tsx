"use client";
// S10 — результат замера (refs/batch/b6-measure-v2.png). Все числа и подписи — из MeasurementDetail (docs/08).
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MeasurementDetail } from "@nuqta/contracts";
import { Badge, Button, Card, SegmentedControl, Skeleton, useLocale, useT, useToast } from "@nuqta/ui-kit";
import { CardEnter, Pulse } from "@/components/motion";
import { Glow } from "@/components/shell";
import { NuqtaApiError } from "@/lib/api";
import { useApi } from "@/lib/app/ApiProvider";
import { routes } from "@/lib/app/routes";
import { Bars } from "./Bars";
import { MeasureHeader } from "./MeasureHeader";
import { KPI, factMissing, factText, factUnit, factValue, formatNumber, hasData, hourOf, hourRange, measurementDay, peakIndex, pct, topBy } from "./stats";
import { useDays, useMeasurement, useMeasurementPlace, useShortDate, type MeasurementPlace } from "./useMeasurement";

type Segment = "weekday" | "weekend";
const FLOW_CHART_H = 150;
const CARS_CHART_H = 110;
const CAR_BARS = 5;

/** «25-44» → «25–44» без переноса по тире. */
export const bandText = (band: string) => band.replace("-", "\u2060–\u2060");

export function MeasurementScreen({ id }: { id: string }) {
  const { res, retry, replace } = useMeasurement(id);
  const place = useMeasurementPlace(id);
  return (
    <div className="relative mx-auto w-full max-w-[560px] px-[var(--screen-pad)] pb-12">
      <Glow />
      <div className="relative z-10">
        {res.state === "loading" && <LoadingState />}
        {res.state === "error" && <ErrorState message={res.message} onRetry={res.notFound ? undefined : retry} />}
        {res.state === "ready" && <Ready m={res.data} place={place} onReplace={replace} />}
      </div>
    </div>
  );
}

function Ready({ m, place, onReplace }: { m: MeasurementDetail; place: MeasurementPlace | null; onReplace: (m: MeasurementDetail) => void }) {
  const t = useT();
  const days = useDays();
  const status = t(`measure.status.${m.status}`);
  const lines: ReactNode[] = [];
  if (place?.address) lines.push(place.address);
  lines.push(t("measure.subtitle", { days: days(m.days), status: status.startsWith("measure.") ? m.status : status }));
  return (
    <>
      <MeasureHeader title={place?.title ?? m.placeTitle} lines={lines} badge={m.demo ? <Badge variant="neutral">{t("measure.demo")}</Badge> : undefined} />
      <div className="mt-4">{m.status === "done" ? <Result m={m} place={place} /> : <Pending m={m} onReplace={onReplace} />}</div>
    </>
  );
}

function Result({ m, place }: { m: MeasurementDetail; place: MeasurementPlace | null }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [seg, setSeg] = useState<Segment>(hasData(m.hourly.weekday) ? "weekday" : "weekend");
  const weekday = m.kpis[KPI.weekday];
  const weekend = m.kpis[KPI.weekend];
  const peak = m.kpis[KPI.peak];
  const cars = m.kpis[KPI.carsPerDay];
  const current = seg === "weekday" ? weekday : weekend;
  const other = seg === "weekday" ? weekend : weekday;
  const series = m.hourly[seg];
  const hi = peakIndex(series);
  const scale = Math.max(1, ...m.hourly.weekday.map((v) => v ?? 0), ...m.hourly.weekend.map((v) => v ?? 0));
  const both = hasData(m.hourly.weekday) && hasData(m.hourly.weekend);
  const topAge = topBy(m.audience, (a) => a.share);
  const restAge = m.audience.filter((a) => a !== topAge);
  const topCars = m.cars.slice(0, CAR_BARS);
  let i = 0;

  const summary =
    !factMissing(peak) && !factMissing(weekday)
      ? t("measure.summary", { peak: factValue(peak!, locale), weekday: factText(weekday!, locale) })
      : !factMissing(peak)
        ? t("measure.summaryWeekendOnly", { peak: factValue(peak!, locale) })
        : null;

  return (
    <div className="flex flex-col gap-4">
      {summary && (
        <CardEnter index={i++}>
          <p className="rounded-card bg-accent-soft px-5 py-4 text-[18px] leading-snug">{summary}</p>
        </CardEnter>
      )}

      {both && (
        <CardEnter index={i++} className="mx-auto w-full max-w-[340px]">
          <SegmentedControl<Segment>
            ariaLabel={t("measure.segment.label")}
            value={seg}
            onChange={setSeg}
            items={[
              { value: "weekday", label: t("measure.segment.weekday") },
              { value: "weekend", label: t("measure.segment.weekend") },
            ]}
          />
        </CardEnter>
      )}

      <CardEnter index={i++}>
        <Card>
          {current && !factMissing(current) ? (
            <>
              <p className="text-[28px] font-bold leading-tight tabular-nums">
                {factValue(current, locale)} <span className="text-[17px] font-medium text-ink-2">{factUnit(current)}</span>
              </p>
              <p className="text-[15px] text-ink-2">{current.label}</p>
              {other && !factMissing(other) && (
                <p className="text-[15px] text-ink-2">
                  {other.label}: <span className="tabular-nums">{factText(other, locale)}</span>
                </p>
              )}
            </>
          ) : (
            <p className="text-[17px] text-ink-2">{t("measure.noData")}</p>
          )}
          <div className="mt-4 pt-9">
            <Bars
              values={series}
              max={scale}
              highlight={hi}
              highlightLabel={hi !== null ? t("measure.perHour", { n: formatNumber(series[hi] ?? 0, locale), h: hourRange(hi) }) : undefined}
              labels={series.map((_, k) => String(hourOf(k)))}
              height={FLOW_CHART_H}
              gap={3}
              ariaLabel={t("measure.hourlyAria", { segment: t(`measure.segment.${seg}`) })}
            />
          </div>
        </Card>
      </CardEnter>

      {m.womenShare !== null && (
        <CardEnter index={i++}>
          <section className="rounded-card bg-accent p-5 text-on-accent">
            <p className="text-[28px] font-bold leading-tight">{t("measure.women", { n: pct(m.womenShare) })}</p>
            <div className="mt-3 flex h-11 overflow-hidden rounded-pill text-[17px] font-bold">
              <span className="flex items-center justify-center bg-on-accent text-accent" style={{ width: `${pct(m.womenShare)}%` }}>
                {pct(m.womenShare)}%
              </span>
              <span className="flex flex-1 items-center justify-center bg-accent-soft text-accent-ink">{100 - pct(m.womenShare)}%</span>
            </div>
            <div className="mt-1.5 flex justify-between text-[15px]">
              <span>{t("measure.womenShort")}</span>
              <span>{t("measure.menShort")}</span>
            </div>
          </section>
        </CardEnter>
      )}

      {(topCars.length > 0 || (cars && !factMissing(cars))) && (
        <CardEnter index={i++}>
          <Card>
            {cars && !factMissing(cars) && (
              <>
                <p className="text-[28px] font-bold leading-tight tabular-nums">
                  {factValue(cars, locale)} <span className="text-[17px] font-medium text-ink-2">{factUnit(cars)}</span>
                </p>
                <p className="text-[15px] text-ink-2">{cars.label}</p>
              </>
            )}
            {topCars.length > 0 && (
              <div className="mt-4 pt-6">
                <Bars
                  values={topCars.map((c) => c.share)}
                  topLabels={topCars.map((c) => `${pct(c.share)}%`)}
                  labels={topCars.map((c) => c.model)}
                  height={CARS_CHART_H}
                  gap={12}
                  ariaLabel={t("measure.carsAria")}
                />
              </div>
            )}
            {!factMissing(m.incomeIndex) && (
              <p className="mt-4 text-[16px] text-ink-2">
                {m.incomeIndex.label}: <span className="font-medium text-ink tabular-nums">{factText(m.incomeIndex, locale)}</span>
              </p>
            )}
          </Card>
        </CardEnter>
      )}

      {topAge && (
        <CardEnter index={i++}>
          <Card>
            <h2 className="text-[22px] font-bold">{t("measure.age")}</h2>
            <p className="mt-1 text-[18px]">{t("measure.ageLine", { band: bandText(topAge.ageBand), n: pct(topAge.share) })}</p>
            {restAge.length > 0 && (
              <p className="mt-1 text-[15px] text-ink-2">
                {restAge.map((a) => t("measure.ageLine", { band: bandText(a.ageBand), n: pct(a.share) })).join(" · ")}
              </p>
            )}
          </Card>
        </CardEnter>
      )}

      <CardEnter index={i++} className="mt-2 flex flex-col items-center gap-3">
        <Link
          href={routes.analytics(m.measurementId)}
          className="inline-flex min-h-11 items-center gap-2 rounded-pill px-4 text-[20px] font-bold text-accent transition-transform duration-150 active:scale-[0.97]"
        >
          {t("measure.toAnalytics")} <span aria-hidden="true">→</span>
        </Link>
        {place && (
          <Button
            variant="secondary"
            size="lg"
            fullWidth
            onClick={() => router.push(routes.thread(crypto.randomUUID(), { placeId: place.placeId, measurementId: m.measurementId }))}
          >
            {t("measure.ask")}
          </Button>
        )}
        <p className="text-center text-[14px] text-ink-2">
          {t("measure.privacy")}
          {m.calibration && (
            <>
              <br />
              {t("measure.calibration", { n: formatNumber(m.calibration.errorPct, locale) })}
            </>
          )}
        </p>
      </CardEnter>
    </div>
  );
}

function Pending({ m, onReplace }: { m: MeasurementDetail; onReplace: (m: MeasurementDetail) => void }) {
  const t = useT();
  const api = useApi();
  const toast = useToast();
  const days = useDays();
  const date = useShortDate();
  const [busy, setBusy] = useState(false);
  const text =
    m.status === "running"
      ? t("measure.pending.running", { day: measurementDay(m.from, m.days), days: m.days })
      : m.status === "offline"
        ? t("measure.pending.offline")
        : t("measure.pending.scheduled", { date: date(m.from), days: days(m.days) });
  const simulate = async () => {
    setBusy(true);
    try {
      onReplace(await api.simulateMeasurement(m.measurementId));
    } catch (e) {
      toast.show({ message: e instanceof NuqtaApiError ? e.message : t("measure.pending.simulateError") });
    } finally {
      setBusy(false);
    }
  };
  return (
    <CardEnter>
      <Card className="flex flex-col items-center gap-5 py-8 text-center">
        <Pulse size={16} pulse={m.status !== "offline"} />
        <p className="text-[18px] leading-snug">{text}</p>
        {m.status !== "offline" && (
          <Button variant="primary" size="lg" fullWidth loading={busy} onClick={simulate}>
            {t("measure.pending.simulate")}
          </Button>
        )}
      </Card>
    </CardEnter>
  );
}

function LoadingState() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <div className="flex flex-col items-center gap-2 pt-4">
        <Skeleton width="55%" height={22} />
        <Skeleton width="40%" />
      </div>
      <Skeleton shape="block" height={64} className="rounded-card" />
      <Skeleton shape="block" height={44} className="mx-auto max-w-[340px] rounded-pill" />
      <Skeleton shape="block" height={330} className="rounded-card" />
      <Skeleton shape="block" height={170} className="rounded-card" />
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const t = useT();
  return (
    <>
      <MeasureHeader title="" lines={[]} />
      <Card className="mt-6 flex flex-col items-center gap-4 text-center">
        <p className="text-[17px]">{message}</p>
        {onRetry && (
          <Button variant="dark" onClick={onRetry}>
            {t("ui.retry")}
          </Button>
        )}
      </Card>
    </>
  );
}
