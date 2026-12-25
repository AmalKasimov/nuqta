// Серверно-безопасная часть i18n (без "use client"): layout читает язык из cookie.
export type AppLocale = "ru" | "uz" | "en";
export const LOCALE_COOKIE = "nq_lang";
export function parseLocale(v: string | undefined | null): AppLocale {
  return v === "uz" || v === "en" ? v : "ru";
}
/**
 * Язык страницы: выбранный человеком (cookie), иначе первый знакомый из Accept-Language.
 * Браузер просит только незнакомые языки — английский; заголовка нет — русский.
 */
export function pickLocale(cookie: string | undefined | null, accept: string | undefined | null): AppLocale {
  if (cookie === "ru" || cookie === "uz" || cookie === "en") return cookie;
  const asked = (accept ?? "")
    .split(",")
    .map((part) => {
      const [tag = "", ...params] = part.trim().toLowerCase().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      return { lang: tag.trim().split("-")[0], q: q ? Number(q.slice(2)) : 1 };
    })
    .filter((a) => a.lang && a.lang !== "*" && a.q > 0)
    .sort((a, b) => b.q - a.q);
  if (!asked.length) return "ru";
  const known = asked.find((a) => a.lang === "ru" || a.lang === "uz" || a.lang === "en");
  return known ? parseLocale(known.lang) : "en";
}
/** Переключатель языка (сайдбар, шапка телефона, профиль): коды как подписи — одинаковы в обоих языках. */
export const LOCALE_ITEMS: Array<{ value: AppLocale; label: string }> = [
  { value: "ru", label: "RU" },
  { value: "uz", label: "UZ" },
  { value: "en", label: "EN" },
];
