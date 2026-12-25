import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_COOKIE } from "@/lib/i18n-locale";
import { GUIDE_LOCALE_HEADER, isGuideLocale } from "@/lib/guides/slugs";

// Статьи: язык из адреса уходит в корневой layout (<html lang>). Кто пришёл впервые, увидит и сам сервис на языке статьи;
// выбранный раньше язык не меняем.
export function proxy(request: NextRequest) {
  const lang = request.nextUrl.pathname.split("/")[2];
  if (!isGuideLocale(lang)) return NextResponse.next();
  const headers = new Headers(request.headers);
  headers.set(GUIDE_LOCALE_HEADER, lang);
  const res = NextResponse.next({ request: { headers } });
  if (!request.cookies.has(LOCALE_COOKIE)) res.cookies.set(LOCALE_COOKIE, lang, { path: "/", maxAge: 31_536_000, sameSite: "lax" });
  return res;
}
export const config = { matcher: "/guides/:path*" };
