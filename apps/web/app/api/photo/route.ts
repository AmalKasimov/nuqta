import { photoDeps } from "@/lib/chat/handler";
import { handlePhoto } from "@/lib/photo/analyze";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const POST = async (req: Request) => handlePhoto(req, await photoDeps());
