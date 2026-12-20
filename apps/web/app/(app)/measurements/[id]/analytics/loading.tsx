import { RouteSkeleton } from "@/components/shell/RouteSkeleton";

// Скелетон, пока грузится экран (без пустого экрана при переходе и первой загрузке).
export default function Loading() {
  return <RouteSkeleton kind="screen" />;
}
