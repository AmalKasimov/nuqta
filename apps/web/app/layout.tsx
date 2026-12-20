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

export const metadata: Metadata = { title: "Nuqta", description: "Проверка места до аренды" };
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#F5F6F8", // tokens-ok: meta theme-color не может читать CSS-переменную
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
