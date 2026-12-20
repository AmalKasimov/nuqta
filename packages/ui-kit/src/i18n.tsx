"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { translate, type Locale, type Messages } from "./translate";

export { translate, type Locale, type Messages };

type T = (key: string, params?: Record<string, string | number>) => string;
interface I18nValue {
  locale: Locale;
  t: T;
}

const fallback: I18nValue = { locale: "ru", t: (key, params) => translate({}, key, params) };
const I18n = createContext<I18nValue>(fallback);

/** Словарь и язык приложения для всех компонентов ниже. */
export function I18nProvider({ locale, messages, children }: { locale: Locale; messages: Messages; children: ReactNode }) {
  const value = useMemo<I18nValue>(() => ({ locale, t: (key, params) => translate(messages, key, params) }), [locale, messages]);
  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}

export const useLocale = (): Locale => useContext(I18n).locale;
export const useT = (): T => useContext(I18n).t;
