import { Suspense } from "react";
import { PlacesMapScreen } from "@/components/place/PlacesMapScreen";

// S6: /places?ids=…&focus=…&format=… (routes.map)
export default function PlacesPage() {
  return (
    <Suspense fallback={<div className="fixed inset-0 bg-sunken" />}>
      <PlacesMapScreen />
    </Suspense>
  );
}
