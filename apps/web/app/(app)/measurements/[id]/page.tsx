import { MeasurementScreen } from "@/components/measure/MeasurementScreen";

// S10 — результат замера.
export default async function MeasurementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MeasurementScreen id={decodeURIComponent(id)} />;
}
