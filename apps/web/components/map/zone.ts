// Радиус круга вокруг места на картах. Факты места («в 500 м») считаются в радиусе FACT_RADIUS_M вокруг точки
// (packages/places/build.ts), поэтому и круг — 500 м радиусом, а не searchZoneM (250 м = полуширина квадрата сетки):
// иначе подпись «500 м» и круг 250 м спорят (QA 20.12). Совпадение с бэкендом проверяет zone.test.ts.
export const FACT_RADIUS_M = 500;

/** Круг зоны для места из подбора (у адреса и закреплённого места searchZoneM нет — круга нет). */
export function placeZone(p: { lat: number; lon: number; searchZoneM?: number } | null | undefined) {
  return p?.searchZoneM ? { lng: p.lon, lat: p.lat, radiusM: FACT_RADIUS_M } : null;
}
