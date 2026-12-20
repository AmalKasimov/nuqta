"use client";
import { IconButton, useT } from "@nuqta/ui-kit";
import { MenuIcon } from "../icons";

export interface HeaderProps {
  onMenu?: () => void;
  onAvatar?: () => void;
  /** Буква аватара; по умолчанию из словаря. */
  letter?: string;
}

/** Шапка: меню слева (открывает сайдбар), аватар-буква справа. Высота 56. */
export function Header({ onMenu, onAvatar, letter }: HeaderProps) {
  const t = useT();
  return (
    <header data-block="header" className="flex h-14 items-center justify-between px-[var(--screen-pad)]">
      <IconButton icon={<MenuIcon />} label={t("shell.menu")} onClick={onMenu} className="-ml-2.5" />
      <button
        type="button"
        data-block="avatar"
        aria-label={t("shell.avatar")}
        onClick={onAvatar}
        className="flex size-10 items-center justify-center rounded-pill bg-accent-soft text-[16px] font-medium text-accent-ink active:scale-[0.97]"
      >
        {letter ?? t("shell.avatarLetter")}
      </button>
    </header>
  );
}
