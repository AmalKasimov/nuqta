"use client";
import { useId, type ComponentProps, type ReactNode } from "react";
import { cx } from "./cn";
import { controlClass, describeField, FieldShell, frameClass } from "./FieldShell";

export interface InputProps extends Omit<ComponentProps<"input">, "size" | "prefix"> {
  label?: string;
  hint?: string;
  error?: string;
  prefix?: ReactNode;
  suffix?: ReactNode;
}

const Adornment = ({ children }: { children: ReactNode }) => <span className="flex shrink-0 items-center text-ink-3">{children}</span>;

/** Однострочное поле высотой 48 px с подписью, подсказкой и иконками по краям. */
export function Input({ id, label, hint, error, prefix, suffix, disabled, className, ...native }: InputProps) {
  const generated = useId();
  const inputId = id ?? generated;
  return (
    <FieldShell fieldId={inputId} label={label} hint={hint} error={error}>
      <div className={cx(frameClass({ error: Boolean(error), disabled }), "h-12", className)}>
        {prefix ? <Adornment>{prefix}</Adornment> : null}
        <input {...native} {...describeField(inputId, error, hint)} id={inputId} disabled={disabled} className={controlClass} />
        {suffix ? <Adornment>{suffix}</Adornment> : null}
      </div>
    </FieldShell>
  );
}
