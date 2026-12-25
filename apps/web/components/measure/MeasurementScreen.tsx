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
import { SALES_BOT_CLIENT } from "@/lib/flags";
import { Bars } from "./Bars";
import { CarModels } from "./CarModels";
import { MeasureHeader } from "./MeasureHeader";
import { usePlaceLabels } from "@/components/place/usePlaceLabels";
import { KPI, factMissing, factText, factUnit, factValue, formatNumber, hasData, hourOf, hourRange, measurementDay, peakIndex, pct, topBy } from "./stats";
import { CameraConnect, useTashkentTime } from "./CameraConnect";
import { useDays, useMeasurement, useMeasurementPlace, useShortDate, type MeasurementPlace } from "./useMeasurement";

type Segment = "weekday" | "weekend";
const FLOW_CHART_H = 56;
const CARS_CHART_H = 40;
const CAR_BARS = 5;

/** «25-44» → «25–44» без переноса по тире. */
export const bandText = (band: string) => band.replace("-", "\u2060–\u2060");

export function MeasurementScreen({ id }: { id: string }) {
  const { res, retry, replace } = useMeasurement(id);
  const place = useMeasurementPlace(res.state === "ready" ? res.data.placeId : undefined);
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
  const L = usePlaceLabels();
  const status = t(`measure.status.${m.status}`);
  const lines: ReactNode[] = [];
  if (place) lines.push(L.area(place.areaLine));
  lines.push(t("measure.subtitle", { days: days(m.days), status: status.startsWith("measure.") ? m.status : status }));
  return (
    <>
      <MeasureHeader title={L.title(place?.title ?? m.placeTitle)} lines={lines} badge={m.demo ? <DemoBadge /> : undefined} />
      <div className="mt-2.5">{m.status === "done" ? <Result m={m} /> : (
        <div className="flex flex-col gap-2.5">
          <Pending m={m} onReplace={onReplace} />
          {/* Камера уже считает: показываем, что набралось, не дожидаясь конца замера. */}
          {(hasData(m.hourly.weekday) || hasData(m.hourly.weekend)) && <Result m={m} />}
          <CameraConnect m={m} />
        </div>
      )}</div>
    </>
  );
}

