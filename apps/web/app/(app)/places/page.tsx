import { Suspense } from "react";
import { PlacesMapScreen } from "@/components/place/PlacesMapScreen";
import { RouteSkeleton } from "@/components/shell/RouteSkeleton";

// S6: /places?ids=…&focus=…&format=… (routes.map)
export default function PlacesPage() {
  return (
    <Suspense fallback={<RouteSkeleton kind="map" />}>
      <PlacesMapScreen />
    </Suspense>
  );
}
