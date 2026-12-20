"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import type { MeasureDays, MeasureOption, PlaceDetail } from "@nuqta/contracts";
import { Button, Skeleton, cx, dur, ease, press, useLocale, useReducedMotion, useT, useToast } from "@nuqta/ui-kit";
import { CardEnter } from "@/components/motion";
import { Glow } from "@/components/shell";
import { useApi } from "@/lib/app/ApiProvider";
import { routes } from "@/lib/app/routes";
import { ScreenHeader } from "./ScreenHeader";
import { ScreenError } from "./ScreenState";
import { CarIcon, CheckIcon, ClockIcon, PeopleIcon } from "./icons";
import { placeAddress } from "./address";
import { formatLongDate, formatPrice, shortSource, startDateOptions } from "./format";
import { errorKind, useLoad } from "./useLoad";
import { usePlaceLabels } from "@/components/place/usePlaceLabels";

/** Неделя — рекомендуемый вариант (docs/01 S9), если API не отметил свой (option.recommended). */
const RECOMMENDED: MeasureDays = 7;
const OPTION_H = 80;

type GiveIcon = "people" | "clock" | "car";
/** Иконки пунктов «Что вы получите» по варианту (id тарифа или дни) и номеру пункта в option.gives.
 *  В API у пунктов нет структурного вида — только переведённый текст, поэтому маленькая таблица здесь, а не regex по словам.
 *  Нет записи — «люди». Порядок пунктов — как в packages/measure/src/i18n.ts (ru и uz совпадают). */
const GIVE_ICONS: Record<string, GiveIcon[]> = {
  "1": ["clock"],
  "3": ["people", "clock"],
  "7": ["people", "clock", "car"],
  "30": ["people", "clock"],
  d3: ["clock", "clock", "people"],
  w1: ["people", "clock"],
  m1: ["people", "clock", "clock", "clock"],
  f3: ["people", "people"],
  chain: ["people", "clock"],
};
const GIVE_ICON_C = { people: PeopleIcon, clock: ClockIcon, car: CarIcon } as const;

type Done = { measurementId: string; option: MeasureOption; startDate: string };

