/** Точка-знак. pulse: кольцо расходится (transform+opacity), при reduced motion кольцо скрыто. */
export function Pulse({ size = 14, pulse = true, className = "" }: { size?: number; pulse?: boolean; className?: string }) {
  return (
    <span className={`relative inline-flex ${className}`} style={{ width: size, height: size }} aria-hidden="true">
      {pulse && <span className="nq-ring absolute inset-0 rounded-full bg-accent" />}
      <span className="relative size-full rounded-full bg-accent" />
    </span>
  );
}
