import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import { cookies, headers } from "next/headers";
import { LocaleProvider } from "@/lib/i18n";
import { LOCALE_COOKIE, pickLocale } from "@/lib/i18n-locale";
import { GUIDE_LOCALE_HEADER, isGuideLocale } from "@/lib/guides/slugs";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const onest = Onest({
  subsets: ["cyrillic", "latin", "latin-ext"],
  weight: ["400", "500", "700"],
  display: "swap",
  variable: "--font-onest",
});

const TITLE = { ru: "Nuqta: проверка места для бизнеса до аренды в Ташкенте", uz: "Nuqta: Toshkentda biznes uchun joyni ijaradan oldin tekshirish", en: "Nuqta: check a business location in Tashkent before you rent" };
const DESCRIPTION = {
  ru: "Подберите место для кофейни, фастфуда, аптеки или минимаркета в Ташкенте: оценка по открытым данным, аренда рядом, окупаемость и подсчёт прохожих.",
  uz: "Toshkentda qahvaxona, fastfud, dorixona yoki minimarket uchun joy tanlang: ochiq maʼlumotlar boʻyicha baho, yaqin atrofdagi ijara, xarajat qoplanishi va oʻtkinchilar hisobi.",
  en: "Find a location for a coffee shop, fast food place, pharmacy or minimarket in Tashkent: a score from open data, nearby rent, break-even and foot traffic.",
};
/** Статьи: язык из адреса (proxy.ts). Остальное: выбор в cookie, иначе язык браузера. */
async function requestLocale() {
  const h = await headers();
  const fromGuide = h.get(GUIDE_LOCALE_HEADER);
  return isGuideLocale(fromGuide) ? fromGuide : pickLocale((await cookies()).get(LOCALE_COOKIE)?.value, h.get("accept-language"));
}
export async function generateMetadata(): Promise<Metadata> {
  const l = await requestLocale();
  return { metadataBase: new URL(SITE_URL), title: TITLE[l], description: DESCRIPTION[l] };
}
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#FBF8F5", // tokens-ok: meta theme-color не может читать CSS-переменную
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await requestLocale();
  return (
    <html lang={locale} className={onest.variable}>
      <body>
        <LocaleProvider initial={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