function Result({ m }: { m: MeasurementDetail }) {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [seg, setSeg] = useState<Segment>(hasData(m.hourly.weekday) ? "weekday" : "weekend");
  const weekday = m.kpis[KPI.weekday];
  const weekend = m.kpis[KPI.weekend];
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

  return (
    <div className="flex flex-col gap-2.5">
      {m.verdict && (
        <CardEnter index={i++}>
          <p data-block="ms-verdict" className="rounded-card bg-accent-soft px-4 py-1.5 text-[15px] font-medium leading-[19px]">{m.verdict}</p>
        </CardEnter>
      )}

      {both && (
        <CardEnter index={i++} className="mx-auto mb-1.5 w-full max-w-[275px]">
          <SegmentedControl<Segment>
            className="[&_button]:h-6 [&_button]:text-[14px]"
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
        <Card variant="flush" data-block="ms-flow" className="px-4 py-3.5">
          {current && !factMissing(current) ? (
            <>
              {/* Подпись величины (будни/выходные) уже в переключателе — видимо только число, подпись для скринридера. */}
              <p className="text-[22px] font-bold leading-7 tabular-nums">
                <span className="sr-only">{current.label}: </span>
                {factValue(current, locale)} <span className="text-[14px] font-medium text-ink-2">{factUnit(current)}</span>
              </p>
              {other && !factMissing(other) && (
                <p className="text-[13px] leading-[18px] text-ink-2">
                  {other.label}: <span className="tabular-nums">{factText(other, locale)}</span>
                </p>
              )}
            </>
          ) : (
            <p className="text-[15px] leading-snug text-ink-2">
              {/* Часы уже есть, а итога за день ещё нет: он считается только по почти полному дню. */}
              {hi === null ? t("measure.noData") : t("measure.partialDay", { n: series.filter((v) => v !== null).length, all: series.length })}
            </p>
          )}
          <div className="pt-6">
            <Bars
              values={series}
              max={scale}
              highlight={hi}
              highlightLabel={hi !== null ? t("measure.perHour", { n: formatNumber(series[hi] ?? 0, locale), h: hourRange(hi) }) : undefined}
              labels={series.map((_, k) => String(hourOf(k)))}
              height={FLOW_CHART_H}
              gap={3}
              compact
              ariaLabel={t("measure.hourlyAria", { segment: t(`measure.segment.${seg}`) })}
            />
          </div>
        </Card>
      </CardEnter>

      {m.womenShare !== null && (
        <CardEnter index={i++}>
          <section data-block="ms-women" className="rounded-card bg-accent px-4 py-2.5 text-on-accent">
            <p className="text-[20px] font-bold leading-6">{t("measure.women", { n: pct(m.womenShare) })}</p>
            <div className="mt-1.5 flex h-6 overflow-hidden rounded-pill text-[14px] font-bold">
              <span className="flex items-center justify-center bg-on-accent text-accent" style={{ width: `${pct(m.womenShare)}%` }}>
                {pct(m.womenShare)}%
              </span>
              <span className="flex flex-1 items-center justify-center bg-accent-soft text-accent-ink">{100 - pct(m.womenShare)}%</span>
            </div>
            <div className="mt-0.5 flex justify-between text-[13px] leading-4">
              <span>{t("measure.womenShort")}</span>
              <span>{t("measure.menShort")}</span>
            </div>
          </section>
        </CardEnter>
      )}

      {(topCars.length > 0 || (cars && !factMissing(cars))) && (
        <CardEnter index={i++}>
          <Card variant="flush" data-block="ms-cars" className="px-4 py-3">
            {cars && !factMissing(cars) && (
              <p className="whitespace-nowrap text-[22px] font-bold leading-7 tabular-nums">
                <span className="sr-only">{cars.label}: </span>
                {factValue(cars, locale)} <span className="text-[14px] font-medium text-ink-2">{factUnit(cars)}</span>
              </p>
            )}
            {topCars.length > 0 && (
              <div className="pt-4">
                {m.camera && <p className="-mt-4 mb-6 text-[14px] leading-5 text-ink-2">{t("measure.analytics.cars.chart")}</p>}
                <CarModels
                  cars={topCars}
                  height={CARS_CHART_H}
                  gap={12}
                  compact
                  ariaLabel={t("measure.carsAria")}
                />
              </div>
            )}
            {/* Индекс дохода по машинам — в «Подробной аналитике» (таб «Машины»), здесь только вывод. */}
            {m.incomeText && <p className="mt-2 text-[13px] leading-[17px]">{m.incomeText}</p>}
          </Card>
        </CardEnter>
      )}

      {topAge && (
        <CardEnter index={i++}>
          <Card variant="flush" data-block="ms-age" className="px-4 py-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-[17px] font-bold leading-6">{t("measure.age")}</h2>
              <p className="text-[17px] font-medium leading-6">{t("measure.ageLine", { band: bandText(topAge.ageBand), n: pct(topAge.share) })}</p>
            </div>
            {restAge.length > 0 && (
              <p className="text-[12px] leading-4 text-ink-2">
                {restAge.map((a) => t("measure.ageLine", { band: bandText(a.ageBand), n: pct(a.share) })).join(" · ")}
              </p>
            )}
          </Card>
        </CardEnter>
      )}

      <CardEnter index={i++} className="mt-2.5 flex flex-col items-center gap-2">
        {/* Ссылка-текст как на рефе; зона нажатия ≥ 44 px за счёт псевдоэлемента, а не высоты строки. */}
        <Link
          href={routes.analytics(m.measurementId)}
          data-block="ms-to-analytics"
          className="relative inline-flex items-center gap-1.5 text-[17px] font-bold leading-[22px] text-accent transition-transform duration-150 after:absolute after:-inset-x-3 after:-inset-y-[11px] after:content-[''] active:scale-[0.97]"
        >
          {t("measure.toAnalytics")} <span aria-hidden="true">→</span>
        </Link>
        <p className="text-center text-[12px] leading-4 text-ink-2">
          {t("measure.privacy")}
          {m.calibration && (
            <>
              <br />
              {t("measure.calibration", { n: formatNumber(m.calibration.errorPct, locale) })}
            </>
          )}
        </p>
        {m.placeId && (
          <Button
            variant="secondary"
            size="md"
            className="mt-2"
            onClick={() => router.push(routes.thread(crypto.randomUUID(), { placeId: m.placeId!, measurementId: m.measurementId }))}
          >
            {t("measure.ask")}
          </Button>
        )}
        {SALES_BOT_CLIENT && m.placeId && (
          <Button variant="ghost" size="md" onClick={() => router.push(routes.live(m.placeId!, m.measurementId))}>
            {t("measure.live.open")}
          </Button>
        )}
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
  const time = useTashkentTime();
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
        <div>
          <p className="text-[18px] leading-snug">{text}</p>
          {m.camera && <p className="mt-1 text-[14px] tabular-nums text-ink-2">{t("measure.camera.last", { time: time(m.camera.lastWindowAt) })}</p>}
        </div>
        {!m.camera && m.status !== "offline" && (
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

/** Демо-метка в строку подзаголовка шапки (компактнее стандартного Badge). */
export function DemoBadge() {
  const t = useT();
  return (
    <Badge variant="neutral" className="!h-4 !px-1.5 !text-[11px]">
      {t("measure.demo")}
    </Badge>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const t = useT();
  const router = useRouter();
  return (
    <>
      <MeasureHeader title="" lines={[]} />
      <Card className="mt-6 flex flex-col items-center gap-4 text-center">
        <p className="text-[17px]">{message}</p>
        <div className="flex flex-wrap justify-center gap-2">
          {onRetry && (
            <Button variant="dark" onClick={onRetry}>
              {t("ui.retry")}
            </Button>
          )}
          {/* битая ссылка или чужой id: всегда есть выход на главный чат (QA 20.12) */}
          <Button variant={onRetry ? "ghost" : "dark"} onClick={() => router.push(routes.home())}>
            {t("place.state.home")}
          </Button>
        </div>
      </Card>
    </>
  );
}
