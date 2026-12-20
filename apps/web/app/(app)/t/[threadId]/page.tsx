import { Format } from "@nuqta/contracts";
import { ThreadChat } from "@/components/chat/ThreadChat";

// S8: чат места (fe-a). Контекст первого сообщения — из query (routes.thread).
export default async function ThreadPage({ params, searchParams }: { params: Promise<{ threadId: string }>; searchParams: Promise<{ placeId?: string; measurementId?: string; format?: string }> }) {
  const { threadId } = await params;
  const q = await searchParams;
  const one = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  return <ThreadChat key={threadId} threadId={decodeURIComponent(threadId)} placeId={one(q.placeId)} measurementId={one(q.measurementId)} format={Format.safeParse(q.format).data} />;
}
