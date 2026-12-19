import { handleHistory } from "@/lib/chat/handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = (req: Request) => handleHistory(req);
