// Слоты чата места на клиенте: сервер без состояния, поэтому тред сам возвращает слоты (профиль бизнеса, формат)
// с каждым сообщением, иначе интервью-профиль спрашивает первый вопрос по кругу (аудит #4). Хранятся per-thread
// в sessionStorage — переживают перезагрузку вкладки. Чистые функции, без React и Node.
import { Slots, type Format } from "@nuqta/contracts";

type KV = Pick<Storage, "getItem" | "setItem">;
const key = (threadId: string) => `nuqta.thread.slots.${threadId.toLowerCase()}`;

/** Начальные слоты треда: сохранённые, а формат треда (под который смотрели место) главнее пустого. */
export function initialThreadSlots(threadId: string, format: Format | undefined, store?: KV | null): Slots {
  let saved: Slots = {};
  try {
    const raw = store?.getItem(key(threadId));
    const parsed = raw ? Slots.safeParse(JSON.parse(raw)) : null;
    if (parsed?.success) saved = parsed.data;
  } catch {
    saved = {};
  }
  return format && !saved.format ? { ...saved, format } : saved;
}

/** Событие slots с сервера — новое состояние треда; пишем в хранилище (ошибки хранилища не ломают чат). */
export function saveThreadSlots(threadId: string, slots: Slots, store?: KV | null): void {
  try {
    store?.setItem(key(threadId), JSON.stringify(slots));
  } catch {
    /* приватный режим / квота — живём без сохранения */
  }
}
