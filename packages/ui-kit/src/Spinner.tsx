import { cx } from "./cn";

/** Кольцо загрузки цвета текста. Вращение — класс nq-spin из стилей приложения. */
export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" width={size} height={size} fill="none" className={cx("nq-spin", className)}>
      <circle cx="8" cy="8" r="6" strokeWidth="2" stroke="currentColor" strokeOpacity="0.25" />
      <path d="M8 2a6 6 0 0 1 6 6" strokeWidth="2" strokeLinecap="round" stroke="currentColor" />
    </svg>
  );
}
