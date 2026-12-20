import { Skeleton } from "@nuqta/ui-kit";

/** Высота блока «карта» в скелетоне (как мини-карта карточки результата). */
const MAP_H = 170;

/**
 * Скелетон карточки результата. Высота задаётся той же константой, что у итоговой карточки (CLS = 0).
 * Форма как у карточки: блок карты, затем строки; строки заполняют остаток высоты (лишние обрезаются).
 */
export function SkeletonCard({ height }: { height: number }) {
  const map = Math.min(MAP_H, Math.max(40, height - 150));
  const rows = Math.max(1, Math.floor((height - map - 60) / 44));
  return (
    <div aria-busy="true" className="flex flex-col gap-5 overflow-hidden rounded-card bg-surface p-4" style={{ height }}>
      <Skeleton shape="block" height={map} />
      <div className="flex flex-col gap-6">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} shape="text" width={i % 3 === 1 ? "60%" : "100%"} />
        ))}
      </div>
    </div>
  );
}
