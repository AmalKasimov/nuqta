import type { AppLocale } from "../i18n-locale";

/** Язык статьи задаёт адрес, а не cookie: так каждую версию видят поисковики. Заголовок ставит proxy.ts. */
export const GUIDE_LOCALE_HEADER = "x-nq-guide-lang";
export const GUIDE_LOCALES: readonly AppLocale[] = ["ru", "uz", "en"];
export const isGuideLocale = (v: string | null | undefined): v is AppLocale => GUIDE_LOCALES.includes(v as AppLocale);

export const GUIDE_SLUGS = [
  "open-business-uzbekistan",
  "check-premises-before-rent",
  "choose-location-tashkent",
  "commercial-rent-tashkent",
  "count-foot-traffic",
  "rent-break-even",
] as const;
export type GuideSlug = (typeof GUIDE_SLUGS)[number];
export const isGuideSlug = (v: string): v is GuideSlug => (GUIDE_SLUGS as readonly string[]).includes(v);

/** Дата последней правки текстов: стоит в статье, разметке и карте сайта. Меняем вместе с текстом. */
export const GUIDES_UPDATED = "2026-12-25";

/** hreflang: одна статья на трёх языках, по умолчанию русский. */
export const guideLanguages = (href: (l: AppLocale) => string): Record<string, string> => ({
  ...Object.fromEntries(GUIDE_LOCALES.map((l) => [l, href(l)])),
  "x-default": href("ru"),
});
