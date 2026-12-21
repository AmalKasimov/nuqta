import { Suspense } from "react";
import { RouteSkeleton } from "@/components/shell/RouteSkeleton";
import { FindScreen } from "@/components/platform/FindScreen";

// Подбор: форма и результаты
export default function Page() {
  return (
    <Suspense fallback={<RouteSkeleton kind="screen" />}>
      <FindScreen />
    </Suspense>
  );
}
