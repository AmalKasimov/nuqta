// История чата: in-memory (DATA_SOURCE=fixtures) или таблицы chat_messages + chat_threads (DATA_SOURCE=supabase).
// threadId нет — главный чат-интервью сессии; есть — чат места (docs/09).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Card, ChatThread, Format } from "@nuqta/contracts";
import { resolveKind } from "@/lib/data";
import { createSupabaseClient } from "@/lib/data/supabase";

export type StoredMessage = { id: string; role: "user" | "bot"; text: string; cards: Card[]; createdAt: string };
export type StoredThread = ChatThread & { sessionId: string };

export interface ChatStore {
  append(sessionId: string, msg: StoredMessage, threadId?: string): Promise<void>;
  list(sessionId: string, threadId?: string): Promise<StoredMessage[]>;
  getThread(threadId: string): Promise<StoredThread | null>;
  createThread(t: StoredThread): Promise<void>;
  listThreads(sessionId: string): Promise<ChatThread[]>;
}

const pub = ({ sessionId: _s, ...t }: StoredThread): ChatThread => t;

export function createMemoryStore(): ChatStore {
  const byKey = new Map<string, StoredMessage[]>();
  const threads = new Map<string, StoredThread>();
  const key = (sessionId: string, threadId?: string) => (threadId ? `t:${threadId}` : `s:${sessionId}`);
  return {
    async append(sessionId, msg, threadId) {
      const k = key(sessionId, threadId);
      byKey.set(k, [...(byKey.get(k) ?? []), msg]);
      const t = threadId ? threads.get(threadId) : undefined;
      if (t) t.updatedAt = msg.createdAt;
    },
    async list(sessionId, threadId) {
      return [...(byKey.get(key(sessionId, threadId)) ?? [])];
    },
    async getThread(threadId) {
      const t = threads.get(threadId);
      return t ? { ...t } : null;
    },
    async createThread(t) {
      threads.set(t.threadId, { ...t });
    },
    async listThreads(sessionId) {
      return [...threads.values()].filter((t) => t.sessionId === sessionId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(pub);
    },
  };
}

type Row = { id: string; role: "user" | "bot"; text: string; cards: Card[]; created_at: string };
type ThreadRow = { id: string; session_id: string; place_id: string; measurement_id: string | null; format: Format | null; title: string; created_at: string; updated_at: string };
const iso = (s: string) => new Date(s).toISOString();
const fromRow = (r: ThreadRow): StoredThread => ({
  threadId: r.id, sessionId: r.session_id, placeId: r.place_id, ...(r.measurement_id ? { measurementId: r.measurement_id } : {}), ...(r.format ? { format: r.format } : {}),
  title: r.title, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
});

export function createSupabaseStore(db: SupabaseClient = createSupabaseClient()): ChatStore {
  const fail = (e: { message: string } | null) => {
    if (e) throw new Error(`supabase: ${e.message}`);
  };
  return {
    async append(sessionId, msg, threadId) {
      fail((await db.from("chat_messages").insert({
        id: msg.id, session_id: sessionId, thread_id: threadId ?? null, role: msg.role, text: msg.text, cards: msg.cards, created_at: msg.createdAt,
      })).error);
      if (threadId) fail((await db.from("chat_threads").update({ updated_at: msg.createdAt }).eq("id", threadId)).error);
    },
    async list(sessionId, threadId) {
      let q = db.from("chat_messages").select("id, role, text, cards, created_at").eq("session_id", sessionId);
      q = threadId ? q.eq("thread_id", threadId) : q.is("thread_id", null);
      const { data, error } = await q.order("created_at", { ascending: true });
      fail(error);
      return (data as Row[]).map((r) => ({ id: r.id, role: r.role, text: r.text, cards: r.cards, createdAt: iso(r.created_at) }));
    },
    async getThread(threadId) {
      const { data, error } = await db.from("chat_threads").select("*").eq("id", threadId).maybeSingle();
      fail(error);
      return data ? fromRow(data as ThreadRow) : null;
    },
    async createThread(t) {
      fail((await db.from("chat_threads").insert({
        id: t.threadId, session_id: t.sessionId, place_id: t.placeId, measurement_id: t.measurementId ?? null, format: t.format ?? null, title: t.title,
        created_at: t.createdAt, updated_at: t.updatedAt,
      })).error);
    },
    async listThreads(sessionId) {
      const { data, error } = await db.from("chat_threads").select("*").eq("session_id", sessionId).order("updated_at", { ascending: false });
      fail(error);
      return (data as ThreadRow[]).map((r) => pub(fromRow(r)));
    },
  };
}

const g = globalThis as { __nuqtaChatStore?: ChatStore };
/** Один стор на процесс (в dev Next перезагружает модули). */
export function getChatStore(): ChatStore {
  return (g.__nuqtaChatStore ??= resolveKind() === "supabase" ? createSupabaseStore() : createMemoryStore());
}
