import { handleChat } from "@/lib/chat/handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = (req: Request) => handleChat(req);
