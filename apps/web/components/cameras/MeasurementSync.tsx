"use client";
// Панель «Счёт идёт в замер»: куда уходит счёт, когда ушёл последний раз и что мешает.
import Link from "next/link";
import { useLocale, useT } from "@nuqta/ui-kit";
import { Panel } from "@/components/platform/Page";
import { routes } from "@/lib/app/routes";
import type { Recognition } from "./useRecognition";
import { useMeasurementSync } from "./useMeasurementSync";

const TASHKENT_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" });

export function MeasurementSync({ id, r }: { id: string; r: Recognition }) {
  const t = useT();
  const locale = useLocale();
  const { m, last, problem } = useMeasurementSync(id, r.logs, r.stats.fps);
  const lang = locale === "uz" ? "uz-Latn-UZ" : locale === "en" ? "en-GB" : "ru-RU";
  const today = TASHKENT_DAY.format(new Date());
  const text = problem
    ? t(`platform.cam.sync.${problem}`)
    : !m
      ? t("platform.cam.sync.connecting")
      : today < m.from
        ? t("platform.cam.sync.early", { date: new Date(m.from).toLocaleDateString(lang, { timeZone: "UTC", day: "numeric", month: "long" }) })
        : today > m.to
          ? t("platform.cam.sync.over")
          : last
            ? t("platform.cam.sync.sent", { time: new Date(last).toLocaleTimeString(lang, { timeZone: "Asia/Tashkent", hour: "2-digit", minute: "2-digit" }) })
            : t("platform.cam.sync.wait");
  return (
    <Panel title={t("platform.cam.sync.title")}>
      {m && <p className="text-[15px] font-medium leading-snug">{m.placeTitle}</p>}
      <p role={problem ? "alert" : "status"} className={problem ? "mt-1 text-[15px] leading-snug text-danger" : "mt-1 text-[15px] leading-snug text-ink-2"}>{text}</p>
      {!problem && m && <p className="mt-2 text-[14px] leading-snug text-ink-2">{t("platform.cam.sync.rule")}{!r.line.door && r.carState === "on" && ` ${t("platform.cam.sync.cars")}`}</p>}
      {problem !== "notFound" && <Link href={routes.measurement(id)} className="mt-1 inline-flex h-11 items-center text-[15px] font-medium text-accent-ink">{t("platform.cam.sync.open")}</Link>}
    </Panel>
  );
}
