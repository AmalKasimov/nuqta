import { Suspense } from "react";
import { PlaceScreen } from "@/components/platform/PlaceScreen";
import { RouteSkeleton } from "@/components/shell/RouteSkeleton";

// Страница места: /places/:id?format=…&tab=…
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={<RouteSkeleton kind="screen" />}>
      <PlaceScreen id={decodeURIComponent(id)} />
    </Suspense>
  );
}
