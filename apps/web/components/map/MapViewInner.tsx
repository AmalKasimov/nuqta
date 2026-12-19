"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Map as MLMap, Marker } from "maplibre-gl";
import { useT } from "@nuqta/ui-kit";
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

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export default function MapViewInner({ center, zoom = 14, pins = [], selectedId, onSelect, radiusM, radiusCenter, className, interactive = true }: MapViewProps) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const markers = useRef<Map<string, Marker>>(new Map());
  const [els, setEls] = useState<Map<string, HTMLElement>>(new Map());
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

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
        m.on("load", () => !cancelled && setReady(true));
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
    if (ready) map.current?.easeTo({ center, zoom, duration: 400 });
  }, [center[0], center[1], zoom, ready]);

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

  return (
    <div className={`overflow-hidden bg-sunken ${className ?? "relative size-full"}`}>
      <div ref={box} className="size-full" />
      {failed && <div className="absolute inset-0 flex items-center justify-center text-[14px] text-ink-2">{t("map.unavailable")}</div>}
      {pins.map((p) => {
        const el = els.get(p.id);
        return el ? createPortal(<Pin score={p.score} selected={p.id === selectedId} onClick={() => onSelect?.(p.id)} />, el, p.id) : null;
      })}
    </div>
  );
}
