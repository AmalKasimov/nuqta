import { notFound } from "next/navigation";
import { LiveScreen } from "@/components/live/LiveScreen";
import { salesBotOn } from "@/lib/flags";

// «Камера сейчас» (docs/13): /places/:id/live?m=<measurementId>. Только за флагом SALES_BOT, иначе 404.
export default async function LivePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string | string[] }> }) {
  if (!salesBotOn()) notFound();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const m = typeof sp.m === "string" && sp.m ? sp.m : undefined;
  return <LiveScreen placeId={decodeURIComponent(id)} measurementId={m} />;
}
