import { Skeleton } from "@nuqta/ui-kit";

/** Скелетон карточки результата. Высота задаётся той же константой, что у итоговой карточки (CLS = 0). */
export function SkeletonCard({ height }: { height: number }) {
  return (
    <div aria-busy="true" className="flex flex-col gap-4 rounded-card bg-surface p-5" style={{ height }}>
      <Skeleton width="70%" height={20} />
      <Skeleton shape="block" height={Math.max(40, height - 150)} />
      <div className="flex gap-3">
        <Skeleton shape="text" width="30%" />
        <Skeleton shape="text" width="30%" />
        <Skeleton shape="text" width="20%" />
      </div>
    </div>
  );
}
