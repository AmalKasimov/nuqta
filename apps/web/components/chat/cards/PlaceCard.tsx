"use client";
import { useEffect, useRef, useState } from "react";
import { motion, useInView } from "motion/react";
import { Button, Skeleton, ease, useReducedMotion, useT } from "@nuqta/ui-kit";
import type { Card, CardAction, PlaceDetail } from "@nuqta/contracts";
import { MapView } from "@/components/map";
import { useApi } from "@/lib/app/ApiProvider";
import { useChatActions } from "../ChatActions";
import { CardShell } from "./Shell";
import { FactList, Sources } from "./FactList";

type P = Extract<Card, { type: "place" }>;

/** S5 карточка места: вывод одной строкой, мини-карта, адрес, факты с метками, «Лучше всего подходит», действия из API. */
export function PlaceCard({ card }: { card: P }) {
  const t = useT();
  const api = useApi();
  const { onAction, busy, inThread } = useChatActions();
  const p = card.place;
  const [detail, setDetail] = useState<PlaceDetail | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    api.place(p.placeId).then(
      (d) => alive && setDetail(d),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [api, p.placeId]);

  const primary = p.actions.find((a) => a.kind === "offer_measure" || a.kind === "order_measure");
  const rest = p.actions.filter((a) => a !== primary);
  const label = (a: CardAction) => t(`chat.action.${a.kind}`);
  const top = detail?.formats.slice(0, 3) ?? [];

  return (
    <CardShell label={p.title} className="flex flex-col gap-4">
      <h3 data-block="verdict" className="text-[26px] font-bold leading-[1.15] text-accent">{p.verdict}</h3>
      {detail ? (
        <MapView
          center={[detail.lon, detail.lat]}
          zoom={15}
          pins={[{ id: p.placeId, lng: detail.lon, lat: detail.lat, score: p.score }]}
          selectedId={p.placeId}
          interactive={false}
          className="h-40 rounded-row"
        />
      ) : (
        !failed && <Skeleton shape="block" height={160} />
      )}
      <div className="flex flex-col gap-0.5">
        <p data-block="place-title" className="text-[22px] font-bold leading-tight">{p.title}</p>
        <div className="flex min-h-6 flex-wrap items-baseline gap-x-2 text-[15px] text-ink-2">
          {detail ? <span>{detail.areaLine}</span> : !failed && <Skeleton width="60%" />}
        </div>
        <p className="text-[15px] font-medium text-accent-ink tabular-nums">{t("chat.score", { n: p.score })}</p>
      </div>
      <FactList facts={p.facts} />
      {(detail ? top.length > 0 : !failed) && (
        <div data-block="fits" className="flex flex-col gap-3">
          <p className="text-[20px] font-bold">{t("chat.place.fits")}</p>
          {detail ? top.map((f, i) => <FitBar key={f.format} label={t(`chat.format.${f.format}`)} score={f.score} index={i} scoreLabel={t("chat.score", { n: f.score })} />) : <Skeleton lines={3} />}
        </div>
      )}
      <div data-block="actions" className="flex flex-col gap-2 pt-1">
        {primary && (
          <Button size="lg" fullWidth disabled={busy} onClick={() => onAction(primary, label(primary))}>
            {label(primary)}
          </Button>
        )}
        {!inThread && (
          <Button variant="secondary" size="lg" fullWidth onClick={() => onAction({ kind: "open_place", payload: { placeId: p.placeId, thread: true } })}>
            {t("chat.place.ask")}
          </Button>
        )}
        <div className="flex flex-wrap justify-center gap-x-2">
          {rest.map((a, i) => (
            <Button key={`${a.kind}-${i}`} variant="ghost" size="md" disabled={busy && a.kind !== "open_map"} onClick={() => onAction(a, label(a))} className="underline underline-offset-4">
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
    <div ref={ref} className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[16px] font-medium">{label}</span>
        <span className="text-[14px] text-ink-2 tabular-nums">{scoreLabel}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-pill bg-sunken">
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
