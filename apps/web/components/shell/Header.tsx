"use client";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { IconButton, press, useT } from "@nuqta/ui-kit";
import { profileInitial, useProfile } from "@/lib/app/profile";
import { routes } from "@/lib/app/routes";
import { MenuIcon, PersonIcon } from "../icons";

export interface HeaderProps {
  onMenu?: () => void;
  /** По умолчанию аватар открывает профиль. */
  onAvatar?: () => void;
  /** Буква аватара; по умолчанию первая буква имени из профиля, без имени — силуэт (как «Гость» в профиле). */
  letter?: string;
}

/** Шапка: меню слева (открывает сайдбар), аватар-буква справа (профиль). Высота 56. */
export function Header({ onMenu, onAvatar, letter }: HeaderProps) {
  const t = useT();
  const router = useRouter();
  const [profile] = useProfile();
  return (
    <header data-block="header" className="flex h-14 items-center justify-between px-[var(--screen-pad)]">
      <IconButton icon={<MenuIcon />} label={t("shell.menu")} onClick={onMenu} className="-ml-2.5" />
      <motion.button
        type="button"
        data-block="avatar"
        aria-label={t("shell.avatar")}
        onClick={onAvatar ?? (() => router.push(routes.profile()))}
        {...press}
        className="flex size-10 items-center justify-center rounded-pill bg-accent-soft text-[16px] font-medium text-accent-ink"
      >
        {letter ?? profileInitial(profile) ?? <PersonIcon width={20} height={20} />}
      </motion.button>
    </header>
  );
}
