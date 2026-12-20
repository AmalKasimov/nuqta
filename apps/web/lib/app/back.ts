"use client";
// «Назад» на вложенных экранах. history.length не годится: вкладка, открытая по ссылке из мессенджера, уже имеет историю
// чужих сайтов, и router.back() уводит из приложения. Поэтому считаем глубину внутренней истории сами: каждая запись,
// добавленная приложением (pushState), получает в history.state номер nqDepth = предыдущий + 1; replaceState номер
// сохраняет; popstate и перезагрузка читают его из state записи. Глубина 0 — назад внутри приложения некуда.
//
// Правило «назад» (QA 20.12, петли /t → /places → /t и аналитика ↔ замер):
//   есть внутренняя история → history.back();
//   нет → router.replace(родитель). Именно replace, не push: push добавил бы запись, и следующий «назад» вернул бы
//   на экран, с которого ушли, — получалась петля.
import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { routes } from "./routes";

const KEY = "nqDepth";

/** Глубина из state записи истории (нет или мусор → 0). */
export function depthOf(state: unknown): number {
  const d = (state as Record<string, unknown> | null | undefined)?.[KEY];
  return typeof d === "number" && Number.isInteger(d) && d > 0 ? d : 0;
}

/** state с проставленной глубиной (state Next.js с __NA сохраняется целиком). */
export function withDepth(state: unknown, depth: number): Record<string, unknown> {
  return state && typeof state === "object" ? { ...(state as Record<string, unknown>), [KEY]: depth } : { [KEY]: depth };
}

// Читаем при загрузке модуля — до того, как роутер Next перезапишет state первой записи.
let depth = typeof window === "undefined" ? 0 : depthOf(window.history.state);
let installed = false;

/** Один раз на вкладку: оборачивает pushState/replaceState и слушает popstate. Вызывать в оболочке приложения. */
export function installHistoryDepth(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const h = window.history;
  const push = h.pushState;
  const replace = h.replaceState;
  h.pushState = function (data, unused, url) {
    depth += 1;
    return push.call(h, withDepth(data, depth), unused, url);
  };
  h.replaceState = function (data, unused, url) {
    return replace.call(h, withDepth(data, depth), unused, url);
  };
  window.addEventListener("popstate", (e) => {
    depth = depthOf(e.state);
  });
}

/** true, если позади текущей записи есть записи этого приложения (history.back() останется внутри). */
export function hasInAppHistory(): boolean {
  return depth > 0;
}

/** Колбэк «назад»: внутри приложения — шаг истории, иначе — замена на родительский экран (по умолчанию главный чат). */
export function useBack(parent: string = routes.home()) {
  const router = useRouter();
  return useCallback(() => (hasInAppHistory() ? router.back() : router.replace(parent)), [router, parent]);
}
