"use client";
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { Button, cx, ease, press, useLocale, useReducedMotion, useT } from "@nuqta/ui-kit";
import { parseReason } from "@nuqta/places/band";
import { BandLabel, ScoreMark } from "@/components/place/ScoreMark";
import type { Card } from "@nuqta/contracts";
import { CardEnter } from "@/components/motion";
import { usePlaceLabels } from "@/components/place/usePlaceLabels";
import { MapView } from "@/components/map";
import { useChatActions } from "../ChatActions";
import { CardShell } from "./Shell";

type S = Extract<Card, { type: "shortlist" }>;

/** Центр и масштаб по bbox из API (только геометрия вида, без данных). */
export function viewOf(bbox: [number, number, number, number]): { center: [number, number]; zoom: number } {
  const [w, s, e, n] = bbox;
  const span = Math.max(e - w, (n - s) * 1.4, 0.004);
  return { center: [(w + e) / 2, (s + n) / 2], zoom: Math.min(15, Math.log2(360 / span) - 0.9) };
}

/** Фактор из причины: подпись, тонкая полоса и число. Полоса растёт один раз (scaleX, 500 мс, ease-out quart). */
function Factor({ label, value, index }: { label: string; value: number; index: number }) {
  const t = useT();
  const reduced = useReducedMotion();
  const frac = Math.max(0, Math.min(1, value / 100));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-[5px]">
      <span className="min-w-0 text-[13px] leading-[18px] text-ink-2">{label}</span>
      <span className="text-[13px] leading-[18px] tabular-nums text-ink-2">{t("map.pin", { n: value })}</span>
      <span className="col-span-2 h-1 overflow-hidden rounded-pill bg-bar">
        <motion.span
          className="block h-full w-full origin-left rounded-pill bg-ink-2"
          initial={{ scaleX: reduced ? frac : 0 }}
          whileInView={{ scaleX: frac }}
          viewport={{ once: true, amount: 0.6 }}
          transition={{ duration: reduced ? 0 : 0.5, ease: ease.quart, delay: reduced ? 0 : 0.12 + index * 0.035 }}
        />
      </span>
    </div>
  );
}

/** S5 «Подобрать место»: мини-карта с пинами-номерами и список мест. Строка: номер, название, вердикт словом с точкой цвета,
 *  два ведущих фактора полосками; справа крупно «74 из 100». Наведение на строку подсвечивает её пин. Тап — карточка места. */
export function ShortlistCard({ card }: { card: S }) {
  const t = useT();
  const lang = useLocale();
  const { onAction, busy } = useChatActions();
  const L = usePlaceLabels();
  const view = useMemo(() => viewOf(card.map.bbox), [card.map.bbox]);
  const pins = useMemo(
    () =>
      card.map.pins.flatMap((p) => {
        const place = card.places.find((x) => x.placeId === p.placeId);
        return place ? [{ id: p.placeId, lng: p.lon, lat: p.lat, score: place.score, rank: place.n }] : [];
      }),
    [card],
  );
  const best = card.places[0]?.placeId;
  const [hot, setHot] = useState<string | undefined>();
  // формат шорт-листа едет с местом: карточка, карта и чат места считают одно и то же
  const openPlace = (placeId: string, title: string) => onAction({ kind: "open_place", payload: { placeId, ...(card.format ? { format: card.format } : {}) } }, L.title(title));
  return (
    <CardShell label={t("chat.shortlist.title")} className="flex flex-col gap-3 p-3 pb-4">
      <MapView center={view.center} zoom={view.zoom} fit={pins.map((p) => [p.lng, p.lat] as [number, number])} pins={pins} selectedId={hot ?? best} interactive={false} className="h-44 rounded-row" onSelect={(id) => {
        const p = card.places.find((x) => x.placeId === id);
        if (p) openPlace(p.placeId, p.title);
      }} />
      <ul className="flex flex-col">
        {card.places.map((p, i) => {
          const parsed = parseReason(p.reason, lang);
          return (
            <CardEnter key={p.placeId} index={i + 1}>
              <li className={i ? "border-t border-line" : undefined}>
                <motion.button
                  type="button"
                  disabled={busy}
                  aria-label={t("chat.shortlist.open", { title: L.title(p.title) })}
                  onClick={() => openPlace(p.placeId, p.title)}
                  onPointerEnter={() => setHot(p.placeId)}
                  onPointerLeave={() => setHot(undefined)}
                  onFocus={() => setHot(p.placeId)}
                  onBlur={() => setHot(undefined)}
                  className="flex w-full flex-col rounded-row px-2 py-3 text-left transition-colors duration-150 hover:bg-sunken disabled:opacity-60"
                  {...press}
                >
                  <span className="flex w-full items-start gap-3">
                    <span className={cx("mt-px flex size-7 shrink-0 items-center justify-center rounded-pill text-[14px] font-bold tabular-nums", i === 0 ? "bg-accent text-on-accent" : "bg-sunken text-ink")}>
                      {p.n}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[16px] font-medium leading-[22px] text-ink">{L.title(p.title)}</span>
                      {p.areaLine && <span className="text-[13px] leading-[18px] text-ink-3">{L.area(p.areaLine)}</span>}
                      <BandLabel score={p.score} best={i === 0 && card.places.length > 1} className="mt-1" />
                    </span>
                    <ScoreMark score={p.score} className="pt-px" />
                  </span>
                  {/* Факторы на всю ширину под заголовком (отступ = номер 28 + зазор 12), чтобы подписи не сжимались колонкой оценки. */}
                  <span className="mt-2.5 flex w-full flex-col pl-10">
                    {parsed ? (
                      <>
                        <span className="flex flex-col gap-2">
                          {parsed.factors.map((f, k) => (
                            <Factor key={f.label} label={L.plain(f.label)} value={f.value} index={i * 2 + k} />
                          ))}
                        </span>
                        {parsed.rest && <span className="mt-2 text-[13px] leading-[18px] text-ink-3">{L.plain(parsed.rest)}</span>}
                      </>
                    ) : (
                      <span className="text-[14px] leading-snug text-ink-2">{L.plain(p.reason)}</span>
                    )}
                  </span>
                </motion.button>
              </li>
            </CardEnter>
          );
        })}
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
