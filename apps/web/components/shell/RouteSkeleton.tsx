import { Skeleton } from "@nuqta/ui-kit";

/**
 * Скелетон маршрута (app/**\/loading.tsx): сервер отдаёт его сразу, пока грузится код экрана и его данные —
 * ни один переход не показывает пустой экран (QA 20.12: сайдбар → тред ~4 с белого, главная 3,5 с).
 * Формы повторяют экраны: шапка 56–64, поле ввода внизу, карта на весь фон, шторка.
 */
export function RouteSkeleton({ kind }: { kind: "chat" | "thread" | "map" | "screen" }) {
  if (kind === "map") {
    return (
      <div aria-busy="true" className="fixed inset-y-0 left-[var(--nav-w)] right-0 bg-sunken">
        <div className="nq-skeleton absolute inset-0 bg-sunken" />
        <div className="absolute inset-x-0 bottom-0 mx-auto flex h-[50dvh] max-w-[560px] flex-col gap-4 rounded-t-card bg-surface px-[var(--screen-pad)] pt-6">
          <Skeleton width="35%" height={24} />
          <Skeleton width="80%" height={22} />
          <Skeleton width="55%" />
          <Skeleton shape="block" height={96} />
        </div>
      </div>
    );
  }
  const header =
    kind === "thread" ? (
      <div className="flex min-h-16 flex-col items-center justify-center gap-1.5 px-14">
        <Skeleton width="60%" height={16} />
        <Skeleton width="45%" />
      </div>
    ) : (
      <div className="flex h-14 items-center justify-between">
        <Skeleton shape="circle" className="size-10" />
        <Skeleton shape="circle" className="size-10" />
      </div>
    );
  return (
    <div aria-busy="true" className="relative mx-auto flex min-h-dvh w-full max-w-[560px] flex-col px-[var(--screen-pad)]">
      {header}
      <div className="flex flex-col gap-4 pt-3">
        {kind === "chat" ? null : kind === "thread" ? (
          <>
            <Skeleton shape="block" height={56} />
            <Skeleton shape="block" height={200} />
          </>
        ) : (
          <>
            <Skeleton width="70%" height={28} />
            <Skeleton width="50%" />
            <Skeleton shape="block" height={260} className="mt-2 rounded-card" />
            <Skeleton shape="block" height={180} className="rounded-card" />
          </>
        )}
      </div>
      {(kind === "chat" || kind === "thread") && (
        <div className="fixed left-[var(--nav-w)] right-0 bottom-0 mx-auto w-full max-w-[560px] px-[var(--screen-pad)] pb-[max(16px,env(safe-area-inset-bottom))]">
          <Skeleton shape="block" height={60} className="rounded-card" />
        </div>
      )}
    </div>
  );
}
