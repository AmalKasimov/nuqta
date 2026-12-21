"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Map as MLMap, Marker } from "maplibre-gl";
import { useLocale, useReducedMotion, useT } from "@nuqta/ui-kit";
import { toEnglish } from "@nuqta/places/i18n";
import { Pin } from "./Pin";
import type { MapViewProps } from "./MapView";

export const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

/** Круг радиуса как полигон GeoJSON (метры → градусы, достаточно для зоны 100–2000 м). */
export function circlePolygon(lng: number, lat: number, radiusM: number, steps = 72) {
  const dLat = radiusM / 111_320;
  const dLng = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180));
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    ring.push([lng + dLng * Math.cos(a), lat + dLat * Math.sin(a)]);
  }
  return { type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [ring] } };
}

/** Зона поиска — мягче радиуса: заливка и пунктир акцентом с низкой прозрачностью. */
const ZONE_FILL = 0.08;
const ZONE_LINE = 0.5;

/** Ориентиры (метро, ТЦ, базары, телебашня…) — снапшот OSM из scripts/landmarks.mjs; один запрос на вкладку. */
type Landmark = { id: string; kind: string; ru: string; uz: string; lat: number; lon: number };
let landmarksReq: Promise<Landmark[]> | null = null;
const loadLandmarks = () =>
  (landmarksReq ??= fetch("/data/landmarks.json")
    .then((r) => (r.ok ? r.json() : { landmarks: [] }))
    .then((d: { landmarks: Landmark[] }) => d.landmarks)
    .catch(() => ((landmarksReq = null), [])));
/** Метро и крупные точки города видны с обзорного масштаба, ТЦ и базары — ближе, чтобы не засорять карту. */
const MAJOR = ["metro", "tower", "airport", "rail", "square", "sight", "park"];

/** Подписи улиц и районов подложки — на языке интерфейса (в стиле positron латиница + кириллица вперемешку). */
const baseLabel = (locale: string) =>
  locale === "uz"
    ? ["coalesce", ["get", "name:uz"], ["get", "name:latin"], ["get", "name"]]
    : locale === "en"
      ? ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name:latin"], ["get", "name"]]
      : ["coalesce", ["get", "name:ru"], ["get", "name:nonlatin"], ["get", "name"]];

