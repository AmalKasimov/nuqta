"use client";
import { useState } from "react";
import { useT } from "@nuqta/ui-kit";
import { Composer, Glow, Header, ModeSwitch, type Mode } from "@/components/shell";
import { useShell } from "./AppShell";
import { Pulse } from "@/components/motion";
import { useLocaleState } from "@/lib/i18n";

// Временная оболочка. Экраны S1–S12 верстают fe-a/b/c; здесь только Header + ModeSwitch + Composer + Glow, без вызовов API.
export default function Page() {
  return <Shell />;
}

function Shell() {
  const t = useT();
  const { locale, setLocale } = useLocaleState();
  const [mode, setMode] = useState<Mode>("pick");
  const [focused, setFocused] = useState(false);
  const { openMenu } = useShell();
  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-[560px] flex-col">
      <Glow active={focused} />
      <div className="relative z-10 flex flex-1 flex-col">
        <Header onMenu={openMenu} onAvatar={() => setLocale(locale === "ru" ? "uz" : "ru")} />
        <div className="px-[var(--screen-pad)]">
          <ModeSwitch value={mode} onChange={setMode} />
        </div>
        <main className="flex flex-1 flex-col items-center justify-center gap-5 px-[var(--screen-pad)] pb-32 text-center">
          <Pulse size={16} />
          <h1 className="text-[32px] font-bold">{t("shell.title")}</h1>
        </main>
      </div>
      <Composer
        placeholder={mode === "pick" ? t("shell.composer.placeholderPick") : t("shell.composer.placeholderAddress")}
        onFocusChange={setFocused}
      />
    </div>
  );
}
