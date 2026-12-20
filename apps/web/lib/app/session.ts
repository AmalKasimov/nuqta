import { CHECKS_KEY } from "./checks";

// Анонимная сессия без авторизации (docs/08): uuid в localStorage, уходит заголовком x-session-id и полем sessionId.
const KEY = "nq_sid";
export function getSessionId(): string {
  if (typeof window === "undefined") return "ssr";
  let id = window.localStorage.getItem(KEY);
  if (!id) {
    id = crypto.randomUUID();
    window.localStorage.setItem(KEY, id);
  }
  return id;
}

/** «Очистить историю»: новая анонимная сессия и пустые «Мои места» (старые диалоги остаются на сервере под старым id). */
export function resetSession(extraLocalKeys: string[] = []) {
  try {
    for (const k of [KEY, CHECKS_KEY, ...extraLocalKeys]) window.localStorage.removeItem(k);
    window.sessionStorage.clear();
  } catch {
    /* приватный режим */
  }
}
