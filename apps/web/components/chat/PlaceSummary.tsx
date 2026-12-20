"use client";
// S8: сводка места над лентой чата места — оценка с подписью, вывод, показатели (компоненты оценки) или,
// если камера уже считала, поток по часам с пиком (refs/s7/place-chat.png). Все числа — из API (PlaceDetail, MeasurementDetail).
import { useRef } from "react";
import { useRouter } from "next/navigation";
import { motion, useInView } from "motion/react";
import type { FactTag, Format, MeasurementDetail, PlaceDetail } from "@nuqta/contracts";
import { Badge, ease, press, useLocale, useReducedMotion, useT } from "@nuqta/ui-kit";
import { CardEnter } from "@/components/motion";
import { Bars } from "@/components/measure/Bars";
import { KPI, factMissing, factUnit, factValue, formatNumber, hasData, hourOf, hourRange, peakIndex } from "@/components/measure/stats";
import { CameraIcon, ChevronIcon } from "@/components/place/icons";
import { routes } from "@/lib/app/routes";
import { SALES_BOT_CLIENT } from "@/lib/flags";
import { CardShell } from "./cards/Shell";
import { usePlaceLabels } from "@/components/place/usePlaceLabels";

const CHART_H = 64;

export function PlaceSummary({ place, measurement, format }: { place: PlaceDetail; measurement: MeasurementDetail | null; format?: Format }) {
  const L = usePlaceLabels();
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const m = measurement;
  const series = m && hasData(m.hourly.weekday) ? m.hourly.weekday : m && hasData(m.hourly.weekend) ? m.hourly.weekend : null;
  const seg = m && series === m.hourly.weekday ? "weekday" : "weekend";
  const hi = series ? peakIndex(series) : null;
  const flow = m ? m.kpis[seg === "weekday" ? KPI.weekday : KPI.weekend] : undefined;
  const peak = m?.kpis[KPI.peak];
  const rent = rentBadge(place);
  const showFlow = !!series && !!m && (m.status === "done" || m.status === "running");

  return (
    <CardEnter>
      <CardShell label={t("chat.thread.summary.label")} pad="p-4" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Badge variant="soft" className="h-7 px-3 text-[14px] tabular-nums">
            {t("measure.sidebar.score", { n: place.score })}
          </Badge>
          {format && <span className="text-[14px] text-ink-2">{t(`place.format.${format}`)}</span>}
          {rent && <span title={t("chat.thread.summary.rentHint")} className={`inline-flex h-7 items-center rounded-pill px-3 text-[13px] font-medium ${chipTone[rent.tone]}`}>{rent.text}</span>}
        </div>
        {place.verdict && <p className="text-[16px] font-medium leading-[1.35]">{place.verdict}</p>}

        {showFlow && m ? (
          <div className="flex flex-col gap-2 border-t border-line pt-3">
            <div className="grid grid-cols-2 gap-2">
              {flow && !factMissing(flow) && <Stat value={factValue(flow, locale)} unit={factUnit(flow)} label={flow.label} />}
              {peak && !factMissing(peak) && <Stat value={factValue(peak, locale)} unit={factUnit(peak)} label={peak.label} />}
            </div>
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
            <LinkRow onClick={() => router.push(routes.measurement(m.measurementId))} label={t("chat.thread.summary.openMeasure")} />
          </div>
        ) : (
          <>
            {place.components.length > 0 && (
              <div className="grid grid-cols-2 gap-x-4 border-t border-line pt-1.5">
                {place.components.map((c, i) => (
                  <MiniBar key={c.key} label={L.plain(c.label)} value={c.value} index={i} />
                ))}
              </div>
            )}
            {!m && (
              <LinkRow onClick={() => router.push(routes.order(place.placeId))} label={t("chat.thread.summary.order")} icon />
            )}
          </>
        )}
        {/* «Камера сейчас» (docs/13): только когда камера замера есть и флаг включён. */}
        {SALES_BOT_CLIENT && m && (
          <LinkRow onClick={() => router.push(routes.live(place.placeId, m.measurementId))} label={t("measure.live.open")} icon />
        )}
      </CardShell>
    </CardEnter>
  );
}

const chipTone: Record<FactTag["tone"], string> = { good: "bg-success-soft text-success-ink", bad: "bg-danger-soft text-danger", neutral: "bg-sunken text-ink-2" };

/** Бейдж аренды (docs/12): метка факта «Рядом (1 км)» из секции rent — второго факта по снапшоту OLX. Бэкенд отдаёт его только при включённом флаге. */
function rentBadge(place: PlaceDetail): FactTag | null {
  const facts = place.sections.find((s) => s.key === "rent")?.facts.filter((f) => f.source.id === "olx-rent-snapshot") ?? [];
  return facts.length === 2 ? (facts[1]!.tag ?? null) : null;
}

function Stat({ value, unit, label }: { value: string; unit: string; label: string }) {
  return (
    <div className="flex min-w-0 flex-col rounded-row bg-sunken px-3 py-2">
      <span className="truncate text-[18px] font-bold leading-6 tabular-nums">
        {value}
        {/* пробел текстом (не отступом): копирование и читалка дают «≈8 342 чел./день» */}
        {unit && <span className="text-[13px] font-medium text-ink-2">{`\u00a0${unit}`}</span>}
      </span>
      <span className="line-clamp-2 text-[13px] leading-4 text-ink-2">{label}</span>
    </div>
  );
}

function LinkRow({ onClick, label, icon = false }: { onClick: () => void; label: string; icon?: boolean }) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      {...press}
      className="-mx-1 flex min-h-11 items-center gap-2 self-start rounded-pill px-1 text-[15px] font-medium text-accent-ink"
    >
      {icon && <CameraIcon width={18} height={18} />}
      {label}
      <ChevronIcon width={16} height={16} className="-rotate-90" />
    </motion.button>
  );
}

/** Компонент оценки в две колонки: подпись, полоска (scaleX один раз при появлении) и «N из 100». */
function MiniBar({ label, value, index }: { label: string; value: number; index: number }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const reduced = useReducedMotion();
  const frac = Math.max(0, Math.min(1, value / 100));
  return (
    <div ref={ref} className="flex min-w-0 flex-col gap-1 py-1.5">
      {/* подпись переносится, а не обрезается («Платёжеспособнос…», QA 20.12); длинное слово — по слогам */}
      <span className="text-[14px] leading-[18px] [hyphens:auto] [overflow-wrap:break-word]">{label}</span>
      <div className="flex items-center gap-2">
        <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-pill bg-sunken">
          <motion.div
            className="h-full w-full origin-left rounded-pill bg-accent"
            initial={{ scaleX: reduced ? frac : 0 }}
            animate={{ scaleX: inView || reduced ? frac : 0 }}
            transition={{ duration: reduced ? 0 : 0.5, ease: ease.quart, delay: reduced ? 0 : index * 0.035 }}
          />
        </div>
        <span className="shrink-0 text-[12px] leading-4 tabular-nums text-ink-2">{t("chat.thread.summary.of100", { n: Math.round(value) })}</span>
      </div>
    </div>
  );
}
