"use client";
// S7 — сайдбар (refs/batch/b3-sidebar.png) внутри Drawer из AppShell: фиксированный верх («Новая проверка»),
// прокручиваемый список мест, закреплённый низ («Сдаю помещение», RU / UZ). Данные: GET /api/chat/threads + /api/measurements +
// свои проверки адреса (lib/app/checks), склейка по placeId; title, район и оценка — GET /api/places/:id?format= (свежие).
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import type { PlaceDetail } from "@nuqta/contracts";
import { Button, SegmentedControl, Skeleton, cx, press, useT } from "@nuqta/ui-kit";
import { PlusIcon } from "@/components/icons";
import { CardEnter } from "@/components/motion";
import { useMeasurementLabel } from "./useMeasurementLabel";
import { useApi } from "@/lib/app/ApiProvider";
import { routes } from "@/lib/app/routes";
import { useLocaleState } from "@/lib/i18n";
import { LOCALE_ITEMS } from "@/lib/i18n-locale";
import { buildRows, detailKey, rowTargets, type PlaceRow } from "./rows";
import { loadChecks } from "@/lib/app/checks";
import { resetMain } from "@/components/chat/storage";
import { useShell } from "@/app/(app)/AppShell";
import { usePlaceLabels } from "@/components/place/usePlaceLabels";

/** id своего паспорта помещения, если он уже создан (fe-b кладёт после POST /api/passports). */
export const PASSPORT_KEY = "nq_passport";

type State = { state: "loading" } | { state: "error" } | { state: "ready"; rows: PlaceRow[] };

