import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import { cookies } from "next/headers";
import { LocaleProvider } from "@/lib/i18n";
import { LOCALE_COOKIE, parseLocale } from "@/lib/i18n-locale";
import "./globals.css";

const onest = Onest({
  subsets: ["cyrillic", "latin", "latin-ext"],
  weight: ["400", "500", "700"],
  display: "swap",
  variable: "--font-onest",
});

const DESCRIPTION = { ru: "Проверка места до аренды", uz: "Ijaradan oldin joyni tekshirish", en: "Check a location before you rent it" };
export async function generateMetadata(): Promise<Metadata> {
  return { title: "Nuqta", description: DESCRIPTION[parseLocale((await cookies()).get(LOCALE_COOKIE)?.value)] };
}
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#FBF8F5", // tokens-ok: meta theme-color не может читать CSS-переменную
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return (
    <html lang={locale} className={onest.variable}>
      <body>
        <LocaleProvider initial={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
