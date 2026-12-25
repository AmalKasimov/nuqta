import type { ReactNode } from "react";
import { cx } from "@nuqta/ui-kit";
import { routes } from "@/lib/app/routes";
import { guideUi } from "@/lib/guides";
import type { GuideSlug } from "@/lib/guides/slugs";
import { LOCALE_ITEMS, type AppLocale } from "@/lib/i18n-locale";

/** Страница статей. Ссылки обычные (<a>), а не Link: язык всего документа задаёт адрес, поэтому нужна полная загрузка. */
export function GuideShell({ lang, slug, children }: { lang: AppLocale; slug?: GuideSlug; children: ReactNode }) {
  const ui = guideUi(lang);
  return (
    <div className="mx-auto w-full max-w-[760px] px-4 pb-16 sm:px-6">
      <header className="flex h-16 items-center justify-between gap-3">
        <a href={routes.home()} aria-label={ui.open} className="inline-flex items-center gap-2 text-[22px] font-bold leading-none tracking-[-0.01em]">
          <span aria-hidden="true" className="size-4 rounded-full bg-accent" />
          Nuqta
        </a>
        <nav className="flex gap-1 text-[14px]">
          {LOCALE_ITEMS.map(({ value, label }) => (
            <a
              key={value}
              href={routes.guides(value, slug)}
              hrefLang={value}
              aria-current={value === lang ? "true" : undefined}
              className={cx("flex h-11 min-w-11 items-center justify-center rounded-xl px-2", value === lang ? "bg-sunken font-medium text-ink" : "text-ink-2 hover:text-ink")}
            >
              {label}
            </a>
          ))}
        </nav>
      </header>
      <main>{children}</main>
      <footer className="mt-12 border-t border-line pt-5 text-[15px] leading-relaxed text-ink-2">
        <p>{ui.about}</p>
        <a href={routes.home()} className="mt-2 inline-flex min-h-11 items-center font-medium text-accent-ink">{ui.open}</a>
      </footer>
    </div>
  );
}
