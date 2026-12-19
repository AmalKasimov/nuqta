// История чата: in-memory (DATA_SOURCE=fixtures) или таблица chat_messages (DATA_SOURCE=supabase).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Card } from "@nuqta/contracts";
import { resolveKind } from "@/lib/data";
import { createSupabaseClient } from "@/lib/data/supabase";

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

type Row = { id: string; role: "user" | "bot"; text: string; cards: Card[]; created_at: string };

export function createSupabaseStore(db: SupabaseClient = createSupabaseClient()): ChatStore {
  return {
    async append(sessionId, msg) {
      const { error } = await db.from("chat_messages").insert({ id: msg.id, session_id: sessionId, role: msg.role, text: msg.text, cards: msg.cards, created_at: msg.createdAt });
      if (error) throw new Error(`supabase: ${error.message}`);
    },
    async list(sessionId) {
      const { data, error } = await db.from("chat_messages").select("id, role, text, cards, created_at").eq("session_id", sessionId).order("created_at", { ascending: true });
      if (error) throw new Error(`supabase: ${error.message}`);
      return (data as Row[]).map((r) => ({ id: r.id, role: r.role, text: r.text, cards: r.cards, createdAt: new Date(r.created_at).toISOString() }));
    },
  };
}

const g = globalThis as { __nuqtaChatStore?: ChatStore };
/** Один стор на процесс (в dev Next перезагружает модули). */
export function getChatStore(): ChatStore {
  return (g.__nuqtaChatStore ??= resolveKind() === "supabase" ? createSupabaseStore() : createMemoryStore());
}
