"use client";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { IconButton, press, useT } from "@nuqta/ui-kit";
import { profileInitial, useProfile } from "@/lib/app/profile";
import { routes } from "@/lib/app/routes";
import { BackIcon, PersonIcon } from "../icons";

export interface HeaderProps {
  /** На десктопе «назад» не нужен: сайдбар всегда рядом. */
  onBack?: () => void;
  /** По умолчанию аватар открывает профиль. */
  onAvatar?: () => void;
  /** Буква аватара; по умолчанию первая буква имени из профиля, без имени — силуэт (как «Гость» в профиле). */
  letter?: string;
}

/** Шапка: «назад» слева, аватар-буква справа (профиль). Высота 56. */
export function Header({ onBack, onAvatar, letter }: HeaderProps) {
  const t = useT();
  const router = useRouter();
  const [profile] = useProfile();
  return (
    <header data-block="header" className="flex h-14 items-center justify-between px-[var(--screen-pad)]">
      <IconButton icon={<BackIcon />} label={t("place.back")} onClick={onBack} className="-ml-2.5 lg:invisible" />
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
