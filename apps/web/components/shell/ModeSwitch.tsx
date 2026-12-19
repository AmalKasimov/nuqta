"use client";
import { SegmentedControl, useT } from "@nuqta/ui-kit";

export type Mode = "pick" | "address";

/** «Подобрать место · Мой адрес». По умолчанию «Подобрать место» (решение 20.12). */
export function ModeSwitch({ value, onChange }: { value: Mode; onChange: (m: Mode) => void }) {
  const t = useT();
  return (
    <SegmentedControl<Mode>
      ariaLabel={t("shell.mode.label")}
      value={value}
      onChange={onChange}
      items={[
        { value: "pick", label: t("shell.mode.pick") },
        { value: "address", label: t("shell.mode.address") },
      ]}
    />
  );
}
