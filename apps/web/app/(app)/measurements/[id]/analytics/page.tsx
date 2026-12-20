import { AnalyticsScreen } from "@/components/measure/AnalyticsScreen";
import { parseTab } from "@/components/measure/tabs";

// S11 — детальная аналитика замера, таб в ?tab=.
export default async function AnalyticsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const [{ id }, { tab }] = await Promise.all([params, searchParams]);
  return <AnalyticsScreen id={decodeURIComponent(id)} initialTab={parseTab(tab)} />;
}
