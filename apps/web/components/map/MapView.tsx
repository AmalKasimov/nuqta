"use client";
import dynamic from "next/dynamic";

export interface MapPin {
  id: string;
  lng: number;
  lat: number;
  /** Оценка из API, целое 0–100. */
  score: number;
  /** Номер в шорт-листе: пин-кружок с номером вместо «N из 100» (мини-карта рядом со списком, без наложений). */
  rank?: number;
  /** Номер места в списке на полноэкранной карте: «2 · 73 из 100»; свёрнутый пин — кружок с этим номером, не пустое кольцо. */
  n?: number;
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
  /** Зона поиска вокруг точки (место из подбора = квадрат сетки, а не дверь): мягкий круг, появляется fade. */
  zone?: { lng: number; lat: number; radiusM: number } | null;
  interactive?: boolean;
  className?: string;
  /** Отступы видимой области в px (шторка, верхняя панель): центр камеры считается внутри неё. */
  padding?: MapPadding;
  /** Слой сетки 500 м (GeoJSON из api.mapGrid): полупрозрачная заливка по properties.score, под пинами и подписями. */
  grid?: GridGeoJSON | null;
  /** Тап по квадрату сетки (id ячейки) или мимо сетки (null). */
  onCell?: (id: string | null) => void;
  /** Вписать точки в кадр (с отступом под подписи пинов) вместо center/zoom: [[lng, lat], …]. */
  fit?: [number, number][];
}
export interface MapPadding {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
}
export interface GridGeoJSON {
  type: "FeatureCollection";
  features: { type: "Feature"; geometry: { type: "Polygon" | "MultiPolygon"; coordinates: unknown[] }; properties: { id: string; score: number } }[];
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
