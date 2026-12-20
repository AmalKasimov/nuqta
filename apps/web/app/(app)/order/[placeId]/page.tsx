import { OrderScreen } from "@/components/place/OrderScreen";

// S9: /order/[placeId] (routes.order)
export default async function OrderPage({ params }: { params: Promise<{ placeId: string }> }) {
  const { placeId } = await params;
  return <OrderScreen placeId={decodeURIComponent(placeId)} />;
}
