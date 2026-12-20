"use client";
import { useMemo } from "react";
import { motion } from "motion/react";
import { Button, press, useT } from "@nuqta/ui-kit";
import type { Card } from "@nuqta/contracts";
import { CardEnter } from "@/components/motion";
import { MapView } from "@/components/map";
import { useChatActions } from "../ChatActions";
import { ChevronIcon } from "../icons";
import { CardShell } from "./Shell";

type S = Extract<Card, { type: "shortlist" }>;

/** Центр и масштаб по bbox из API (только геометрия вида, без данных). */
export function viewOf(bbox: [number, number, number, number]): { center: [number, number]; zoom: number } {
  const [w, s, e, n] = bbox;
  const span = Math.max(e - w, (n - s) * 1.4, 0.004);
  return { center: [(w + e) / 2, (s + n) / 2], zoom: Math.min(15, Math.log2(360 / span) - 0.9) };
}

/** S5 «Подобрать место»: мини-карта с пинами и список мест «Оценка N из 100». Тап по месту — карточка места. */
export function ShortlistCard({ card }: { card: S }) {
  const t = useT();
  const { onAction, busy } = useChatActions();
  const view = useMemo(() => viewOf(card.map.bbox), [card.map.bbox]);
  const pins = useMemo(
    () =>
      card.map.pins.flatMap((p) => {
        const place = card.places.find((x) => x.placeId === p.placeId);
        return place ? [{ id: p.placeId, lng: p.lon, lat: p.lat, score: place.score }] : [];
      }),
    [card],
  );
  const best = card.places[0]?.placeId;
  const openPlace = (placeId: string, title: string) => onAction({ kind: "open_place", payload: { placeId } }, title);
  return (
    <CardShell label={t("chat.shortlist.title")} className="flex flex-col gap-4 p-3 pb-4">
      <MapView center={view.center} zoom={view.zoom} fit={pins.map((p) => [p.lng, p.lat] as [number, number])} pins={pins} selectedId={best} interactive={false} className="h-44 rounded-row" onSelect={(id) => {
        const p = card.places.find((x) => x.placeId === id);
        if (p) openPlace(p.placeId, p.title);
      }} />
      <ul className="flex flex-col">
        {card.places.map((p, i) => (
          <CardEnter key={p.placeId} index={i + 1}>
            <li className={i ? "border-t border-line" : undefined}>
              <motion.button
                type="button"
                disabled={busy}
                aria-label={t("chat.shortlist.open", { title: p.title })}
                onClick={() => openPlace(p.placeId, p.title)}
                className="flex w-full items-start gap-3 rounded-row px-2 py-3 text-left transition-colors duration-150 hover:bg-sunken disabled:opacity-60"
                {...press}
              >
                <span className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-pill text-[14px] font-bold tabular-nums ${i === 0 ? "bg-accent text-on-accent" : "bg-sunken text-ink"}`}>
                  {p.n}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[16px] font-medium leading-snug">{p.title}</span>
                  <span className="text-[14px] font-medium text-accent-ink tabular-nums">{t("chat.score", { n: p.score })}</span>
                  <span className="text-[14px] leading-snug text-ink-2">{p.reason}</span>
                </span>
                <ChevronIcon className="mt-1.5 shrink-0 text-ink-3" />
              </motion.button>
            </li>
          </CardEnter>
        ))}
      </ul>
      <div className="px-2">
        <Button
          variant="dark"
          size="lg"
          fullWidth
          onClick={() => onAction({ kind: "open_map", payload: { ids: card.map.pins.map((p) => p.placeId), focus: best, format: card.format } })}
        >
          {t("chat.shortlist.map")}
        </Button>
      </div>
    </CardShell>
  );
}
