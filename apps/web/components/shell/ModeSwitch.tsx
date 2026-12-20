"use client";
import { SegmentedControl, useT } from "@nuqta/ui-kit";

export type Mode = "pick" | "address";

/** «Мой адрес · Подобрать место» (порядок рефа). По умолчанию «Подобрать место» (решение 20.12). */
export function ModeSwitch({ value, onChange }: { value: Mode; onChange: (m: Mode) => void }) {
  const t = useT();
  return (
    <SegmentedControl<Mode>
      ariaLabel={t("shell.mode.label")}
      tone="light"
      value={value}
      onChange={onChange}
      items={[
        { value: "address", label: t("shell.mode.address") },
        { value: "pick", label: t("shell.mode.pick") },
      ]}
    />
  );
}
