/** Свечение снизу экрана; при фокусе поля разгорается за 200 мс (только opacity). */
export function Glow({ active = false, className = "" }: { active?: boolean; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`nq-glow pointer-events-none fixed left-[var(--nav-w)] right-0 bottom-0 z-0 h-[46dvh] ${className}`}
      style={{ opacity: active ? 1 : 0.6 }}
    />
  );
}
