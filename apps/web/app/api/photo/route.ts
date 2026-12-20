import { createLlm, meteredLlm } from "@/lib/chat/handler";
import { handlePhoto } from "@/lib/photo/analyze";
import { sharedBudget, sharedLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST /api/photo — лимит по сессии (подписанная cookie) и IP, резерв в дневном бюджете токенов, как у чата. */
export const POST = async (req: Request) => {
  const llm = createLlm();
  const budget = sharedBudget();
  return handlePhoto(req, { llm: llm ? meteredLlm(llm, budget) : null, limiter: sharedLimiter(), budget });
};
