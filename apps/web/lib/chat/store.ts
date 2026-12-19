// История чата. Интерфейс + in-memory реализация; be-db добавит chat_messages (session_id, role, text, cards jsonb).
import type { Card } from "@nuqta/contracts";

export type StoredMessage = { id: string; role: "user" | "bot"; text: string; cards: Card[]; createdAt: string };

export interface ChatStore {
  append(sessionId: string, msg: StoredMessage): Promise<void>;
  list(sessionId: string): Promise<StoredMessage[]>;
}

export function createMemoryStore(): ChatStore {
  const bySession = new Map<string, StoredMessage[]>();
  return {
    async append(sessionId, msg) {
      const list = bySession.get(sessionId) ?? [];
      list.push(msg);
      bySession.set(sessionId, list);
    },
    async list(sessionId) {
      return [...(bySession.get(sessionId) ?? [])];
    },
  };
}

const g = globalThis as { __nuqtaChatStore?: ChatStore };
/** Один стор на процесс (в dev Next перезагружает модули). */
export function getChatStore(): ChatStore {
  return (g.__nuqtaChatStore ??= createMemoryStore());
}
