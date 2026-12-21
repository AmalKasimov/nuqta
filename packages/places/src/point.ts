/** id места по точке адреса. Чистый модуль: форма подбора собирает id на клиенте, build.ts разбирает его на сервере. */
export const pointPlaceId = (lat: number, lon: number) => `pt-${lat.toFixed(5)}_${lon.toFixed(5)}`;
