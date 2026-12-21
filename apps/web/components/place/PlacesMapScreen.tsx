"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import { Format, type PlaceDetail } from "@nuqta/contracts";
import { Button, IconButton, cx, press, useT, useToast } from "@nuqta/ui-kit";
import { MapView, placeZone, type GridGeoJSON, type MapPin } from "@/components/map";
import { BottomSheet, SIDE_SHEET_W, type Snap } from "@/components/shell";
import { BackIcon, SearchIcon } from "@/components/icons";
import { useApi } from "@/lib/app/ApiProvider";
import { routes } from "@/lib/app/routes";
import { useBack } from "@/lib/app/back";
import { useOpenThread } from "@/components/chat/useOpenThread";
import { PlaceSheetBody, PlaceSheetHeader, SHEET_HEADER_H } from "./PlaceSheetContent";
import { EmptyState, ScreenError } from "./ScreenState";
import { errorKind } from "./useLoad";
import { ChatIcon } from "./icons";

type Filter = "all" | Format;
type Batch = { status: "loading" } | { status: "ok"; byId: Map<string, PlaceDetail>; failed: number } | { status: "error"; kind: "offline" | "not_found" | "error"; message?: string };

const FORMATS = Format.options;
/** Ряд фильтров (12 + 40) от левого края, как на рефе; под ним «назад» (top 60, 44). */
const TOPBAR_H = 60;
const BACK_TOP = 60;
const FOOTER_H = 112;
const HANDLE_H = 24;
const PEEK_H = HANDLE_H + SHEET_HEADER_H + 12 + FOOTER_H;
const TILE = 512;
/** Вид до прихода мест: центр Ташкента — тайлы грузятся параллельно с запросами мест (без пустого экрана). */
const CITY: [number, number] = [69.2797, 41.3111];
const CITY_ZOOM = 11.5;
const EARTH = 40_075_016.686;
/** С этой ширины шторка и кнопки под ней — колонкой слева. */
const WIDE = 1024;

/** Зум, при котором от любого выбранного пина видны остальные в области над шторкой (half). */
function fitZoom(places: PlaceDetail[], w: number, h: number): number {
  if (places.length < 2) return 15;
  const lats = places.map((p) => p.lat);
  const lons = places.map((p) => p.lon);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const spanX = (Math.max(...lons) - Math.min(...lons)) * 111_320 * Math.cos((midLat * Math.PI) / 180);
  const spanY = (Math.max(...lats) - Math.min(...lats)) * 111_320;
  const availW = Math.max(120, w - 2 * 56);
  const availH = Math.max(120, h * 0.5 - TOPBAR_H - 2 * 40);
  // камера центрируется на выбранном пине, поэтому до любого другого может быть весь размах: берём ×2
  const need = Math.max((2 * spanX) / availW, (2 * spanY) / availH, 1e-6);
  const z = Math.log2((EARTH * Math.cos((midLat * Math.PI) / 180)) / (TILE * need));
  return Math.max(11, Math.min(15.5, z));
}

