"use client";
import Link from "next/link";
import { useLocale, useT } from "@nuqta/ui-kit";
import { ArrowRightIcon, CameraIcon, FilmIcon } from "@/components/icons";
import { CardEnter } from "@/components/motion";
import { routes } from "@/lib/app/routes";
import { Page, Panel } from "./Page";
import { PlaceRows } from "./PlaceRows";
import { SearchForm } from "./SearchForm";
import { useMyPlaces } from "./useMyPlaces";

export function HomeScreen() {
  const t = useT();
  const locale = useLocale();
  const places = useMyPlaces();
  const all = (href: string) => (
    <Link href={href} className="inline-flex shrink-0 items-center gap-1.5 text-[15px] font-medium text-accent-ink">
      {t("platform.home.all")} <ArrowRightIcon width={17} height={17} />
    </Link>
  );
  return (
    <Page title={t("shell.title")} lead={t("platform.home.lead")}>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:gap-5">
        <CardEnter className="min-w-0">
          <Panel className="h-full"><SearchForm /></Panel>
        </CardEnter>
        <CardEnter index={1} className="min-w-0">
          <Link href={routes.cameras()} className="nq-hero flex h-full min-h-[260px] flex-col rounded-[22px] p-5 text-on-accent lg:p-6">
            <CameraIcon width={30} height={30} />
            <h2 className="mt-4 text-balance text-[24px] font-medium leading-[1.15] lg:text-[28px]">{t("platform.home.camTitle")}</h2>
            <p className="mt-2 max-w-[36ch] text-[15px] leading-snug">{t("platform.home.camText")}</p>
            <ul className="mt-5 flex flex-col gap-2.5 text-[15px]">
              {([["device", CameraIcon], ["file", FilmIcon]] as const).map(([k, I]) => (
                <li key={k} className="flex items-center gap-2.5"><I width={18} height={18} />{t(`platform.cam.${k}`)}</li>
              ))}
            </ul>
            <span className="mt-auto pt-6">
              <span className="inline-flex h-11 items-center gap-2 rounded-pill bg-surface px-5 text-[16px] font-medium text-accent-ink">
                {t("platform.home.camOpen")} <ArrowRightIcon width={18} height={18} />
              </span>
            </span>
          </Link>
        </CardEnter>
        <CardEnter index={2} className="min-w-0 lg:col-span-2">
          <Link href={routes.calc()} className="nq-panel flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 lg:p-5">
            <span className="min-w-0">
              <span className="block text-[18px] font-bold">{t("platform.calc.homeTitle")}</span>
              <span className="mt-1 block text-[15px] leading-snug text-ink-2">{t("platform.calc.homeText")}</span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5 text-[15px] font-medium text-accent-ink">
              {t("platform.calc.homeGo")} <ArrowRightIcon width={17} height={17} />
            </span>
          </Link>
        </CardEnter>
        <CardEnter index={3} className="min-w-0 lg:col-span-2">
          <Panel title={t("platform.nav.my")} action={places.state === "ready" && places.rows.length > 0 ? all(routes.my()) : undefined}>
            <PlaceRows data={places} limit={4} empty={<p className="pb-1 text-[15px] text-ink-2">{t("platform.my.empty")}</p>} />
          </Panel>
        </CardEnter>
        <CardEnter index={4} className="min-w-0 lg:col-span-2">
          {/* Обычная ссылка: у статей язык документа задаёт адрес. */}
          <a href={routes.guides(locale)} className="nq-panel flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 lg:p-5">
            <span className="min-w-0">
              <span className="block text-[18px] font-bold">{t("platform.home.guidesTitle")}</span>
              <span className="mt-1 block text-[15px] leading-snug text-ink-2">{t("platform.home.guidesText")}</span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1.5 text-[15px] font-medium text-accent-ink">
              {t("platform.home.guidesGo")} <ArrowRightIcon width={17} height={17} />
            </span>
          </a>
        </CardEnter>
      </div>
    </Page>
  );
}
