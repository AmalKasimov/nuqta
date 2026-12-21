"use client";
import Link from "next/link";
import { Button, Skeleton, cx, useT } from "@nuqta/ui-kit";
import { ArrowRightIcon } from "@/components/icons";
import { CardEnter } from "@/components/motion";
import { bandKind } from "@/components/place/band";
import { BAND_TONE } from "@/components/place/ScoreMark";
import { usePlaceLabels } from "@/components/place/usePlaceLabels";
import type { PlaceRow } from "@/components/sidebar/rows";
import { useMeasurementLabel } from "@/components/sidebar/useMeasurementLabel";
import { routes } from "@/lib/app/routes";
import type { MyPlaces } from "./useMyPlaces";

export function ScorePill({ score, className }: { score: number; className?: string }) {
  const t = useT();
  return (
    <span className={cx("inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-pill bg-sunken px-3 text-[14px] tabular-nums", className)}>
      <span aria-hidden="true" className={cx("size-2 rounded-full", BAND_TONE[bandKind(score)].dot)} />
      <span className="sr-only">{t("chat.shortlist.scoreLabel")} </span>
      {t("place.outOf", { n: score })}
    </span>
  );
}

function Row({ row }: { row: PlaceRow }) {
  const t = useT();
  const L = usePlaceLabels();
  const cam = useMeasurementLabel();
  const camera = row.measurement ? cam(row.measurement) : null;
  const href = row.placeId ? routes.place(row.placeId, row.format) : row.measurement ? routes.measurement(row.measurement.id) : routes.my();
  const area = [L.area(row.areaLine), row.format ? t(`place.format.${row.format}`) : null].filter(Boolean).join(" · ");
  return (
    <Link href={href} className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-3 transition-colors duration-150 hover:bg-sunken">
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[16px] font-medium leading-snug">{L.title(row.title)}</span>
        {area && <span className="block truncate text-[14px] text-ink-2">{area}</span>}
        {camera && (
          <span className="mt-1 flex items-center gap-2 text-[14px] text-ink-2">
            <span aria-hidden="true" className={cx("size-2 shrink-0 rounded-full", camera.dot)} />
            {camera.text}
          </span>
        )}
      </span>
      {row.score !== undefined && <ScorePill score={row.score} className="group-hover:bg-surface" />}
      <ArrowRightIcon width={18} height={18} className="hidden shrink-0 text-ink-3 sm:block" />
    </Link>
  );
}

export function PlaceRows({ data, limit, empty }: { data: MyPlaces & { retry: () => void }; limit?: number; empty: React.ReactNode }) {
  const t = useT();
  if (data.state === "loading")
    return (
      <div aria-busy="true" className="flex flex-col gap-5 py-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton width="60%" height={18} />
            <Skeleton width="40%" />
          </div>
        ))}
      </div>
    );
  if (data.state === "error")
    return (
      <div className="flex flex-col items-start gap-3 py-2">
        <p className="text-[15px] text-ink-2">{t("measure.sidebar.error")}</p>
        <Button variant="dark" size="sm" onClick={data.retry}>{t("ui.retry")}</Button>
      </div>
    );
  if (!data.rows.length) return <>{empty}</>;
  return (
    <ul className="divide-y divide-line">
      {data.rows.slice(0, limit).map((r, i) => (
        <li key={r.key}>
          <CardEnter index={i}><Row row={r} /></CardEnter>
        </li>
      ))}
    </ul>
  );
}
