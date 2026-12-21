import { Suspense } from "react";
import { RouteSkeleton } from "@/components/shell/RouteSkeleton";
import { CamerasScreen } from "@/components/cameras/CamerasScreen";

// Живое распознавание
export default function Page() {
  return (
    <Suspense fallback={<RouteSkeleton kind="screen" />}>
      <CamerasScreen />
    </Suspense>
  );
}
