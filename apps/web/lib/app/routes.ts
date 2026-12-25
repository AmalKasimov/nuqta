// Единственный источник URL экранов (docs/04 «Маршруты»). Экраны ссылаются только через эти функции.
const q = (o: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
};
export const routes = {
  /** Обзор платформы: форма подбора, камеры, свои места. */
  home: () => "/",
  /** Подбор без чата: форма и результаты; параметры в URL, поэтому ссылкой можно поделиться. */
  find: (o: { mode?: "pick" | "address"; format?: string; district?: string; rent?: number } = {}) =>
    `/find${q({ mode: o.mode === "address" ? "address" : undefined, format: o.format, district: o.district, rent: o.rent ? String(o.rent) : undefined })}`,
  /** Калькулятор: сколько чеков нужно точке. Числа расчёта передаются после «#». */
  calc: () => "/calc",
  /** Ручной счёт прохожих с телефона. */
  count: () => "/count",
  /** Разбор: где точка отстаёт от другой точки того же владельца. */
  diagnose: () => "/diagnose",
  /** Карта города с оценкой каждого квадрата. */
  cityMap: (format?: string) => `/map${q({ format })}`,
  /** Живое распознавание: камера устройства, запись, камера по ссылке. measurementId — счёт с неё идёт в замер. */
  cameras: (measurementId?: string) => `/cameras${q({ measurement: measurementId })}`,
  /** Мои места и замеры. */
  my: (tab?: "places" | "measurements") => `/my${q({ tab: tab === "measurements" ? tab : undefined })}`,
  /** S1–S5: чат-помощник (интервью). */
  chat: () => "/chat",
  /** Страница места с вкладками. */
  place: (placeId: string, format?: string, tab?: string) => `/places/${encodeURIComponent(placeId)}${q({ format, tab })}`,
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
  /** Статьи для поиска: язык и статья в адресе. Без статьи — список. */
  guides: (lang: string, slug?: string) => `/guides/${lang}${slug ? `/${slug}` : ""}`,
  /** Профиль: имя, занятие, желаемый формат, язык, очистка истории. */
  profile: () => "/profile",
} as const;

/** Внешняя ссылка: точка в Яндекс Картах (pt = долгота,широта). Только чтобы открыть место у себя в навигаторе. */
const YANDEX_MAPS = "https://yandex.uz/maps/";
export const yandexMapsUrl = (lat: number, lon: number) =>
  `${YANDEX_MAPS}?pt=${lon.toFixed(6)},${lat.toFixed(6)}&z=17&l=map`;
