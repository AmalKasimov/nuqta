// Серверно-безопасная часть i18n (без "use client"): layout читает язык из cookie.
export type AppLocale = "ru" | "uz";
export const LOCALE_COOKIE = "nq_lang";
export function parseLocale(v: string | undefined | null): AppLocale {
  return v === "uz" ? "uz" : "ru";
}
