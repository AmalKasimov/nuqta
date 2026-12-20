import { PassportScreen } from "@/components/place/PassportScreen";

// S12: /passports/[id] (routes.passport)
export default async function PassportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PassportScreen id={decodeURIComponent(id)} />;
}