/** S6: карта на весь фон, пины «N из 100», фильтры по формату, шторка места. */
export function PlacesMapScreen() {
  const t = useT();
  const api = useApi();
  const router = useRouter();
  const toast = useToast();
  const sp = useSearchParams();
  const ids = useMemo(() => [...new Set((sp.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean))], [sp]);
  const idsKey = ids.join(",");
  const urlFormat = Format.safeParse(sp.get("format")).data;
  const focus = sp.get("focus");

  const [filter, setFilter] = useState<Filter>("all");
  const activeFormat: Format | undefined = filter === "all" ? urlFormat : filter;
  const fmtKey = activeFormat ?? "default";
  const [batches, setBatches] = useState<Record<string, Batch>>({});
  const [nonce, setNonce] = useState(0);
  const [selected, setSelected] = useState<string | null>(focus && ids.includes(focus) ? focus : (ids[0] ?? null));
  const [snap, setSnap] = useState<Snap>("half");
  const [vp, setVp] = useState({ w: 390, h: 844 });
  const warned = useRef(false);

  useEffect(() => {
    const read = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);

  // Все места параллельно; кэш по формату, чтобы переключение фильтров не перезагружало уже полученное.
  useEffect(() => {
    if (ids.length === 0) return;
    const cur = batches[fmtKey];
    if (cur && cur.status !== "error") return;
    let alive = true;
    setBatches((b) => ({ ...b, [fmtKey]: { status: "loading" } }));
    Promise.allSettled(ids.map((id) => api.place(id, activeFormat))).then((res) => {
      if (!alive) return;
      const byId = new Map<string, PlaceDetail>();
      let failed = 0;
      let firstErr: unknown;
      res.forEach((r, i) => {
        if (r.status === "fulfilled") byId.set(ids[i]!, r.value);
        else {
          failed++;
          firstErr ??= r.reason;
        }
      });
      setBatches((b) => ({ ...b, [fmtKey]: byId.size ? { status: "ok", byId, failed } : { status: "error", ...errorKind(firstErr) } }));
    });
    return () => {
      alive = false;
    };
    // batches намеренно не в зависимостях: эффект смотрит кэш на момент смены ключа
  }, [api, idsKey, fmtKey, nonce]);

  const base = batches[urlFormat ?? "default"];
  const cur = batches[fmtKey];
  const baseMap = base?.status === "ok" ? base.byId : null;

  useEffect(() => {
    if (base?.status === "ok" && base.failed > 0 && !warned.current) {
      warned.current = true;
      toast.show({ message: t("place.map.pinsFailed", { n: base.failed }) });
    }
  }, [base, t, toast]);

  // Счётчики фильтров: сколько мест лучше всего подходят под формат (formats из API, по убыванию оценки).
  const bestFormat = useMemo(() => {
    const m = new Map<string, Format>();
    if (baseMap) for (const [id, p] of baseMap) {
      const best = [...p.formats].sort((a, b) => b.score - a.score)[0];
      if (best) m.set(id, best.format);
    }
    return m;
  }, [baseMap]);
  const counts = useMemo(() => {
    const c = new Map<Format, number>();
    for (const f of bestFormat.values()) c.set(f, (c.get(f) ?? 0) + 1);
    return c;
  }, [bestFormat]);

  const visibleIds = useMemo(() => {
    if (!baseMap) return [];
    const loaded = ids.filter((id) => baseMap.has(id));
    return filter === "all" ? loaded : loaded.filter((id) => bestFormat.get(id) === filter);
  }, [baseMap, ids, filter, bestFormat]);

  useEffect(() => {
    if (visibleIds.length && (!selected || !visibleIds.includes(selected))) setSelected(visibleIds[0]!);
  }, [visibleIds, selected]);

  const curMap = cur?.status === "ok" ? cur.byId : null;
  const placeFor = (id: string) => curMap?.get(id) ?? null;

  const pins: MapPin[] = useMemo(
    () =>
      visibleIds.flatMap((id) => {
        const p = curMap?.get(id) ?? baseMap?.get(id);
        // номер — место в списке (как в шорт-листе в чате), чтобы и свёрнутый пин было видно, какой он
        return p ? [{ id, lat: p.lat, lng: p.lon, score: p.score, n: ids.indexOf(id) + 1 }] : [];
      }),
    [visibleIds, curMap, baseMap, ids],
  );

  const zoom = useMemo(() => (baseMap ? fitZoom([...baseMap.values()], vp.w, vp.h) : 14), [baseMap, vp.w, vp.h]);
  const sel = selected ? (curMap?.get(selected) ?? baseMap?.get(selected) ?? null) : null;

  // Камера: выбранный пин в центре видимой области над шторкой — через padding карты (в full остаётся прежний).
  const lastSnap = useRef<Exclude<Snap, "full">>("half");
  if (snap !== "full") lastSnap.current = snap;
  const sheetVisible = lastSnap.current === "peek" ? PEEK_H : Math.round(vp.h * 0.5);
  // Десктоп: шторка колонкой слева (QA 20.12: по центру она закрывала середину карты), центр карты — правее неё.
  const wide = vp.w >= WIDE;
  const padding = useMemo(
    () => (wide ? { top: TOPBAR_H, bottom: 0, left: SIDE_SHEET_W + 16 } : { top: TOPBAR_H, bottom: sheetVisible }),
    [sheetVisible, wide],
  );
  const center = useMemo<[number, number] | null>(() => (sel ? [sel.lon, sel.lat] : null), [sel?.lat, sel?.lon]);
  // Место из подбора — квадрат сетки, а не дверь: круг зоны поиска вокруг выбранного пина.
  const zone = useMemo(() => placeZone(sel), [sel?.lat, sel?.lon, sel?.searchZoneM]);

  // Слой сетки 500 м по формату (api.mapGrid); ошибка — просто без слоя, пины важнее.
  const [gridOn, setGridOn] = useState(true);
  const [grids, setGrids] = useState<Record<string, GridGeoJSON | null>>({});
  useEffect(() => {
    if (!gridOn || fmtKey in grids) return;
    let alive = true;
    api.mapGrid(activeFormat).then(
      (g) => alive && setGrids((x) => ({ ...x, [fmtKey]: g })),
      () => alive && setGrids((x) => ({ ...x, [fmtKey]: null })),
    );
    return () => {
      alive = false;
    };
  }, [api, gridOn, fmtKey]);
  const grid = gridOn ? (grids[fmtKey] ?? null) : null;

  // Первый кадр — все пины в рамке (над шторкой), а не весь Ташкент; после выбора пина камера идёт за выбранным.
  const [picked, setPicked] = useState(false);
  const fit = useMemo<[number, number][] | undefined>(
    () => (!picked && pins.length > 1 ? pins.map((p) => [p.lng, p.lat] as [number, number]) : undefined),
    [picked, pins],
  );

  const select = (id: string) => {
    setPicked(true);
    setSelected(id);
    if (snap === "peek") setSnap("half");
  };
  const retry = () => {
    setBatches((b) => {
      const n = { ...b };
      delete n[fmtKey];
      return n;
    });
    setNonce((x) => x + 1);
  };
  const back = useBack();
  const openThread = useOpenThread();
  const home = () => router.push(routes.find());

  // Бейдж формата — только когда оценка посчитана под известный формат (из URL или фильтра).
  const formatLabel = activeFormat ? t(`place.format.${activeFormat}`) : undefined;
  const shown = selected ? placeFor(selected) : null;
  const loadingSheet = ids.length > 0 && (!cur || cur.status === "loading");
  const errored = cur?.status === "error" ? cur : null;

  return (
    <div className="fixed inset-y-0 left-[var(--nav-w)] right-0 overflow-hidden bg-sunken">
      <div className="absolute inset-0">
        <MapView center={center ?? CITY} zoom={center ? zoom : CITY_ZOOM} fit={fit} pins={pins} selectedId={selected ?? undefined} onSelect={select} padding={padding} grid={grid} zone={zone} className="size-full" />
      </div>

      {/* верх: фильтры-пилюли от левого края (горизонтальный скролл без полосы), под ними «назад» — ряд не сдвигается */}
      {baseMap && (
        <div className="absolute inset-x-0 top-0 z-20 overflow-x-auto overscroll-x-contain px-[var(--screen-pad)] pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div data-block="map-filters" className="flex w-max items-center gap-2">
            <div role="radiogroup" aria-label={t("place.map.filters")} className="flex shrink-0 gap-2">
              <FilterPill label={t("place.map.all")} count={baseMap.size} selected={filter === "all"} onClick={() => setFilter("all")} />
              {FORMATS.filter((f) => counts.get(f)).map((f) => (
                <FilterPill key={f} label={t(`place.format.${f}`)} count={counts.get(f)!} selected={filter === f} onClick={() => setFilter(f)} />
              ))}
            </div>
            <motion.button
              type="button"
              aria-pressed={gridOn}
              onClick={() => setGridOn((v) => !v)}
              {...press}
              className={cx(
                "inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-pill px-4 text-[15px] shadow-[0_2px_8px_color-mix(in_srgb,var(--color-ink)_12%,transparent)] transition-colors duration-150",
                gridOn ? "bg-accent-soft text-accent-ink" : "bg-surface text-ink-2",
              )}
            >
              <span aria-hidden="true" className={cx("size-3 rounded-[3px] transition-colors duration-150", gridOn ? "bg-accent" : "bg-bar")} />
              {t("place.map.grid")}
            </motion.button>
          </div>
        </div>
      )}
      {/* «назад» по истории + всегда видимый выход на главный чат (экран могли открыть по ссылке, истории нет) */}
      <div data-block="map-nav" className="absolute left-[var(--screen-pad)] z-20 flex items-center gap-2" style={{ top: BACK_TOP }}>
        <IconButton icon={<BackIcon />} label={t("place.back")} onClick={back} variant="secondary" className="shadow-[0_2px_8px_color-mix(in_srgb,var(--color-ink)_12%,transparent)]" />
        <motion.button
          type="button"
          data-block="map-home"
          onClick={home}
          {...press}
          className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-pill bg-surface pl-3.5 pr-4 text-[15px] font-medium text-ink shadow-[0_2px_8px_color-mix(in_srgb,var(--color-ink)_12%,transparent)]"
        >
          <SearchIcon width={18} height={18} className="text-accent" />
          {t("place.map.home")}
        </motion.button>
      </div>

      {ids.length === 0 ? (
        <div className="absolute inset-x-0 bottom-0 z-40 mx-auto max-w-[560px] rounded-t-card bg-surface px-[var(--screen-pad)] pb-8 pt-4">
          <EmptyState text={t("place.map.empty")} />
        </div>
      ) : errored && !baseMap ? (
        <div className="absolute inset-x-0 bottom-0 z-40 mx-auto max-w-[560px] rounded-t-card bg-surface px-[var(--screen-pad)] pb-8 pt-4">
          <ScreenError kind={errored.kind} message={errored.message} onRetry={retry} />
        </div>
      ) : (
        <>
          <BottomSheet snap={snap} onSnapChange={setSnap} peekHeight={PEEK_H} topGap={BACK_TOP + 44 + 12} side={wide} header={<PlaceSheetHeader key={shown?.placeId ?? "sk"} place={loadingSheet ? null : shown} formatLabel={formatLabel} />}>
            {errored ? (
              <ScreenError kind={errored.kind} message={errored.message} onRetry={retry} />
            ) : shown && !loadingSheet ? (
              <div key={shown.placeId}>
                <PlaceSheetBody place={shown} format={activeFormat} />
              </div>
            ) : null}
            <div aria-hidden="true" style={{ height: FOOTER_H }} />
          </BottomSheet>
          {sel && (
            <div
              className={cx("fixed bottom-0 z-50 flex flex-col items-center gap-1 bg-surface px-[var(--screen-pad)] pb-[max(8px,env(safe-area-inset-bottom))] pt-3", wide ? "left-[calc(var(--nav-w)+var(--screen-pad))]" : "inset-x-0 mx-auto w-full max-w-[560px]")}
              style={{ minHeight: FOOTER_H, ...(wide ? { width: SIDE_SHEET_W } : {}) }}
            >
              <Button data-block="sheet-cta" variant="primary" size="lg" fullWidth className="text-[17px]" onClick={() => router.push(routes.order(sel.placeId))}>
                {t("place.sheet.checkFlow")}
              </Button>
              <div className="flex items-center gap-5">
                <button type="button" onClick={() => setSnap("full")} className="h-10 text-[16px] underline decoration-1 underline-offset-4">
                  {t("place.sheet.more")}
                </button>
                <button
                  type="button"
                  onClick={() => void openThread(sel.placeId, undefined, activeFormat)}
                  className="inline-flex h-10 items-center gap-1.5 text-[16px] text-ink-2"
                >
                  <ChatIcon width={18} height={18} />
                  {t("place.sheet.ask")}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function FilterPill({ label, count, selected, onClick }: { label: string; count: number; selected: boolean; onClick: () => void }) {
  return (
    <motion.button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      {...press}
      className={cx(
        "inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-pill px-4 text-[15px] shadow-[0_2px_8px_color-mix(in_srgb,var(--color-ink)_12%,transparent)] transition-colors duration-150",
        selected ? "bg-ink text-bg" : "bg-surface text-ink",
      )}
    >
      {label}
      <span className={cx("tabular-nums", selected ? "text-bg/70" : "text-ink-3")}>{count}</span>
    </motion.button>
  );
}
