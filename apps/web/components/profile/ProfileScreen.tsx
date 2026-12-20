"use client";
// Профиль: кто вы и какой бизнес хотите открыть (засевает интервью), язык, очистка истории. Всё в localStorage, сохраняется по ходу ввода.
import { useEffect, useId, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Chip, Input, SegmentedControl, cx, dur, ease, press, useReducedMotion, useT } from "@nuqta/ui-kit";
import { CardEnter } from "@/components/motion";
import { ScreenHeader } from "@/components/place/ScreenHeader";
import { PASSPORT_KEY } from "@/components/sidebar/Sidebar";
import { DISTRICTS, PROFILE_FORMATS, profileInitial, useProfile, type Profile } from "@/lib/app/profile";
import { routes } from "@/lib/app/routes";
import { resetSession } from "@/lib/app/session";
import { useLocaleState } from "@/lib/i18n";
import { LOCALE_ITEMS } from "@/lib/i18n-locale";

/** Второе нажатие «Очистить» должно прийти за это время, иначе кнопка возвращается в покой. */
const CONFIRM_MS = 3500;


export function ProfileScreen() {
  const t = useT();
  const reduced = useReducedMotion();
  const { locale, setLocale } = useLocaleState();
  const [profile, update] = useProfile();
  const [confirming, setConfirming] = useState(false);
  const districtId = useId();
  const initial = profileInitial(profile);

  useEffect(() => {
    if (!confirming) return;
    const id = setTimeout(() => setConfirming(false), CONFIRM_MS);
    return () => clearTimeout(id);
  }, [confirming]);

  const clear = () => {
    if (!confirming) return setConfirming(true);
    resetSession([PASSPORT_KEY]);
    // полная перезагрузка: клиент API берёт новый id сессии при старте
    window.location.assign(routes.home());
  };

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-[560px] flex-col">
      <div className="sticky top-0 z-10 bg-bg/85 pb-1 backdrop-blur-md">
        <ScreenHeader title={t("profile.title")} />
      </div>

      <main className="flex flex-1 flex-col gap-8 px-[var(--screen-pad)] pb-12 pt-4">
        <CardEnter className="flex items-center gap-4">
          <span
            data-block="profile-avatar"
            aria-hidden="true"
            className="flex size-[72px] shrink-0 items-center justify-center rounded-pill bg-accent-soft text-[30px] font-bold text-accent-ink"
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={initial ?? "-"}
                initial={{ opacity: 0, y: reduced ? 0 : 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: reduced ? 0 : -6 }}
                transition={{ duration: reduced ? 0 : dur.morph, ease: ease.out }}
              >
                {initial ?? <PersonIcon />}
              </motion.span>
            </AnimatePresence>
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <p className="truncate text-[24px] font-bold leading-tight">{profile.name?.trim() || t("profile.guest")}</p>
            <p className="truncate text-[15px] leading-snug text-ink-2">
              {[profile.occupation?.trim(), profile.format ? t(`chat.format.${profile.format}`) : null].filter(Boolean).join(" · ") || t("profile.local")}
            </p>
          </div>
        </CardEnter>

        <Section index={1} title={t("profile.about")}>
          <div className="flex flex-col gap-4">
            <Input
              label={t("profile.name")}
              placeholder={t("profile.namePh")}
              autoComplete="given-name"
              maxLength={60}
              value={profile.name ?? ""}
              onChange={(e) => update({ name: e.target.value })}
            />
            <Input
              label={t("profile.occupation")}
              placeholder={t("profile.occupationPh")}
              autoComplete="organization-title"
              maxLength={80}
              value={profile.occupation ?? ""}
              onChange={(e) => update({ occupation: e.target.value })}
            />
          </div>
        </Section>

        <Section index={2} title={t("profile.business")} hint={t("profile.businessHint")}>
          <div role="group" aria-label={t("profile.business")} data-block="profile-format" className="flex flex-wrap gap-2">
            {PROFILE_FORMATS.map((f) => (
              <Chip
                key={f}
                label={t(`chat.format.${f}`)}
                selected={profile.format === f}
                onClick={() => update({ format: profile.format === f ? undefined : f })}
                className={profile.format === f ? undefined : "bg-surface shadow-[inset_0_0_0_1px_var(--color-line)] hover:bg-sunken"}
              />
            ))}
          </div>
          <div className="mt-5 flex flex-col gap-1.5">
            <label htmlFor={districtId} className="flex items-baseline justify-between text-[14px] text-ink-2">
              {t("profile.district")}
              <span className="text-[13px] text-ink-3">{t("profile.districtHint")}</span>
            </label>
            <div className="flex h-12 items-center gap-2 rounded-row bg-surface pl-4 pr-3 text-[16px] text-ink shadow-[inset_0_0_0_1px_var(--color-line)] transition-shadow duration-150 focus-within:shadow-[inset_0_0_0_1.5px_var(--color-accent)]">
              <select
                id={districtId}
                value={profile.district ?? ""}
                onChange={(e) => update({ district: (e.target.value || undefined) as Profile["district"] })}
                className={cx("h-full min-w-0 flex-1 appearance-none bg-transparent outline-none", !profile.district && "text-ink-3")}
              >
                <option value="">{t("profile.districtAny")}</option>
                {DISTRICTS.map((d) => (
                  <option key={d} value={d}>
                    {t(`chat.district.${d}`)}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </div>
          </div>
        </Section>

        <Section index={3} title={t("profile.settings")}>
          <div className="overflow-hidden rounded-card bg-surface shadow-[inset_0_0_0_1px_var(--color-line)]">
            <div data-block="profile-lang" className="flex min-h-16 items-center justify-between gap-3 px-4">
              <span className="text-[16px] font-medium">{t("profile.lang")}</span>
              <SegmentedControl ariaLabel={t("profile.lang")} fullWidth={false} items={LOCALE_ITEMS} value={locale} onChange={setLocale} className="w-[128px]" />
            </div>
            <div className="mx-4 h-px bg-line" />
            <motion.button
              type="button"
              data-block="profile-clear"
              onClick={clear}
              {...press}
              className="flex w-full items-start gap-3 px-4 py-4 text-left"
            >
              <span className={cx("mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-pill transition-colors duration-150", confirming ? "bg-danger text-on-accent" : "bg-danger-soft text-danger")}>
                <TrashIcon />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-[16px] font-medium text-danger" aria-live="polite">
                  {confirming ? t("profile.clearConfirm") : t("profile.clear")}
                </span>
                <span className="text-[14px] leading-snug text-ink-2">{t("profile.clearHint")}</span>
              </span>
            </motion.button>
          </div>
        </Section>
      </main>
    </div>
  );
}

function Section({ index, title, hint, children }: { index: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <CardEnter index={index}>
      <section className="flex flex-col">
        <h2 className="text-[18px] font-bold leading-tight">{title}</h2>
        {hint && <p className="mt-1 text-[14px] leading-snug text-ink-2">{hint}</p>}
        <div className="mt-3.5">{children}</div>
      </section>
    </CardEnter>
  );
}

const icon = { fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
const PersonIcon = () => (
  <svg width="30" height="30" viewBox="0 0 24 24" strokeWidth={1.8} {...icon}>
    <circle cx="12" cy="8.5" r="3.5" />
    <path d="M5 19.5c1.2-3.2 3.8-4.8 7-4.8s5.8 1.6 7 4.8" />
  </svg>
);
const TrashIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" strokeWidth={1.9} {...icon}>
    <path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" />
  </svg>
);
const ChevronDown = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" strokeWidth={2} className="pointer-events-none shrink-0 text-ink-3" {...icon}>
    <path d="m6 9 6 6 6-6" />
  </svg>
);