/** S9: заказ замера — варианты из API, дата старта, заказ, подтверждение, демо-перемотка. */
export function OrderScreen({ placeId }: { placeId: string }) {
  const t = useT();
  const api = useApi();
  const locale = useLocale();
  const router = useRouter();
  const toast = useToast();
  const reduced = useReducedMotion();
  const L = usePlaceLabels();

  const opts = useLoad(() => api.measureOptions(placeId), [api, placeId]);
  // Место — только для подзаголовка с адресом; его ошибка экран не ломает.
  const place = useLoad<PlaceDetail | null>(() => api.place(placeId).catch(() => null), [api, placeId]);

  const [days, setDays] = useState<MeasureDays | null>(null);
  const dates = useMemo(() => startDateOptions(), []);
  const [startKey, setStartKey] = useState<(typeof dates)[number]["key"]>("tomorrow");
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [simulating, setSimulating] = useState(false);

  const options = opts.status === "ok" ? opts.data.options : [];
  // по умолчанию — вариант, который рекомендует API; нет отметки — неделя; нет недели — первый
  const apiPick = options.find((o) => o.recommended)?.days;
  const hasFlags = options.some((o) => o.recommended !== undefined);
  const chosenDays = days ?? apiPick ?? (options.some((o) => o.days === RECOMMENDED) ? RECOMMENDED : options[0]?.days ?? null);
  const chosen = options.find((o) => o.days === chosenDays) ?? null;
  const startDate = dates.find((d) => d.key === startKey)!.date;

  const p = place.status === "ok" ? place.data : null;
  const a = p ? placeAddress(p) : null;
  const subtitle = a ? [L.title(a.line1), L.area(a.line2)].filter(Boolean).join(", ") : undefined;

  const submit = async () => {
    if (!chosen) return;
    setSending(true);
    try {
      const r = await api.orderMeasurement(placeId, chosen.days, startDate);
      setDone({ measurementId: r.measurementId, option: chosen, startDate });
    } catch (e) {
      const k = errorKind(e);
      toast.show({ message: k.kind === "offline" ? t("place.state.offline") : (k.message ?? t("place.order.failed")) });
    } finally {
      setSending(false);
    }
  };

  const simulate = async () => {
    if (!done) return;
    setSimulating(true);
    try {
      await api.simulateMeasurement(done.measurementId);
      router.push(routes.measurement(done.measurementId));
    } catch (e) {
      const k = errorKind(e);
      toast.show({ message: k.kind === "offline" ? t("place.state.offline") : (k.message ?? t("place.state.error")) });
      setSimulating(false);
    }
  };

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-[560px] flex-col">
      <Glow />
      <div className="relative z-10 flex flex-1 flex-col">
        <ScreenHeader
          title={t("place.order.title")}
          subtitle={subtitle ?? (place.status === "loading" ? <Skeleton width={180} height={12} className="mx-auto mt-1.5" /> : undefined)}
        />
        <AnimatePresence mode="wait" initial={false}>
          {done ? (
            <motion.main
              key="done"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduced ? 0 : dur.enter, ease: ease.out }}
              className="flex flex-1 flex-col px-[var(--screen-pad)] pb-8"
            >
              <div className="flex flex-1 flex-col items-center justify-center gap-4 py-10 text-center">
                <span className="flex size-16 items-center justify-center rounded-pill bg-accent-soft text-accent">
                  <CheckIcon width={30} height={30} />
                </span>
                <h2 className="text-[28px] font-bold leading-[1.15]">{t("place.order.doneTitle")}</h2>
                <p className="text-[16px] text-ink-2">{t("place.order.doneText", { label: done.option.label, date: formatLongDate(done.startDate, locale) })}</p>
                <p className="text-[16px] font-medium tabular-nums">{formatPrice(done.option.price, locale)}</p>
              </div>
              <div className="flex flex-col gap-3">
                <Button size="lg" fullWidth onClick={() => router.push(routes.measurement(done.measurementId))}>
                  {t("place.order.open")}
                </Button>
                <Button variant="secondary" size="lg" fullWidth loading={simulating} onClick={simulate}>
                  {t("place.order.simulate")} <span className="ml-1 rounded-pill bg-sunken px-2 py-0.5 text-[13px] text-ink-2">{t("place.demo")}</span>
                </Button>
                <p className="text-center text-[13px] text-ink-3">{t("place.order.simulateHint")}</p>
              </div>
            </motion.main>
          ) : (
            <motion.main key="form" exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : 0.15 }} className="flex flex-1 flex-col px-[var(--screen-pad)] pb-8">
              <h2 data-block="order-question" className="mt-7 text-[24px] font-bold leading-[1.2]">{t("place.order.question")}</h2>

              {opts.status === "loading" && (
                <div className="mt-5 flex flex-col gap-0.5" aria-busy="true">
                  {[0, 1, 2, 3].map((i) => (
                    <Skeleton key={i} shape="block" height={OPTION_H} className="rounded-row" />
                  ))}
                </div>
              )}
              {opts.status === "error" && <ScreenError kind={opts.kind} message={opts.message} onRetry={opts.retry} />}
              {opts.status === "ok" && options.length === 0 && <p className="mt-6 text-[16px] text-ink-2">{t("place.order.empty")}</p>}

              {options.length > 0 && (
                <>
                  <div data-block="order-options" role="radiogroup" aria-label={t("place.order.question")} className="mt-5 flex flex-col gap-0.5">
                    {options.map((o, i) => (
                      <CardEnter key={o.days} index={i}>
                        <OptionRow option={o} selected={o.days === chosenDays} recommended={hasFlags ? !!o.recommended : o.days === RECOMMENDED} onSelect={() => setDays(o.days)} />
                      </CardEnter>
                    ))}
                  </div>
                  {chosen && <p className="mt-1.5 text-right text-[11px] text-ink-3">{shortSource(chosen.price.source.name, chosen.price.source.asOf)}</p>}

                  {chosen && <Gives key={chosen.days} gives={chosen.gives} icons={GIVE_ICONS[chosen.id ?? String(chosen.days)] ?? GIVE_ICONS[String(chosen.days)] ?? []} />}

                  <section data-block="order-start" className="mt-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="text-[15px] font-bold">{t("place.order.start")}</h3>
                      <span className="text-[13px] tabular-nums text-ink-2">{formatLongDate(startDate, locale)}</span>
                    </div>
                    <div role="radiogroup" aria-label={t("place.order.start")} className="mt-2 flex flex-wrap gap-2">
                      {dates.map((d) => (
                        <motion.button
                          key={d.key}
                          type="button"
                          role="radio"
                          aria-checked={startKey === d.key}
                          onClick={() => setStartKey(d.key)}
                          {...press}
                          className={cx(
                            "inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-pill px-3.5 text-[14px] transition-colors duration-150",
                            startKey === d.key ? "bg-ink text-bg" : "bg-sunken text-ink",
                          )}
                        >
                          {t(`place.order.${d.key}`)}
                        </motion.button>
                      ))}
                    </div>
                  </section>

                  <p data-block="order-note" className="mt-5 text-balance text-center text-[13px] leading-5 text-ink-2">{t("place.order.note")}</p>
                  <div className="sticky bottom-0 -mx-[var(--screen-pad)] mt-3 bg-bg px-[var(--screen-pad)] pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
                    <Button data-block="order-submit" size="lg" fullWidth loading={sending} disabled={!chosen} onClick={submit}>
                      {chosen ? t("place.order.submit", { price: formatPrice(chosen.price, locale) }) : t("place.order.submitPlain")}
                    </Button>
                  </div>
                </>
              )}
            </motion.main>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function OptionRow({ option, selected, recommended, onSelect }: { option: MeasureOption; selected: boolean; recommended: boolean; onSelect: () => void }) {
  const t = useT();
  const locale = useLocale();
  return (
    <motion.button
      type="button"
      role="radio"
      aria-checked={selected}
      data-block={selected ? "order-option-selected" : undefined}
      onClick={onSelect}
      {...press}
      style={{ minHeight: OPTION_H }}
      className={cx(
        "flex w-full items-center gap-3.5 rounded-row bg-surface px-4 py-3 text-left transition-shadow duration-200",
        selected ? "shadow-[inset_0_0_0_1.5px_var(--color-accent)]" : "shadow-[inset_0_0_0_1px_var(--color-line)]",
      )}
    >
      <span aria-hidden="true" className={cx("flex size-6 shrink-0 items-center justify-center rounded-pill border-2 transition-colors duration-150", selected ? "border-accent" : "border-ink-3")}>
        <span className={cx("size-3 rounded-pill bg-accent transition-[transform,opacity] duration-200 ease-out", selected ? "scale-100 opacity-100" : "scale-50 opacity-0")} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[17px] font-bold leading-snug">{option.label}</span>
          {recommended && (
            <span className="inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-pill bg-accent-soft px-2 text-[12px] font-medium leading-none text-accent-ink">
              {option.recommended && <span aria-hidden="true">★</span>}
              {t("place.order.recommended")}
            </span>
          )}
        </span>
        <span className="text-[14px] leading-snug text-ink-2">{option.gives}</span>
      </span>
      <span className="shrink-0 self-start pt-0.5 text-[16px] font-medium tabular-nums">{formatPrice(option.price, locale)}</span>
    </motion.button>
  );
}

/** «Что вы получите»: пункты из option.gives выбранного варианта (как есть, по запятым), иконка — из таблицы варианта. */
function Gives({ gives, icons }: { gives: string; icons: GiveIcon[] }) {
  const t = useT();
  const items = gives
    .split(/,\s*/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => x[0]!.toLocaleUpperCase() + x.slice(1));
  const icon = (i: number) => {
    const Icon = GIVE_ICON_C[icons[i] ?? "people"];
    return <Icon />;
  };
  return (
    <section data-block="order-gives" className="mt-5 rounded-card bg-surface px-4 pb-2 pt-4 shadow-[inset_0_0_0_1px_var(--color-line)]">
      <h3 className="text-[18px] font-bold">{t("place.order.gives")}</h3>
      <ul className="mt-2">
        {items.map((x, i) => (
          <li key={x}>
            <CardEnter index={i} className="flex min-h-14 items-center gap-3.5 py-1.5">
              <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
                {icon(i)}
              </span>
              <span className="text-[16px] leading-snug">{x}</span>
            </CardEnter>
          </li>
        ))}
      </ul>
    </section>
  );
}
