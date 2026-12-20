"use client";
// «Камера сейчас» (docs/13 §2): обезличенный кадр, счётчик пересечений линии, плашка приватности, водяной знак,
// под кадром — почасовой поток из замера места (если замер есть). Демо: запись public/demo/live-boxes.json.
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { MeasurementDetail } from "@nuqta/contracts";
import { Card, Skeleton, ease, useLocale, useReducedMotion, useT } from "@nuqta/ui-kit";
import { CardEnter } from "@/components/motion";
import { Glow } from "@/components/shell";
import { Bars } from "@/components/measure/Bars";
import { DemoBadge } from "@/components/measure/MeasurementScreen";
import { MeasureHeader } from "@/components/measure/MeasureHeader";
import { formatNumber, hasData, hourOf, hourRange, peakIndex } from "@/components/measure/stats";
import { useMeasurementPlace } from "@/components/measure/useMeasurement";
import { usePlaceLabels } from "@/components/place/usePlaceLabels";
import { routes } from "@/lib/app/routes";
import { useApi } from "@/lib/app/ApiProvider";
import { parseClip, type Clip, type Counts } from "./clip";
import { LiveFrame } from "./LiveFrame";

const CLIP_SRC = "/demo/live-boxes.json";
const CHART_H = 56;
const CLOCK_MS = 1000;

type ClipLoad = { state: "loading" } | { state: "error" } | { state: "ready"; clip: Clip };

/** «20.12 14:32» — как в docs/13 §2. */
const stamp = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

function useClip(): ClipLoad {
  const [res, setRes] = useState<ClipLoad>({ state: "loading" });
  useEffect(() => {
    let alive = true;
    fetch(CLIP_SRC)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(
        (raw: unknown) => alive && setRes({ state: "ready", clip: parseClip(raw) }),
        () => alive && setRes({ state: "error" }),
      );
    return () => {
      alive = false;
    };
  }, []);
  return res;
}

/** Замер места: из ?m=, иначе последний замер этого места из списка сессии. Нет — null (график не рисуем). */
function usePlaceMeasurement(placeId: string, measurementId?: string): MeasurementDetail | null {
  const api = useApi();
  const [m, setM] = useState<MeasurementDetail | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      let id = measurementId;
      if (!id) {
        const list = await api.measurements().catch(() => null);
        id = list?.items.find((x) => x.placeId === placeId)?.measurementId;
      }
      if (!id) return;
      const d = await api.measurement(id).catch(() => null);
      if (alive && d) setM(d);
    })();
    return () => {
      alive = false;
    };
  }, [api, placeId, measurementId]);
  return m;
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), CLOCK_MS);
    return () => clearInterval(id);
  }, []);
  return now;
}

export function LiveScreen({ placeId, measurementId }: { placeId: string; measurementId?: string }) {
  const t = useT();
  const reduced = useReducedMotion();
  const res = useClip();
  const place = useMeasurementPlace(placeId);
  const m = usePlaceMeasurement(placeId, measurementId);
  const now = useClock();
  const [counts, setCounts] = useState<Counts>({ person: 0, car: 0 });
  const onCounts = useCallback((c: Counts) => setCounts(c), []);
  const orderId = m?.measurementId ?? measurementId ?? t("measure.live.noOrder");
  const L = usePlaceLabels();
  const lines = place ? [L.title(place.title), L.area(place.areaLine)] : [];
  // без истории «назад» ведёт к замеру этого места (или к месту на карте), а не на главную
  const mid = m?.measurementId ?? measurementId;
  const backTo = mid ? routes.measurement(mid) : routes.map({ ids: [placeId], focus: placeId });
  const demo = res.state === "ready" && res.clip.demo;
  let i = 0;

  return (
    <div className="relative mx-auto w-full max-w-[560px] px-[var(--screen-pad)] pb-12">
      <Glow />
      <div className="relative z-10 flex flex-col gap-2.5">
        <MeasureHeader title={t("measure.live.title")} lines={lines} fallback={backTo} badge={demo ? <DemoBadge /> : undefined} />

        {res.state === "loading" && (
          <div aria-busy="true" className="flex flex-col gap-2.5">
            <Skeleton shape="block" height="auto" className="aspect-video w-full rounded-card" />
            <Skeleton shape="block" height={92} className="rounded-card" />
          </div>
        )}
        {res.state === "error" && (
          <Card className="text-center">
            <p className="text-[16px]">{t("measure.live.error")}</p>
          </Card>
        )}
        {res.state === "ready" && (
          <>
            <CardEnter index={i++}>
              <LiveFrame clip={res.clip} reduced={reduced} watermark={t("measure.live.watermark", { id: orderId, time: stamp(now) })} onCounts={onCounts} />
            </CardEnter>

            <CardEnter index={i++}>
              <Card variant="flush" data-block="live-counter" className="px-4 py-3">
                <div className="grid grid-cols-2 gap-2">
                  <Count label={t("measure.live.people")} value={counts.person} tone="person" reduced={reduced} />
                  <Count label={t("measure.live.cars")} value={counts.car} tone="car" reduced={reduced} />
                </div>
                <p className="mt-2 text-[13px] leading-[17px] text-ink-2">
                  {reduced ? t("measure.live.counterNoteStatic", { n: Math.round(res.clip.duration) }) : t("measure.live.counterNote")}
                </p>
              </Card>
            </CardEnter>

            <CardEnter index={i++}>
              <p data-block="live-privacy" className="flex items-start gap-2.5 rounded-row bg-success-soft px-4 py-2.5 text-[14px] font-medium leading-[19px] text-success-ink">
                <ShieldIcon />
                <span>{t("measure.live.privacy")}</span>
              </p>
            </CardEnter>

            {m && <HourlyCard m={m} index={i++} />}

            {demo && <p className="px-2 pt-1 text-center text-[12px] leading-4 text-ink-2">{t("measure.live.demoNote")}</p>}
          </>
        )}
      </div>
    </div>
  );
}

