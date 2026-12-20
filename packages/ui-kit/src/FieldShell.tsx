import type { ReactNode } from "react";
import { cx } from "./cn";

/** id подсказки или ошибки под полем — для aria-describedby. */
export const messageId = (fieldId: string) => `${fieldId}-msg`;

/** Атрибуты доступности для input/textarea с подписью снизу. */
export function describeField(fieldId: string, error?: string, hint?: string) {
  return {
    "aria-invalid": error ? (true as const) : undefined,
    "aria-describedby": error || hint ? messageId(fieldId) : undefined,
  };
}

/** Подпись сверху, поле, подсказка или ошибка снизу. */
export function FieldShell({ fieldId, label, hint, error, children }: { fieldId: string; label?: string; hint?: string; error?: string; children: ReactNode }) {
  const note = error ?? hint;
  return (
    <div className="flex flex-col gap-1.5">
      {label ? (
        <label className="text-[14px] text-ink-2" htmlFor={fieldId}>
          {label}
        </label>
      ) : null}
      {children}
      {note ? (
        <p id={messageId(fieldId)} className={cx("text-[13px]", error ? "text-danger" : "text-ink-3")}>
          {note}
        </p>
      ) : null}
    </div>
  );
}

const RING = {
  idle: "bg-surface shadow-[inset_0_0_0_1px_var(--color-line)] focus-within:shadow-[inset_0_0_0_1.5px_var(--color-accent)]",
  error: "bg-surface shadow-[inset_0_0_0_1px_var(--color-danger)] focus-within:shadow-[inset_0_0_0_1.5px_var(--color-danger)]",
  disabled: "bg-sunken text-ink-3 cursor-not-allowed",
} as const;

/** Классы рамки поля по состоянию. */
export function frameClass(state: { error?: boolean; disabled?: boolean }): string {
  const key = state.disabled ? "disabled" : state.error ? "error" : "idle";
  return cx("flex items-center gap-2 rounded-row px-4 text-[16px] text-ink transition-shadow duration-150", RING[key]);
}

/** Классы самого input/textarea внутри рамки. */
export const controlClass = "min-w-0 flex-1 bg-transparent outline-none placeholder:text-ink-3 caret-accent disabled:cursor-not-allowed";
