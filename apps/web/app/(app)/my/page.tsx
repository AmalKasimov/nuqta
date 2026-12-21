import { Suspense } from "react";
import { RouteSkeleton } from "@/components/shell/RouteSkeleton";
import { MyScreen } from "@/components/platform/MyScreen";

// Мои места и замеры
export default function Page() {
  return (
    <Suspense fallback={<RouteSkeleton kind="screen" />}>
      <MyScreen />
    </Suspense>
  );
}
