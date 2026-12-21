// Серверно-безопасная часть i18n (без "use client"): layout читает язык из cookie.
export type AppLocale = "ru" | "uz" | "en";
export const LOCALE_COOKIE = "nq_lang";
export function parseLocale(v: string | undefined | null): AppLocale {
  return v === "uz" || v === "en" ? v : "ru";
}
/** Переключатель языка (сайдбар, профиль): коды как подписи — одинаковы в обоих языках. */
export const LOCALE_ITEMS: Array<{ value: AppLocale; label: string }> = [
  { value: "ru", label: "RU" },
  { value: "uz", label: "UZ" },
  { value: "en", label: "EN" },
];