function Count({ label, value, tone, reduced }: { label: string; value: number; tone: "person" | "car"; reduced: boolean }) {
  const locale = useLocale();
  return (
    <div className="flex min-w-0 flex-col rounded-row bg-sunken px-3 py-2">
      <span className="flex items-center gap-1.5 text-[13px] leading-4 text-ink-2">
        <span aria-hidden="true" className={`size-2 rounded-[3px] ${tone === "person" ? "bg-accent" : "bg-ink"}`} />
        {label}
      </span>
      {/* Новое число въезжает снизу (transform+opacity, 180 мс); старое уходит вверх. */}
      <span className="relative mt-0.5 h-7 overflow-hidden text-[22px] font-bold leading-7 tabular-nums" aria-live="polite">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            key={value}
            className="absolute inset-x-0 top-0"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -10 }}
            transition={{ duration: reduced ? 0 : 0.18, ease: ease.out }}
          >
            {formatNumber(value, locale)}
          </motion.span>
        </AnimatePresence>
      </span>
    </div>
  );
}

function HourlyCard({ m, index }: { m: MeasurementDetail; index: number }) {
  const t = useT();
  const locale = useLocale();
  // «Сегодня»: выходной — ряд выходных, будний — будни; нет данных в нужном ряду — берём другой.
  const day = new Date().getDay();
  const want = day === 0 || day === 6 ? "weekend" : "weekday";
  const other = want === "weekday" ? "weekend" : "weekday";
  const seg = hasData(m.hourly[want]) ? want : hasData(m.hourly[other]) ? other : null;
  if (!seg) return null;
  const series = m.hourly[seg];
  const hi = peakIndex(series);
  return (
    <CardEnter index={index}>
      <Card variant="flush" data-block="live-hourly" className="px-4 py-3">
        <h2 className="text-[15px] font-bold leading-5">{t("measure.live.chart", { segment: t(`measure.segment.${seg}`).toLowerCase() })}</h2>
        <div className="pt-7">
          <Bars
            values={series}
            highlight={hi}
            highlightLabel={hi !== null ? t("measure.perHour", { n: formatNumber(series[hi] ?? 0, locale), h: hourRange(hi) }) : undefined}
            labels={series.map((_, k) => (k % 2 === 0 ? String(hourOf(k)) : ""))}
            height={CHART_H}
            gap={3}
            compact
            ariaLabel={t("measure.hourlyAria", { segment: t(`measure.segment.${seg}`) })}
          />
        </div>
      </Card>
    </CardEnter>
  );
}

const ShieldIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-px shrink-0">
    <path d="M12 3.5l7 2.6v5.4c0 4.4-3 7.9-7 9-4-1.1-7-4.6-7-9V6.1z" />
    <path d="M9 12.2l2.2 2.2L15.2 10" />
  </svg>
);
