"use client";
import type { SVGProps } from "react";
import { SegmentedControl, useT } from "@nuqta/ui-kit";

export type Mode = "pick" | "address";

const icon = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
/** «Мой адрес»: булавка на точке. */
const PinIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...icon} {...p}>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
    <circle cx="12" cy="10" r="2.4" />
  </svg>
);
/** «Подобрать место»: поиск по сетке — лупа с искрой. */
const SparkIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...icon} {...p}>
    <circle cx="10.5" cy="10.5" r="6" />
    <path d="m15 15 5 5" />
    <path d="M10.5 7.8v5.4M7.8 10.5h5.4" />
  </svg>
);

/** «Мой адрес · Подобрать место» (порядок рефа). По умолчанию «Подобрать место» (решение 20.12).
 *  Иконка активного режима — акцент, неактивного — приглушённая; смена кроссфейдом (только opacity). */
export function ModeSwitch({ value, onChange }: { value: Mode; onChange: (m: Mode) => void }) {
  const t = useT();
  return (
    <SegmentedControl<Mode>
      ariaLabel={t("shell.mode.label")}
      tone="light"
      value={value}
      onChange={onChange}
      items={[
        { value: "address", label: t("shell.mode.address"), icon: <PinIcon /> },
        { value: "pick", label: t("shell.mode.pick"), icon: <SparkIcon /> },
      ]}
    />
  );
}
