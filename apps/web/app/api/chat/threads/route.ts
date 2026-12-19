import { handleThreads } from "@/lib/chat/handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = (req: Request) => handleThreads(req);
