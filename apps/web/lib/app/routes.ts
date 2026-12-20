// Единственный источник URL экранов (docs/04 «Маршруты»). Экраны ссылаются только через эти функции.
const q = (o: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
};
export const routes = {
  /** S1–S5: главный чат-интервью. */
  home: () => "/",
  /** S8: чат места (тред). Без threadId-а в URL контекст передаётся через query при первом открытии. */
  /** format — под какой формат смотрели место (шорт-лист, шторка); неизвестен — не передаём. */
  thread: (threadId: string, ctx?: { placeId: string; measurementId?: string; format?: string }) =>
    `/t/${encodeURIComponent(threadId)}${q({ placeId: ctx?.placeId, measurementId: ctx?.measurementId, format: ctx?.format })}`,
  /** S6: карта со шторкой места; ids — пины шорт-листа, focus — выбранный. */
  map: (o: { ids: string[]; focus?: string; format?: string }) => `/places${q({ ids: o.ids.join(","), focus: o.focus, format: o.format })}`,
  /** S9: заказ замера. */
  order: (placeId: string) => `/order/${encodeURIComponent(placeId)}`,
  /** S10: результат замера. */
  measurement: (id: string) => `/measurements/${encodeURIComponent(id)}`,
  /** S11: детальная аналитика замера. */
  analytics: (id: string, tab?: "flow" | "people" | "cars" | "time") => `/measurements/${encodeURIComponent(id)}/analytics${q({ tab })}`,
  /** «Камера сейчас» (docs/13, за флагом SALES_BOT): обезличенный живой просмотр; m — замер для водяного знака и графика. */
  live: (placeId: string, measurementId?: string) => `/places/${encodeURIComponent(placeId)}/live${q({ m: measurementId })}`,
  /** S12: паспорт помещения (свой) и публичный. */
  /** S12: создание паспорта арендодателем. */
  passportNew: () => "/passports/new",
  passport: (id: string) => `/passports/${encodeURIComponent(id)}`,
  publicPassport: (token: string) => `/p/${encodeURIComponent(token)}`,
  /** Профиль: имя, занятие, желаемый формат, язык, очистка истории. */
  profile: () => "/profile",
} as const;

/** Внешняя ссылка: точка в Яндекс Картах (pt = долгота,широта). Только чтобы открыть место у себя в навигаторе. */
const YANDEX_MAPS = "https://yandex.uz/maps/";
export const yandexMapsUrl = (lat: number, lon: number) =>
  `${YANDEX_MAPS}?pt=${lon.toFixed(6)},${lat.toFixed(6)}&z=17&l=map`;
