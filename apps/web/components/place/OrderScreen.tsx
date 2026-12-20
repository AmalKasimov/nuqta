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
import { SourceLine } from "./FactRow";
import { CheckIcon } from "./icons";
import { placeAddress } from "./address";
import { formatLongDate, formatPrice, startDateOptions } from "./format";
import { errorKind, useLoad } from "./useLoad";

/** Неделя — рекомендуемый вариант (docs/01 S9). */
const RECOMMENDED: MeasureDays = 7;
const OPTION_H = 76;

type Done = { measurementId: string; option: MeasureOption; startDate: string };

/** S9: заказ замера — варианты из API, дата старта, заказ, подтверждение, демо-перемотка. */
export function OrderScreen({ placeId }: { placeId: string }) {
  const t = useT();
  const api = useApi();
  const locale = useLocale();
  const router = useRouter();
  const toast = useToast();
  const reduced = useReducedMotion();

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
  const chosenDays = days ?? (options.some((o) => o.days === RECOMMENDED) ? RECOMMENDED : options[0]?.days ?? null);
  const chosen = options.find((o) => o.days === chosenDays) ?? null;
  const startDate = dates.find((d) => d.key === startKey)!.date;

  const p = place.status === "ok" ? place.data : null;
  const a = p ? placeAddress(p) : null;
  const subtitle = a ? [a.line1, a.line2].filter(Boolean).join(", ") : undefined;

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
              <h2 data-block="order-question" className="mt-4 text-[28px] font-bold leading-[1.15]">{t("place.order.question")}</h2>

              {opts.status === "loading" && (
                <div className="mt-5 flex flex-col gap-3" aria-busy="true">
                  {[0, 1, 2, 3].map((i) => (
                    <Skeleton key={i} shape="block" height={OPTION_H} className="rounded-row" />
                  ))}
                </div>
              )}
              {opts.status === "error" && <ScreenError kind={opts.kind} message={opts.message} onRetry={opts.retry} />}
              {opts.status === "ok" && options.length === 0 && <p className="mt-6 text-[16px] text-ink-2">{t("place.order.empty")}</p>}

              {options.length > 0 && (
                <>
                  <div data-block="order-options" role="radiogroup" aria-label={t("place.order.question")} className="mt-5 flex flex-col gap-3">
                    {options.map((o, i) => (
                      <CardEnter key={o.days} index={i}>
                        <OptionRow option={o} selected={o.days === chosenDays} recommended={o.days === RECOMMENDED} onSelect={() => setDays(o.days)} />
                      </CardEnter>
                    ))}
                  </div>

                  {chosen && <SourceLine source={chosen.price.source} className="mt-3 block text-center" />}

                  <section data-block="order-start" className="mt-5">
                    <h3 className="text-[18px] font-bold">{t("place.order.start")}</h3>
                    <div role="radiogroup" aria-label={t("place.order.start")} className="-mx-[var(--screen-pad)] mt-3 flex gap-2 overflow-x-auto overscroll-x-contain px-[var(--screen-pad)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {dates.map((d) => (
                        <motion.button
                          key={d.key}
                          type="button"
                          role="radio"
                          aria-checked={startKey === d.key}
                          onClick={() => setStartKey(d.key)}
                          {...press}
                          className={cx(
                            "inline-flex h-11 shrink-0 items-center whitespace-nowrap rounded-pill px-4 text-[15px] transition-colors duration-150",
                            startKey === d.key ? "bg-ink text-bg" : "bg-sunken text-ink",
                          )}
                        >
                          {t(`place.order.${d.key}`)}
                        </motion.button>
                      ))}
                    </div>
                    <p className="mt-2 text-[14px] text-ink-2">{formatLongDate(startDate, locale)}</p>
                  </section>

                  <p data-block="order-note" className="mt-6 text-center text-[14px] text-ink-2">{t("place.order.note")}</p>
                  <div className="sticky bottom-0 -mx-[var(--screen-pad)] mt-4 bg-bg px-[var(--screen-pad)] pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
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
        "flex w-full items-center gap-4 rounded-row bg-surface px-5 py-4 text-left transition-shadow duration-200",
        selected ? "shadow-[inset_0_0_0_1.5px_var(--color-accent)]" : "shadow-[inset_0_0_0_1px_var(--color-line)]",
      )}
    >
      <span aria-hidden="true" className={cx("flex size-6 shrink-0 items-center justify-center rounded-pill border-2 transition-colors duration-150", selected ? "border-accent" : "border-ink-3")}>
        <span className={cx("size-3 rounded-pill bg-accent transition-[transform,opacity] duration-200 ease-out", selected ? "scale-100 opacity-100" : "scale-50 opacity-0")} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-[17px] leading-snug">
          <span className="font-bold">{option.label}</span>
          <span className="text-ink-2"> — {option.gives}</span>
        </span>
        {recommended && <span className="inline-flex h-6 w-fit items-center rounded-pill bg-accent-soft px-2.5 text-[13px] font-medium text-accent-ink">{t("place.order.recommended")}</span>}
      </span>
      <span className="shrink-0 text-[16px] font-medium tabular-nums">{formatPrice(option.price, locale)}</span>
    </motion.button>
  );
}
