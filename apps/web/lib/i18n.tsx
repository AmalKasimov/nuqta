"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { I18nProvider, type Locale, type Messages } from "@nuqta/ui-kit";
import ru from "../messages/ru.json";
import uz from "../messages/uz.json";

export const LOCALE_COOKIE = "nq_lang";
export const dictionaries: Record<Locale, Messages> = { ru, uz };

export function parseLocale(v: string | undefined | null): Locale {
  return v === "uz" ? "uz" : "ru";
}

interface LocaleCtx {
  locale: Locale;
  setLocale: (l: Locale) => void;
}
const Ctx = createContext<LocaleCtx>({ locale: "ru", setLocale: () => {} });
export const useLocaleState = () => useContext(Ctx);

/** Язык хранится в cookie nq_lang (сервер читает его в layout, без мигания). */
export function LocaleProvider({ initial, children }: { initial: Locale; children: ReactNode }) {
  const [locale, set] = useState<Locale>(initial);
  const setLocale = useCallback((l: Locale) => {
    document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
    set(l);
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const value = useMemo(() => ({ locale, setLocale }), [locale, setLocale]);
  return (
    <Ctx.Provider value={value}>
      <I18nProvider locale={locale} messages={dictionaries[locale]}>
        {children}
      </I18nProvider>
    </Ctx.Provider>
  );
}

export { useT, useLocale, I18nProvider } from "@nuqta/ui-kit";
