"use client";
// Клиент API для экранов: один на приложение, с сессией и текущим языком. Экраны берут его через useApi().
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useLocale } from "@nuqta/ui-kit";
import { createApi, type NuqtaApi } from "@/lib/api";
import { getSessionId } from "./session";

const Ctx = createContext<NuqtaApi | null>(null);

export function ApiProvider({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const api = useMemo(() => createApi({ sessionId: getSessionId(), lang: locale }), []);
  useEffect(() => api.setLang(locale), [api, locale]);
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useApi(): NuqtaApi {
  const api = useContext(Ctx);
  if (!api) throw new Error("useApi outside ApiProvider");
  return api;
}
