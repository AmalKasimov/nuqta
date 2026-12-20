"use client";
// «Назад» на вложенных экранах. history.length не годится: вкладка, открытая по ссылке из мессенджера, уже имеет историю
// чужих сайтов, и router.back() уводит из приложения. Если текущий URL — тот, с которого загрузился документ
// (вход по ссылке, перезагрузка), внутренней истории нет → идём на главный чат (или fallback).
import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { routes } from "./routes";

/** true, если с момента загрузки документа была клиентская навигация (есть куда вернуться внутри приложения). */
export function hasInAppHistory(): boolean {
  if (typeof window === "undefined") return false;
  const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  if (!entry) return window.history.length > 1;
  try {
    const landed = new URL(entry.name);
    const sameDoc = landed.pathname === window.location.pathname && landed.search === window.location.search;
    return !sameDoc && window.history.length > 1;
  } catch {
    return false;
  }
}

/** Колбэк «назад»: внутри приложения — шаг истории, иначе — fallback (по умолчанию главный чат). */
export function useBack(fallback: string = routes.home()) {
  const router = useRouter();
  return useCallback(() => (hasInAppHistory() ? router.back() : router.push(fallback)), [router, fallback]);
}
