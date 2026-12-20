"use client";
import { useId, useLayoutEffect, useRef, type ComponentProps } from "react";
import { cx } from "./cn";
import { controlClass, describeField, FieldShell, frameClass } from "./FieldShell";

export interface TextareaProps extends Omit<ComponentProps<"textarea">, "rows"> {
  label?: string;
  hint?: string;
  error?: string;
  /** Растёт по тексту до стольких строк, дальше прокрутка внутри. */
  maxRows?: number;
}

const LINE_PX = 24;

export function Textarea({ id, label, hint, error, maxRows = 4, disabled, className, value, ...native }: TextareaProps) {
  const generated = useId();
  const areaId = id ?? generated;
  const area = useRef<HTMLTextAreaElement>(null);

  // Сбрасываем высоту и меряем заново на каждое изменение текста.
  useLayoutEffect(() => {
    const node = area.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, maxRows * LINE_PX)}px`;
  }, [value, maxRows]);

  return (
    <FieldShell fieldId={areaId} label={label} hint={hint} error={error}>
      <div className={cx(frameClass({ error: Boolean(error), disabled }), "items-start py-3", className)}>
        <textarea
          {...native}
          {...describeField(areaId, error, hint)}
          ref={area}
          id={areaId}
          rows={1}
          value={value}
          disabled={disabled}
          className={cx(controlClass, "resize-none leading-6")}
        />
      </div>
    </FieldShell>
  );
}
