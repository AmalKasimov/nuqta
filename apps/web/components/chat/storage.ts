// Состояние главного чата в sessionStorage: слоты (сервер без состояния) и граница ленты.
// Перезагрузка вкладки восстанавливает ленту из истории; новая вкладка начинает с чистого S1.
import type { Slots } from "@nuqta/contracts";
import type { Progress } from "./types";

const KEY = "nq_chat_main";
export type MainState = { slots: Slots; progress?: Progress; since: string | null };

export function loadMain(): MainState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as MainState) : null;
  } catch {
    return null;
  }
}
export function saveMain(s: MainState) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* приватный режим: без восстановления */
  }
}