export function Sidebar({ onNavigate }: { onNavigate: () => void }) {
  const { restart } = useShell();
  const t = useT();
  const api = useApi();
  const router = useRouter();
  const { locale, setLocale } = useLocaleState();
  const [data, setData] = useState<State>({ state: "loading" });
  const [passportId, setPassportId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setData({ state: "loading" });
    try {
      // «Мои места» — треды мест, свои проверки адреса и замеры (не результаты шорт-листа); оценка — свежая под формат строки.
      const [threads, measurements] = await Promise.all([api.chatThreads(), api.measurements()]);
      const checks = loadChecks();
      const targets = rowTargets({ threads: threads.threads, checks, measurements: measurements.items });
      const details = new Map<string, PlaceDetail | null>(
        await Promise.all(targets.map(async (x) => [detailKey(x.placeId, x.format), await api.place(x.placeId, x.format).catch(() => null)] as const)),
      );
      setData({ state: "ready", rows: buildRows({ threads: threads.threads, checks, measurements: measurements.items, details }) });
    } catch {
      setData({ state: "error" });
    }
  }, [api]);

  useEffect(() => {
    void load();
    setPassportId(window.localStorage.getItem(PASSPORT_KEY));
  }, [load, locale]);

  const go = (href: string) => {
    onNavigate();
    router.push(href);
  };
  const newCheck = () => {
    resetMain();
    onNavigate();
    router.push(routes.home());
    restart();
  };
  const landlord = () => {
    if (passportId) return go(routes.passport(passportId));
    resetMain({ mode: "landlord" });
    onNavigate();
    router.push(routes.home());
    restart();
  };
  const open = (r: PlaceRow) => {
    if (r.placeId) go(routes.thread(r.threadId ?? crypto.randomUUID(), { placeId: r.placeId, measurementId: r.measurement?.id, format: r.format }));
    else if (r.measurement) go(routes.measurement(r.measurement.id));
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Верх фиксирован: логотип (текстовый знак токенами), «Новая проверка», заголовок списка. */}
      <div className="shrink-0 px-[var(--screen-pad)]">
        <div className="flex h-[104px] items-center gap-2.5 pt-6" aria-hidden="true">
          <span className="size-[22px] shrink-0 rounded-full bg-accent" />
          <span className="text-[32px] font-bold leading-none tracking-[-0.01em]">{t("measure.sidebar.brand")}</span>
        </div>
        <motion.button
          type="button"
          data-block="sb-new"
          onClick={newCheck}
          {...press}
          className="flex h-[56px] w-full items-center justify-center gap-2 rounded-pill bg-accent-soft text-[18px] font-bold text-accent-ink"
        >
          <PlusIcon />
          {t("measure.sidebar.new")}
        </motion.button>
        <h3 id="sb-places-title" className="mt-7 pb-1 text-[22px] font-bold leading-[28px]">{t("measure.sidebar.places")}</h3>
      </div>

      {/* Середина: единственная прокручиваемая зона; края списка мягко гаснут. */}
      <section
        data-block="sb-places"
        aria-labelledby="sb-places-title"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[var(--screen-pad)] pb-2 pt-2 [mask-image:linear-gradient(to_bottom,transparent,black_14px,black_calc(100%-16px),transparent)]"
      >
        {data.state === "loading" && <RowsSkeleton />}
        {data.state === "error" && (
          <div className="flex flex-col items-start gap-3 py-2">
            <p className="text-[15px] text-ink-2">{t("measure.sidebar.error")}</p>
            <Button variant="dark" size="sm" onClick={load}>
              {t("ui.retry")}
            </Button>
          </div>
        )}
        {data.state === "ready" && data.rows.length === 0 && <p className="py-2 text-[15px] text-ink-2">{t("measure.sidebar.empty")}</p>}
        {data.state === "ready" && data.rows.length > 0 && (
          <ul className="flex flex-col">
            {data.rows.map((r, i) => (
              <li key={r.key} data-block={i === 0 ? "sb-row-first" : undefined} className="border-b border-line last:border-b-0">
                <CardEnter index={i}>
                  <Row row={r} onOpen={() => open(r)} />
                </CardEnter>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Низ закреплён: тонкая линия, блок арендодателя, язык. */}
      <div className="shrink-0 border-t border-line px-[var(--screen-pad)] pb-[max(20px,env(safe-area-inset-bottom))] pt-4">
        <motion.button
          type="button"
          data-block="sb-landlord"
          onClick={landlord}
          {...press}
          className="flex w-full items-center gap-3.5 rounded-card bg-accent-soft p-3 pr-4 text-left"
        >
          <span className="flex size-12 shrink-0 items-center justify-center rounded-row bg-surface text-accent">
            <HouseIcon />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[13px] font-medium leading-tight text-accent-ink">{t("measure.sidebar.landlordTitle")}</span>
            <span className="text-[16px] font-bold leading-snug">{passportId ? t("measure.sidebar.landlordOpen") : t("measure.sidebar.landlordCta")}</span>
          </span>
          <ChevronIcon />
        </motion.button>

        <div data-block="sb-lang" className="mt-4 flex items-center justify-between gap-3">
          <span className="text-[15px] text-ink-2">{t("measure.sidebar.lang")}</span>
          <SegmentedControl
            ariaLabel={t("measure.sidebar.lang")}
            fullWidth={false}
            items={LOCALE_ITEMS}
            value={locale}
            onChange={setLocale}
            className="w-[128px]"
          />
        </div>
      </div>
    </div>
  );
}


function Row({ row, onOpen }: { row: PlaceRow; onOpen: () => void }) {
  const t = useT();
  const cam = useMeasurementLabel();
  const L = usePlaceLabels();
  // Формат треда — в ту же строку, что и оценка: плотность строки как на рефе S7.
  const meta = [row.score !== undefined ? t("measure.sidebar.score", { n: row.score }) : null, row.format ? t(`place.format.${row.format}`) : null].filter(Boolean).join(" · ") || null;
  const camera = row.measurement ? cam(row.measurement) : null;
  return (
    <motion.button type="button" onClick={onOpen} {...press} className="flex w-full flex-col gap-0.5 py-3 text-left">
      <span className="text-[20px] font-bold leading-snug">{L.title(row.title)}</span>
      {row.areaLine && <span className="text-[15px] text-ink-2">{L.area(row.areaLine)}</span>}
      {meta && <span className="text-[15px] text-ink-2">{meta}</span>}
      {camera && (
        <span className="mt-1 flex items-center gap-2 text-[15px] text-ink-2">
          <span aria-hidden="true" className={cx("size-2.5 shrink-0 rounded-full", camera.dot)} />
          {camera.text}
        </span>
      )}
    </motion.button>
  );
}

function RowsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-2 border-b border-line py-3.5 last:border-b-0">
          <Skeleton width="70%" height={18} />
          <Skeleton width="55%" />
        </div>
      ))}
    </div>
  );
}

const HouseIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4v-5.5h-6V20H5a1 1 0 0 1-1-1z" />
  </svg>
);

const ChevronIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-accent-ink">
    <path d="m9 6 6 6-6 6" />
  </svg>
);
