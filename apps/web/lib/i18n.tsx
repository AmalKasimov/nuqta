"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { I18nProvider, type Locale, type Messages } from "@nuqta/ui-kit";
import ru from "../messages/ru.json";
import uz from "../messages/uz.json";
import en from "../messages/en.json";
// Тексты экранов по зонам агентов (docs/04): chat — fe-a, place — fe-b, measure — fe-c.
import ruChat from "../messages/ru/chat.json";
import ruPlace from "../messages/ru/place.json";
import ruMeasure from "../messages/ru/measure.json";
import ruPlatform from "../messages/ru/platform.json";
import uzChat from "../messages/uz/chat.json";
import uzPlace from "../messages/uz/place.json";
import uzMeasure from "../messages/uz/measure.json";
import uzPlatform from "../messages/uz/platform.json";
import enChat from "../messages/en/chat.json";
import enPlace from "../messages/en/place.json";
import enMeasure from "../messages/en/measure.json";
import enPlatform from "../messages/en/platform.json";

import { LOCALE_COOKIE } from "./i18n-locale";
export { LOCALE_COOKIE, parseLocale } from "./i18n-locale";
export const dictionaries: Record<Locale, Messages> = {
  ru: { ...ru, ...ruChat, ...ruPlace, ...ruMeasure, ...ruPlatform },
  uz: { ...uz, ...uzChat, ...uzPlace, ...uzMeasure, ...uzPlatform },
  en: { ...en, ...enChat, ...enPlace, ...enMeasure, ...enPlatform },
};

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