/** Ориентиры есть на ru и uz: для en — узбекская латиница с английским родовым словом («Chorsu market»). */
const landmarkEn = (uz: string) => toEnglish(uz).replace(/[ʻʼ‘’`]/g, "'").replace(/\s+metrosi$/i, " metro").replace(/\s+bozori?$/i, " market").replace(/\s+(?:bog'i|parki)$/i, " park").replace(/\s+maydoni$/i, " square")
  .replace(/\s+aeroporti$/i, " airport").replace(/\s+vokzali$/i, " station").replace(/\s+savdo markazi$/i, " mall").replace(/\s+teleminorasi$/i, " TV tower");

/** Коробка пина для раскладки (px): «73 из 100» и кружок-номер; точка — низ пина. */
const PIN_BOX = { w: 96, h: 34 };
const PIN_BOX_N = { w: 120, h: 34 };
const RANK_BOX = { w: 32, h: 32 };

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Один и тот же пустой список: новый на каждый рендер зациклил бы эффект маркеров. */
const NO_PINS: NonNullable<MapViewProps["pins"]> = [];

export default function MapViewInner({ center, zoom = 14, pins = NO_PINS, selectedId, onSelect, radiusM, radiusCenter, zone, className, interactive = true, padding, grid, fit, onCell }: MapViewProps) {
  const t = useT();
  const locale = useLocale();
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const markers = useRef<Map<string, Marker>>(new Map());
  const [els, setEls] = useState<Map<string, HTMLElement>>(new Map());
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Пины, которые не помещаются рядом с более важными, сворачиваются в точку (выбранный — никогда). */
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    let m: MLMap | undefined;
    (async () => {
      try {
        const ml = await import("maplibre-gl");
        if (cancelled || !box.current) return;
        ml.setWorkerUrl(`${location.origin}/maplibre/maplibre-gl-worker.mjs`);
        m = new ml.Map({ container: box.current, style: STYLE_URL, center, zoom, interactive, attributionControl: { compact: true } });
        map.current = m;
        m.on("load", () => {
          if (cancelled) return;
          // Компактная атрибуция MapLibre стартует раскрытой и закрывает мини-карты: сворачиваем, кнопка «i» остаётся.
          box.current?.querySelector(".maplibregl-ctrl-attrib.maplibregl-compact-show")?.classList.remove("maplibregl-compact-show");
          setReady(true);
        });
        m.on("error", (e) => {
          if (!cancelled && !m?.loaded() && String(e.error?.message ?? "").match(/webgl|context/i)) setFailed(true);
        });
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      markers.current.clear();
      m?.remove();
      map.current = null;
    };
    // карта создаётся один раз; перемещение — отдельным эффектом
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    const pad = { top: padding?.top ?? 0, bottom: padding?.bottom ?? 0, left: padding?.left ?? 0, right: padding?.right ?? 0 };
    if (fit && fit.length > 0) {
      // Пин — подпись над точкой (~36 px вверх, ~50 px в стороны): отступ, чтобы ни одна не обрезалась краем.
      const lngs = fit.map((p) => p[0]), lats = fit.map((p) => p[1]);
      const bounds: [[number, number], [number, number]] = [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]];
      m.fitBounds(bounds, { padding: { top: pad.top + 52, bottom: pad.bottom + 16, left: pad.left + 56, right: pad.right + 56 }, maxZoom: 16, duration: 0 });
      return;
    }
    // prefers-reduced-motion: камера прыгает без перелёта
    if (reduced) m.jumpTo({ center, zoom, padding: pad });
    else m.easeTo({ center, zoom, padding: pad, duration: 400 });
  }, [center[0], center[1], zoom, ready, padding?.top, padding?.bottom, padding?.left, padding?.right, reduced, fit ? JSON.stringify(fit) : ""]);

  // Подписи подложки на языке интерфейса.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    for (const l of m.getStyle().layers) {
      if (l.type !== "symbol" || l.id.startsWith("lm-") || l.id === "pin-block") continue;
      const tf = m.getLayoutProperty(l.id, "text-field");
      if (tf && JSON.stringify(tf).includes('"name')) m.setLayoutProperty(l.id, "text-field", baseLabel(locale) as never);
    }
  }, [ready, locale]);

  // Сетка 500 м: заливка акцентом, прозрачность растёт со score; ниже подписей карты (первый symbol-слой).
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    const data = grid ?? { type: "FeatureCollection" as const, features: [] };
    const src = m.getSource("grid") as import("maplibre-gl").GeoJSONSource | undefined;
    if (src) src.setData(data as Parameters<import("maplibre-gl").GeoJSONSource["setData"]>[0]);
    else {
      const beforeId = m.getStyle().layers.find((l) => l.type === "symbol")?.id;
      m.addSource("grid", { type: "geojson", data: data as Parameters<import("maplibre-gl").GeoJSONSource["setData"]>[0] });
      m.addLayer(
        {
          id: "grid-fill",
          type: "fill",
          source: "grid",
          paint: {
            "fill-color": cssVar("--color-accent"),
            "fill-opacity": ["interpolate", ["linear"], ["get", "score"], 0, 0, 50, onCell ? 0.06 : 0.03, 100, onCell ? 0.6 : 0.22],
            "fill-outline-color": cssVar("--color-surface"),
          },
        },
        m.getLayer("zone-fill") ? "zone-fill" : m.getLayer("radius-fill") ? "radius-fill" : beforeId,
      );
    }
  }, [ready, grid]);

  // Тап по квадрату сетки.
  const cellRef = useRef(onCell);
  cellRef.current = onCell;
  const cells = Boolean(onCell);
  useEffect(() => {
    const m = map.current;
    if (!ready || !m || !cells) return;
    const at = (p: import("maplibre-gl").PointLike) => (m.getLayer("grid-fill") ? m.queryRenderedFeatures(p, { layers: ["grid-fill"] })[0] : undefined);
    const click = (e: import("maplibre-gl").MapMouseEvent) => cellRef.current?.((at(e.point)?.properties.id as string | undefined) ?? null);
    const move = (e: import("maplibre-gl").MapMouseEvent) => {
      m.getCanvas().style.cursor = at(e.point) ? "pointer" : "";
    };
    m.on("click", click);
    m.on("mousemove", move);
    return () => {
      m.off("click", click);
      m.off("mousemove", move);
    };
  }, [ready, cells]);

  // Ориентиры: приглушённая точка + подпись с зума 13 (мелкие — с 15), ниже пинов и выше сетки; метро — серый кружок с «M».
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    let alive = true;
    loadLandmarks().then((list) => {
      if (!alive || !map.current) return;
      const data = {
        type: "FeatureCollection" as const,
        features: list.map((l) => ({
          type: "Feature" as const,
          properties: { kind: l.kind, name: locale === "uz" ? l.uz : locale === "en" ? landmarkEn(l.uz) : l.ru, major: MAJOR.includes(l.kind) ? 1 : 0 },
          geometry: { type: "Point" as const, coordinates: [l.lon, l.lat] },
        })),
      };
      const src = m.getSource("landmarks") as import("maplibre-gl").GeoJSONSource | undefined;
      if (src) return src.setData(data);
      const ink2 = cssVar("--color-ink-2"), ink3 = cssVar("--color-ink-3"), surface = cssVar("--color-surface");
      const font = ["Noto Sans Regular"];
      m.addSource("landmarks", { type: "geojson", data });
      // все слои ориентиров — под невидимыми коробками пинов: подписи уступают место пинам
      const before = m.getLayer("pin-block") ? "pin-block" : undefined;
      const major = ["==", ["get", "major"], 1] as const;
      const minor = ["==", ["get", "major"], 0] as const;
      const metro = ["==", ["get", "kind"], "metro"] as const;
      m.addLayer({ id: "lm-dot-minor", type: "circle", source: "landmarks", minzoom: 14, filter: minor as never,
        paint: { "circle-radius": 2.5, "circle-color": ink3, "circle-opacity": 0.6, "circle-stroke-color": surface, "circle-stroke-width": 1 } }, before);
      // Ориентиры — фон, не места: маленькая приглушённая точка без акцента, чтобы не путать с пинами (QA 20.12).
      m.addLayer({ id: "lm-dot", type: "circle", source: "landmarks", minzoom: 11.5, filter: ["all", major, ["!", metro]] as never,
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11.5, 2, 15, 3.5], "circle-color": ink3, "circle-opacity": 0.7, "circle-stroke-color": surface, "circle-stroke-width": 1 } }, before);
      m.addLayer({ id: "lm-metro", type: "circle", source: "landmarks", minzoom: 10.5, filter: metro as never,
        paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 3, 15, 7], "circle-color": ink2, "circle-stroke-color": surface, "circle-stroke-width": 1 } }, before);
      m.addLayer({ id: "lm-metro-m", type: "symbol", source: "landmarks", minzoom: 12.5, filter: metro as never,
        layout: { "text-field": "M", "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 12.5, 8, 15, 11], "text-allow-overlap": true, "text-ignore-placement": true },
        paint: { "text-color": surface } }, before);
      m.addLayer({ id: "lm-label", type: "symbol", source: "landmarks", minzoom: 13, filter: ["any", major, [">=", ["zoom"], 15]] as never,
        layout: {
          "text-field": ["get", "name"], "text-font": font, "text-size": ["interpolate", ["linear"], ["zoom"], 13, 10, 16, 12],
          "text-anchor": "left", "text-offset": [0.9, 0], "text-max-width": 9, "text-optional": true,
          "symbol-sort-key": ["case", metro, 0, major, 1, 2] as never,
        },
        paint: { "text-color": ink3, "text-halo-color": surface, "text-halo-width": 1.5 } }, before);
    });
    return () => {
      alive = false;
    };
  }, [ready, locale]);

  // Пины: DOM-маркеры, содержимое рисует React через портал.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    let alive = true;
    (async () => {
      const ml = await import("maplibre-gl");
      if (!alive) return;
      const next = new Map<string, HTMLElement>();
      const keep = new Set(pins.map((p) => p.id));
      for (const [id, mk] of markers.current) {
        if (!keep.has(id)) {
          mk.remove();
          markers.current.delete(id);
        }
      }
      for (const p of pins) {
        let mk = markers.current.get(p.id);
        if (!mk) {
          const el = document.createElement("div");
          mk = new ml.Marker({ element: el, anchor: "bottom", offset: [0, -4] }).setLngLat([p.lng, p.lat]).addTo(m);
          markers.current.set(p.id, mk);
        } else mk.setLngLat([p.lng, p.lat]);
        next.set(p.id, mk.getElement());
      }
      setEls(next);
    })();
    return () => {
      alive = false;
    };
  }, [pins, ready]);

  // Раскладка пинов: выбранный сверху, затем по оценке; пересекающиеся с более важными — точкой.
  // Невидимые коробки пинов в слое symbol: подписи ориентиров и улиц их обходят (коллизии MapLibre).
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    const order = [...pins].sort((a, b) => Number(b.id === selectedId) - Number(a.id === selectedId) || b.score - a.score);
    const layout = () => {
      const placed: { x: number; y: number; w: number; h: number }[] = [];
      const hide = new Set<string>();
      order.forEach((p, i) => {
        const el = markers.current.get(p.id)?.getElement();
        if (el) el.style.zIndex = String(order.length - i + (p.id === selectedId ? 10 : 0));
        const box = p.rank !== undefined ? RANK_BOX : p.n !== undefined ? PIN_BOX_N : PIN_BOX;
        const pt = m.project([p.lng, p.lat]);
        const hit = placed.some((q) => Math.abs(q.x - pt.x) < (q.w + box.w) / 2 && Math.abs(q.y - pt.y) < (q.h + box.h) / 2);
        if (hit && p.id !== selectedId && p.rank === undefined) hide.add(p.id);
        else placed.push({ x: pt.x, y: pt.y, ...box });
      });
      setCollapsed((prev) => (prev.size === hide.size && [...hide].every((id) => prev.has(id)) ? prev : hide));
      const data = {
        type: "FeatureCollection" as const,
        features: order
          .filter((p) => !hide.has(p.id))
          .map((p) => ({ type: "Feature" as const, properties: { rank: p.rank !== undefined ? 1 : 0 }, geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] } })),
      };
      const src = m.getSource("pins") as import("maplibre-gl").GeoJSONSource | undefined;
      if (src) src.setData(data);
      else {
        m.addSource("pins", { type: "geojson", data });
        m.addLayer({
          id: "pin-block",
          type: "symbol",
          source: "pins",
          layout: {
            "text-field": ["case", ["==", ["get", "rank"], 1], "MM", "MMMMMMM"] as never,
            "text-font": ["Noto Sans Regular"],
            "text-size": 16,
            "text-padding": 6,
            "text-anchor": "bottom",
            "text-offset": [0, -0.3],
            "text-allow-overlap": true,
            "text-ignore-placement": false,
          },
          paint: { "text-opacity": 0 },
        });
      }
    };
    layout();
    m.on("moveend", layout);
    return () => {
      m.off("moveend", layout);
    };
  }, [pins, selectedId, ready]);

  // Радиус-круг.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    const c = radiusCenter ?? center;
    const data = radiusM ? circlePolygon(c[0], c[1], radiusM) : { type: "FeatureCollection" as const, features: [] };
    const src = m.getSource("radius") as import("maplibre-gl").GeoJSONSource | undefined;
    if (src) src.setData(data);
    else {
      const accent = cssVar("--color-accent");
      m.addSource("radius", { type: "geojson", data });
      m.addLayer({ id: "radius-fill", type: "fill", source: "radius", paint: { "fill-color": accent, "fill-opacity": 0.12 } });
      m.addLayer({ id: "radius-line", type: "line", source: "radius", paint: { "line-color": accent, "line-width": 1.5, "line-opacity": 0.7 } });
    }
  }, [ready, radiusM, radiusCenter?.[0], radiusCenter?.[1], center[0], center[1]]);

  // Зона поиска (searchZoneM): мягкий круг акцентом ниже подписей; смена места — fade 0 → цель (reduced: сразу).
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    const data = zone ? circlePolygon(zone.lng, zone.lat, zone.radiusM) : { type: "FeatureCollection" as const, features: [] };
    const src = m.getSource("zone") as import("maplibre-gl").GeoJSONSource | undefined;
    if (src) src.setData(data);
    else {
      const accent = cssVar("--color-accent");
      const beforeId = m.getStyle().layers.find((l) => l.type === "symbol")?.id;
      m.addSource("zone", { type: "geojson", data });
      m.addLayer({ id: "zone-fill", type: "fill", source: "zone", paint: { "fill-color": accent, "fill-opacity": 0 } }, beforeId);
      m.addLayer({ id: "zone-line", type: "line", source: "zone", paint: { "line-color": accent, "line-width": 1.5, "line-opacity": 0, "line-dasharray": [2, 2] } }, beforeId);
    }
    if (!zone) return;
    const show = () => {
      const tr = { duration: reduced ? 0 : 300, delay: 0 };
      m.setPaintProperty("zone-fill", "fill-opacity-transition", tr);
      m.setPaintProperty("zone-line", "line-opacity-transition", tr);
      m.setPaintProperty("zone-fill", "fill-opacity", ZONE_FILL);
      m.setPaintProperty("zone-line", "line-opacity", ZONE_LINE);
    };
    m.setPaintProperty("zone-fill", "fill-opacity-transition", { duration: 0, delay: 0 });
    m.setPaintProperty("zone-line", "line-opacity-transition", { duration: 0, delay: 0 });
    m.setPaintProperty("zone-fill", "fill-opacity", 0);
    m.setPaintProperty("zone-line", "line-opacity", 0);
    // два кадра: сначала карта отрисует 0, потом пойдёт переход к цели
    let id = requestAnimationFrame(() => (id = requestAnimationFrame(show)));
    return () => cancelAnimationFrame(id);
  }, [ready, zone?.lng, zone?.lat, zone?.radiusM, reduced]);

  return (
    <div className={`overflow-hidden bg-sunken ${className ?? "relative size-full"}`}>
      <div ref={box} className="size-full" />
      {/* заглушка, пока не пришли стиль и первые тайлы: не пустой серый экран */}
      {!ready && !failed && <div aria-hidden="true" className="nq-skeleton pointer-events-none absolute inset-0 bg-sunken" />}
      {failed && <div className="absolute inset-0 flex items-center justify-center text-[14px] text-ink-2">{t("map.unavailable")}</div>}
      {pins.map((p) => {
        const el = els.get(p.id);
        return el ? createPortal(<Pin score={p.score} rank={p.rank} n={p.n} selected={p.id === selectedId} compact={collapsed.has(p.id)} onClick={() => onSelect?.(p.id)} />, el, p.id) : null;
      })}
    </div>
  );
}
