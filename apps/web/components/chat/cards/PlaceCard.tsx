"use client";
import { useEffect, useRef, useState } from "react";
import { motion, useInView } from "motion/react";
import { Button, Skeleton, ease, useLocale, useReducedMotion, useT } from "@nuqta/ui-kit";
import type { Card, CardAction, PlaceDetail } from "@nuqta/contracts";
import { MapView } from "@/components/map";
import { formatNumber } from "@/components/place/format";
import { ZoneIcon } from "@/components/place/PlaceSheetContent";
import { BandLabel, ScoreMark } from "@/components/place/ScoreMark";
import { usePlaceLabels } from "@/components/place/usePlaceLabels";
import { useApi } from "@/lib/app/ApiProvider";
import { useChatActions } from "../ChatActions";
import { CardShell } from "./Shell";
import { FactList, Sources } from "./FactList";

type P = Extract<Card, { type: "place" }>;
/** Сколько фактов видно сразу (как на рефе S5); остальные — за раскрытием. */
const MAIN_FACTS = 3;

/** S5 карточка места: вывод одной строкой, мини-карта, адрес, факты с метками, «Лучше всего подходит», действия из API. */
export function PlaceCard({ card }: { card: P }) {
  const t = useT();
  const locale = useLocale();
  const api = useApi();
  const { onAction, busy, inThread, format } = useChatActions();
  const p = card.place;
  const L = usePlaceLabels();
  const [detail, setDetail] = useState<PlaceDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [moreFacts, setMoreFacts] = useState(false);
  useEffect(() => {
    let alive = true;
    api.place(p.placeId, format).then(
      (d) => alive && setDetail(d),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [api, p.placeId, format]);

  const primary = p.actions.find((a) => a.kind === "offer_measure" || a.kind === "order_measure");
  const rest = p.actions.filter((a) => a !== primary);
  const label = (a: CardAction) => t(`chat.action.${a.kind}`);
  const top = detail?.formats.slice(0, 3) ?? [];

  const facts = moreFacts ? p.facts : p.facts.slice(0, MAIN_FACTS);
  const hidden = p.facts.length - MAIN_FACTS;

  return (
    <CardShell label={L.title(p.title)} pad="p-4" className="flex flex-col gap-3">
      <h3 data-block="verdict" className="text-balance text-[22px] font-semibold leading-[1.2] tracking-[-0.015em] text-ink">{p.verdict}</h3>
      {detail ? (
        <MapView
          center={[detail.lon, detail.lat]}
          zoom={15}
          pins={[{ id: p.placeId, lng: detail.lon, lat: detail.lat, score: p.score }]}
          selectedId={p.placeId}
          interactive={false}
          zone={detail.searchZoneM ? { lng: detail.lon, lat: detail.lat, radiusM: detail.searchZoneM } : null}
          className="h-[118px] rounded-row"
        />
      ) : (
        !failed && <Skeleton shape="block" height={118} />
      )}
      {detail?.searchZoneM && (
        <p data-block="place-zone" className="-mt-1.5 flex items-center gap-1.5 text-[13px] leading-[18px] text-ink-3" title={t("place.sheet.zone", { d: formatNumber(detail.searchZoneM * 2, locale) })}>
          <ZoneIcon size={14} />
          <span className="min-w-0 truncate">{t("place.sheet.zoneShort", { d: formatNumber(detail.searchZoneM * 2, locale) })}</span>
        </p>
      )}
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <p data-block="place-title" className="text-[18px] font-semibold leading-[1.25]">{L.title(p.title)}</p>
          <p className="min-h-5 text-[14px] leading-5 text-ink-3">{detail ? L.area(detail.areaLine) : !failed && <Skeleton width="60%" />}</p>
          <BandLabel score={p.score} verdict={p.verdict} className="mt-1.5" />
        </div>
        <ScoreMark score={p.score} size="lg" className="pt-0.5" />
      </div>
      <div className="flex flex-col">
        <FactList facts={facts} compact />
        {hidden > 0 && (
          <button
            type="button"
            aria-expanded={moreFacts}
            onClick={() => setMoreFacts((v) => !v)}
            className="self-start py-1.5 text-[14px] font-medium text-accent-ink hover:text-accent"
          >
            {moreFacts ? t("chat.place.lessFacts") : t("chat.place.moreFacts", { n: hidden })}
          </button>
        )}
      </div>
      {(detail ? top.length > 0 : !failed) && (
        <div data-block="fits" className="flex flex-col gap-2 border-t border-line pt-3">
          <p className="text-[15px] font-semibold leading-6 text-ink">{t("chat.place.fits")}</p>
          {detail ? top.map((f, i) => <FitBar key={f.format} label={t(`chat.format.${f.format}`)} score={f.score} index={i} scoreLabel={t("chat.score", { n: f.score })} />) : <Skeleton lines={3} />}
        </div>
      )}
      <div data-block="actions" className="flex flex-col gap-1 pt-1">
        {primary && (
          <Button size="md" fullWidth disabled={busy} onClick={() => onAction(primary, label(primary))}>
            {label(primary)}
          </Button>
        )}
        {/* Вторичные действия — ссылками в строку (на рефе под кнопкой только «Подробнее»). */}
        <div className="flex flex-wrap justify-center gap-x-1">
          {!inThread && (
            <Button variant="ghost" size="sm" onClick={() => onAction({ kind: "open_place", payload: { placeId: p.placeId, thread: true, ...(format ? { format } : {}) } })} >
              {t("chat.place.ask")}
            </Button>
          )}
          {rest.map((a, i) => (
            <Button key={`${a.kind}-${i}`} variant="ghost" size="sm" disabled={busy && a.kind !== "open_map"} onClick={() => onAction(a, label(a))} >
              {label(a)}
            </Button>
          ))}
        </div>
      </div>
      <Sources facts={p.facts} label={t("chat.place.sources")} />
    </CardShell>
  );
}

/** Полоска «оценка N из 100»: растёт scaleX один раз при появлении (500 мс, ease-out quart). */
function FitBar({ label, score, scoreLabel, index }: { label: string; score: number; scoreLabel: string; index: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const reduced = useReducedMotion();
  return (
    <div ref={ref} className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[15px] leading-5 text-ink">{label}</span>
        <span className="text-[13px] leading-5 text-ink-2 tabular-nums">{scoreLabel}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-pill bg-sunken">
        <motion.div
          className="h-full origin-left rounded-pill bg-accent"
          style={{ width: `${score}%` }}
          initial={{ scaleX: reduced ? 1 : 0 }}
          animate={inView ? { scaleX: 1 } : undefined}
          transition={{ duration: reduced ? 0 : 0.5, ease: ease.quart, delay: reduced ? 0 : index * 0.035 }}
        />
      </div>
    </div>
  );
}
