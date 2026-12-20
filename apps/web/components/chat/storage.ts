// Состояние главного чата в sessionStorage: слоты (сервер без состояния), граница ленты и сама лента.
// Перезагрузка вкладки восстанавливает ленту (с ответами пользователя); новая вкладка начинает с чистого S1.
// У каждого режима («Мой адрес» / «Подобрать место») свой диалог: смена режима прячет текущий и возвращает тот.
import type { Slots } from "@nuqta/contracts";
import type { ChatMsg, Progress } from "./types";

const KEY = "nq_chat_main";
const FEED = "nq_chat_feed";
const STASH = "nq_chat_stash_";
export type MainState = { slots: Slots; progress?: Progress; since: string | null };
export type ModeKey = "address" | "pick";
export type Stash = { state: MainState; messages: ChatMsg[] };

function read<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, v: unknown) {
  try {
    if (v == null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* приватный режим или переполнение: без восстановления */
  }
}

export const loadMain = () => read<MainState>(KEY);
export const saveMain = (s: MainState) => write(KEY, s);

/** Лента для перезагрузки: без фото (object URL живёт только во вкладке) и без флагов анимации. */
export function cleanFeed(ms: ChatMsg[]): ChatMsg[] {
  return ms.map(({ image: _i, live: _l, ...m }) => m);
}
export const loadFeed = () => read<ChatMsg[]>(FEED);
export const saveFeed = (ms: ChatMsg[]) => write(FEED, ms.length ? cleanFeed(ms) : null);

export const loadStash = (m: ModeKey) => read<Stash>(STASH + m);
export const saveStash = (m: ModeKey, s: Stash | null) => write(STASH + m, s && { state: s.state, messages: cleanFeed(s.messages) });

/** Новая проверка (сайдбар): чистая лента с этого момента; slots — стартовые (например, mode: landlord). */
export function resetMain(slots: Slots = { mode: "pick" }) {
  saveMain({ slots, since: new Date().toISOString() });
  write(FEED, null);
  write(STASH + "address", null);
  write(STASH + "pick", null);
}
