"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ComponentType, type SVGProps } from "react";
import { motion } from "motion/react";
import { SegmentedControl, cx, spring, useReducedMotion, useT } from "@nuqta/ui-kit";
import { BookmarkIcon, CameraIcon, HomeIcon, KeyIcon, MapIcon, PersonIcon, SearchIcon, SparkIcon } from "@/components/icons";
import { PASSPORT_KEY } from "@/lib/app/passport";
import { useProfile } from "@/lib/app/profile";
import { routes } from "@/lib/app/routes";
import { useLocaleState } from "@/lib/i18n";
import { LOCALE_ITEMS } from "@/lib/i18n-locale";
import { activeKey, type NavKey } from "./nav";

type Icon = ComponentType<SVGProps<SVGSVGElement>>;
type Item = { key: NavKey; href: string; icon: Icon };
const MAIN: Item[] = [
  { key: "home", href: routes.home(), icon: HomeIcon },
  { key: "find", href: routes.find(), icon: SearchIcon },
  { key: "map", href: routes.cityMap(), icon: MapIcon },
  { key: "cameras", href: routes.cameras(), icon: CameraIcon },
  { key: "my", href: routes.my(), icon: BookmarkIcon },
];

export const Brand = ({ className }: { className?: string }) => {
  const t = useT();
  return (
    <Link href={routes.home()} className={cx("inline-flex items-center gap-2 rounded-lg text-[22px] font-bold leading-none tracking-[-0.01em]", className)}>
      <span aria-hidden="true" className="size-4 rounded-full bg-accent" />
      {t("measure.sidebar.brand")}
    </Link>
  );
};

/** Десктоп: постоянный сайдбар слева. */
export function SideNav() {
  const t = useT();
  const active = activeKey(usePathname());
  const { locale, setLocale } = useLocaleState();
  const [profile] = useProfile();
  const [passport, setPassport] = useState<string | null>(null);
  useEffect(() => setPassport(window.localStorage.getItem(PASSPORT_KEY)), [active]);

  const row = ({ key, href, icon: I }: Item) => {
    const on = key === active;
    return (
      <li key={key}>
        <Link
          href={href}
          aria-current={on ? "page" : undefined}
          className={cx("flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] transition-colors duration-150", on ? "bg-surface font-medium text-ink shadow-[0_1px_4px_var(--color-bar)]" : "text-ink-2 hover:bg-sunken hover:text-ink")}
        >
          <I width={20} height={20} className={on ? "text-accent" : undefined} />
          {t(`platform.nav.${key}`)}
        </Link>
      </li>
    );
  };
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col overflow-y-auto border-r border-line bg-bg px-4 pb-5 pt-7 lg:flex">
      <Brand className="px-3" />
      <nav aria-label={t("platform.nav.label")} className="mt-8 flex flex-1 flex-col gap-7">
        <ul className="flex flex-col gap-1">{MAIN.map(row)}</ul>
        <div>
          <p className="px-3 pb-2 text-[13px] text-ink-2">{t("platform.nav.forLandlord")}</p>
          <ul>{row({ key: "landlord", href: passport ? routes.passport(passport) : routes.passportNew(), icon: KeyIcon })}</ul>
        </div>
      </nav>
      <Link
        href={routes.chat()}
        aria-current={active === "chat" ? "page" : undefined}
        className="mt-6 flex h-11 items-center gap-3 rounded-xl bg-accent-soft px-3 text-[15px] font-medium text-accent-ink transition-opacity duration-150 hover:opacity-85"
      >
        <SparkIcon width={18} height={18} />
        {t("platform.nav.chat")}
      </Link>
      <SegmentedControl ariaLabel={t("profile.lang")} items={LOCALE_ITEMS} value={locale} onChange={setLocale} tone="light" className="mt-4 [&_button]:h-8" />
      <Link href={routes.profile()} className="mt-3 flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] text-ink-2 transition-colors duration-150 hover:bg-sunken hover:text-ink">
        <PersonIcon width={20} height={20} />
        <span className="truncate">{profile.name?.trim() || t("profile.title")}</span>
      </Link>
    </aside>
  );
}

/** Телефон и планшет: пять вкладок внизу. */
export function TabBar() {
  const t = useT();
  const still = useReducedMotion();
  const active = activeKey(usePathname());
  return (
    <nav aria-label={t("platform.nav.label")} data-block="tabbar" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/92 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
      <ul className="mx-auto grid h-[60px] max-w-[560px] grid-cols-5">
        {MAIN.map(({ key, href, icon: I }) => {
          const on = key === active;
          return (
            <li key={key}>
              <Link href={href} aria-current={on ? "page" : undefined} className={cx("relative flex h-full flex-col items-center justify-center gap-1 text-[12px] leading-none", on ? "font-medium text-accent-ink" : "text-ink-2")}>
                {on && <motion.span layoutId="tab-mark" transition={still ? { duration: 0 } : spring.indicator} className="absolute inset-x-5 top-0 h-[3px] rounded-b-full bg-accent" />}
                <I width={23} height={23} />
                {t(`platform.tab.${key}`)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
