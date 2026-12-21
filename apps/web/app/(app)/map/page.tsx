import { Suspense } from "react";
import { RouteSkeleton } from "@/components/shell/RouteSkeleton";
import { CityMapScreen } from "@/components/platform/CityMapScreen";

// Карта города с оценками
export default function Page() {
  return (
    <Suspense fallback={<RouteSkeleton kind="map" />}>
      <CityMapScreen />
    </Suspense>
  );
}
