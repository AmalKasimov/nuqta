"use client";
// Вкладка «Карта»: оценка каждого квадрата 500 м под выбранный формат. Тап по квадрату — коротко о месте.
import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Format } from "@nuqta/contracts";
import { Button, Chip, IconButton, Skeleton, useLocale, useT } from "@nuqta/ui-kit";
import { ArrowRightIcon, CloseIcon } from "@/components/icons";
import { MapView } from "@/components/map";
import { CardEnter } from "@/components/motion";
import { BandLabel, ScoreMark } from "@/components/place/ScoreMark";
import { ScreenError } from "@/components/place/ScreenState";
import { useLoad } from "@/components/place/useLoad";
import { usePlaceLabels } from "@/components/place/usePlaceLabels";
import { useApi } from "@/lib/app/ApiProvider";
import { useProfile } from "@/lib/app/profile";
import { routes } from "@/lib/app/routes";

const CITY: [number, number] = [69.2597, 41.3051];

export function CityMapScreen() {
  const t = useT();
  const api = useApi();
  const router = useRouter();
  const [profile] = useProfile();
  const format: Format = Format.safeParse(useSearchParams().get("format")).data ?? Format.safeParse(profile.format).data ?? "coffee";
  const grid = useLoad(() => api.mapGrid(format), [format]);
  const [cell, setCell] = useState<string | null>(null);
  const zone = useMemo(() => {
    const f = grid.status === "ok" && cell ? grid.data.features.find((x) => x.properties.id === cell) : null;
    const ring = f?.geometry.type === "Polygon" ? (f.geometry.coordinates[0] as [number, number][]) : null;
    if (!ring?.length) return null;
    const mid = (k: 0 | 1) => (Math.min(...ring.map((p) => p[k])) + Math.max(...ring.map((p) => p[k]))) / 2;
    return { lng: mid(0), lat: mid(1), radiusM: 250 };
  }, [grid, cell]);
  return (
    <div className="fixed bottom-[var(--tab-h)] left-[var(--nav-w)] right-0 top-0 overflow-hidden bg-sunken">
      <h1 className="sr-only">{t("platform.nav.map")}</h1>
      <MapView center={CITY} zoom={11} grid={grid.status === "ok" ? grid.data : null} zone={zone} onCell={setCell} className="size-full" />
      <div className="absolute inset-x-0 top-0 flex flex-col items-start gap-2 p-3 lg:p-5">
        <div className="nq-hscroll max-w-full rounded-pill bg-surface p-1 shadow-[0_2px_12px_var(--color-bar)]">
          <div role="radiogroup" aria-label={t("platform.form.format")} className="flex gap-1">
            {Format.options.map((f) => (
              <Chip key={f} role="radio" label={t(`chat.format.${f}`)} selected={f === format} onClick={() => router.replace(routes.cityMap(f), { scroll: false })} className={f === format ? undefined : "bg-surface"} />
            ))}
          </div>
        </div>
        <p className="flex items-center gap-2.5 rounded-pill bg-surface px-3.5 py-1.5 text-[14px] text-ink-2 shadow-[0_2px_12px_var(--color-bar)]">
          <span aria-hidden="true" className="h-2.5 w-12 rounded-full bg-linear-to-r from-accent-soft to-accent" />
          {t("platform.map.legend")}
        </p>
        {grid.status === "error" && <div className="nq-panel p-4"><ScreenError kind={grid.kind} message={grid.message} onRetry={grid.retry} /></div>}
      </div>
      {cell && <CellCard key={`${cell}-${format}`} id={`cell-${cell}`} format={format} onClose={() => setCell(null)} />}
    </div>
  );
}

function CellCard({ id, format, onClose }: { id: string; format: Format; onClose: () => void }) {
  const t = useT();
  const api = useApi();
  const L = usePlaceLabels();
  const router = useRouter();
  const res = useLoad(() => api.place(id, format), [useLocale()]);
  return (
    <CardEnter className="absolute inset-x-3 bottom-3 lg:inset-x-auto lg:bottom-6 lg:left-5 lg:w-[400px]">
      <section aria-live="polite" className="nq-panel relative p-4 shadow-[0_8px_32px_var(--color-bar)] lg:p-5">
        <IconButton icon={<CloseIcon width={18} height={18} />} label={t("ui.close")} size="sm" onClick={onClose} className="absolute right-2 top-2" />
        {res.status === "loading" && <div aria-busy="true" className="flex flex-col gap-3"><Skeleton width="70%" height={20} /><Skeleton width="50%" /><Skeleton shape="block" height={72} /></div>}
        {res.status === "error" && <ScreenError kind={res.kind} message={res.message} onRetry={res.retry} />}
        {res.status === "ok" && (
          <>
            <div className="flex items-start justify-between gap-4 pr-8">
              <div className="min-w-0">
                <h2 className="line-clamp-2 text-[18px] font-medium leading-snug">{L.title(res.data.title)}</h2>
                <p className="text-[14px] text-ink-2">{L.area(res.data.areaLine)}</p>
                <BandLabel score={res.data.score} verdict={res.data.verdict} className="mt-1.5" />
              </div>
              <ScoreMark score={res.data.score} />
            </div>
            <p className="mt-2 line-clamp-3 text-[15px] leading-snug">{res.data.verdict}</p>
            <Button fullWidth className="mt-4" iconRight={<ArrowRightIcon width={18} height={18} />} onClick={() => router.push(routes.place(id, format))}>{t("place.sheet.more")}</Button>
          </>
        )}
      </section>
    </CardEnter>
  );
}
