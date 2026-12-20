"use client";
// Клиент API для экранов: один на приложение, с сессией и текущим языком. Экраны берут его через useApi().
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useLocale } from "@nuqta/ui-kit";
import { createApi, type NuqtaApi } from "@/lib/api";
import { getSessionId } from "./session";

const Ctx = createContext<NuqtaApi | null>(null);

export function ApiProvider({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const api = useMemo(() => createApi({ sessionId: getSessionId(), lang: locale }), []);
  // Язык ставим при рендере, а не в эффекте: эффекты детей (сайдбар перезагружает места при смене языка) идут раньше
  // эффекта провайдера и уходили со старым lang — в uz сайдбаре оставались русские заголовки (QA 20.12).
  api.setLang(locale);
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useApi(): NuqtaApi {
  const api = useContext(Ctx);
  if (!api) throw new Error("useApi outside ApiProvider");
  return api;
}
