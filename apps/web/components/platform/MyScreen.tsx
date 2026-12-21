"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge, Skeleton, Tabs, useLocale, useT } from "@nuqta/ui-kit";
import { ArrowRightIcon, PlusIcon } from "@/components/icons";
import { useDays, useShortDate } from "@/components/measure/useMeasurement";
import { ScreenError } from "@/components/place/ScreenState";
import { useLoad } from "@/components/place/useLoad";
import { usePlaceLabels } from "@/components/place/usePlaceLabels";
import { useApi } from "@/lib/app/ApiProvider";
import { routes } from "@/lib/app/routes";
import { Page } from "./Page";
import { PlaceRows } from "./PlaceRows";
import { useMyPlaces } from "./useMyPlaces";

type Tab = "places" | "measurements";

export function MyScreen() {
  const t = useT();
  const router = useRouter();
  const tab: Tab = useSearchParams().get("tab") === "measurements" ? "measurements" : "places";
  return (
    <Page
      title={t("platform.nav.my")}
      actions={
        <Link href={routes.find()} className="inline-flex h-11 items-center gap-2 rounded-pill bg-ink px-5 text-[15px] font-medium text-bg hover:bg-ink-hover">
          <PlusIcon width={18} height={18} /> {t("measure.sidebar.new")}
        </Link>
      }
    >
      <Tabs<Tab>
        ariaLabel={t("platform.nav.my")}
        value={tab}
        onChange={(v) => router.replace(routes.my(v), { scroll: false })}
        items={[{ value: "places", label: t("platform.my.places") }, { value: "measurements", label: t("platform.my.measurements") }]}
      />
      <div className="nq-panel mt-4 px-4 py-2 lg:px-5">{tab === "places" ? <Places /> : <Measurements />}</div>
    </Page>
  );
}

function Places() {
  const t = useT();
  return <PlaceRows data={useMyPlaces()} empty={<Empty text={t("platform.my.empty")} />} />;
}

const Empty = ({ text }: { text: string }) => <p className="py-6 text-[15px] text-ink-2">{text}</p>;

function Measurements() {
  const t = useT();
  const api = useApi();
  const L = usePlaceLabels();
  const days = useDays();
  const date = useShortDate();
  const res = useLoad(() => api.measurements(), [useLocale()]);
  if (res.status === "loading") return <div aria-busy="true" className="flex flex-col gap-4 py-4"><Skeleton width="60%" height={18} /><Skeleton width="45%" height={18} /></div>;
  if (res.status === "error") return <ScreenError kind={res.kind} message={res.message} onRetry={res.retry} />;
  if (!res.data.items.length) return <Empty text={t("platform.my.noMeasurements")} />;
  return (
    <ul className="divide-y divide-line">
      {res.data.items.map((m) => (
        <li key={m.measurementId}>
          <Link href={routes.measurement(m.measurementId)} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-sunken">
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-[16px] font-medium leading-snug">{L.title(m.placeTitle)}</span>
              <span className="block text-[14px] text-ink-2">{t("platform.my.since", { date: date(m.day), days: days(m.days) })}</span>
            </span>
            <Badge variant={m.status === "done" || m.status === "running" ? "success" : "neutral"}>{t(`measure.status.${m.status}`)}</Badge>
            <ArrowRightIcon width={18} height={18} className="hidden shrink-0 text-ink-3 sm:block" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
