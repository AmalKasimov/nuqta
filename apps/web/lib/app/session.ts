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
