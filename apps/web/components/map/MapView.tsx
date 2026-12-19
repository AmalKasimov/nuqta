"use client";
import dynamic from "next/dynamic";

export interface MapPin {
  id: string;
  lng: number;
  lat: number;
  /** Оценка из API, целое 0–100. */
  score: number;
}
export interface MapViewProps {
  center: [number, number]; // [lng, lat]
  zoom?: number;
  pins?: MapPin[];
  selectedId?: string;
  onSelect?: (id: string) => void;
  /** Радиус зоны в метрах вокруг radiusCenter (или center). */
  radiusM?: number;
  radiusCenter?: [number, number];
  interactive?: boolean;
  className?: string;
}

const Inner = dynamic<MapViewProps>(() => import("./MapViewInner"), { ssr: false });

/** MapLibre GL + OpenFreeMap positron. Грузится только на клиенте (maplibre-gl не тянется в SSR и в первый бандл). */
export function MapView({ className, ...props }: MapViewProps) {
  return (
    <div className={`relative overflow-hidden bg-sunken ${className ?? ""}`}>
      <div aria-hidden="true" className="nq-skeleton absolute inset-0 bg-sunken" />
      <Inner {...props} className="absolute inset-0" />
    </div>
  );
}
