"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import type { GeocodeHit } from "@nuqta/contracts";
import { Button, Input, cx, dur, ease, useReducedMotion, useT, useToast } from "@nuqta/ui-kit";
import { CardEnter } from "@/components/motion";
import { Glow } from "@/components/shell";
import { PASSPORT_KEY } from "@/components/sidebar/Sidebar";
import { useApi } from "@/lib/app/ApiProvider";
import { routes } from "@/lib/app/routes";
import { ScreenHeader } from "./ScreenHeader";
import { MapPinIcon } from "./icons";
import { toIsoDay } from "./format";
import { errorKind } from "./useLoad";

const GEOCODE_DEBOUNCE_MS = 400;
const GEOCODE_MIN_CHARS = 3;

/** S12 старт: арендодатель описывает помещение → POST /api/passports → паспорт. */
export function NewPassportScreen() {
  const t = useT();
  const api = useApi();
  const router = useRouter();
  const toast = useToast();
  const reduced = useReducedMotion();
  const listId = useId();

  const [address, setAddress] = useState("");
  const [point, setPoint] = useState<{ lat: number; lon: number } | null>(null);
  const [hits, setHits] = useState<GeocodeHit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [area, setArea] = useState("");
  const today = useMemo(() => toIsoDay(new Date()), []);
  const [freeFrom, setFreeFrom] = useState(today);
  const [sending, setSending] = useState(false);
  const [touched, setTouched] = useState(false);
  const picked = useRef<string | null>(null);

  // Подсказки адреса: пауза ввода 400 мс, прошлый запрос отменяется.
  useEffect(() => {
    const q = address.trim();
    if (q.length < GEOCODE_MIN_CHARS || q === picked.current) {
      setHits([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      api.geocode(q, ctrl.signal).then(
        (r) => {
          setHits(r.results);
          setActive(-1);
        },
        () => !ctrl.signal.aborted && setHits([]),
      );
    }, GEOCODE_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [api, address]);

  const pick = (h: GeocodeHit) => {
    const label = h.label;
    picked.current = label;
    setAddress(label);
    setPoint({ lat: h.lat, lon: h.lon });
    setHits([]);
    setOpen(false);
  };

  const areaNum = Number(area.replace(",", "."));
  const areaOk = Number.isFinite(areaNum) && areaNum > 0;
  const valid = address.trim().length > 0 && areaOk && !!freeFrom;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!valid) return;
    setSending(true);
    try {
      const r = await api.startPassport({ address: address.trim(), areaM2: areaNum, freeFrom, ...(point ?? {}) });
      window.localStorage.setItem(PASSPORT_KEY, r.passportId);
      router.push(routes.passport(r.passportId));
    } catch (err) {
      const k = errorKind(err);
      toast.show({ message: k.kind === "offline" ? t("place.state.offline") : (k.message ?? t("place.passport.new.failed")) });
      setSending(false);
    }
  };

  const showList = open && hits.length > 0;

  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-[560px] flex-col">
      <Glow />
      <div className="relative z-10 flex flex-1 flex-col">
        <ScreenHeader title={t("place.passport.new.title")} />
        <form onSubmit={submit} noValidate className="flex flex-1 flex-col px-[var(--screen-pad)] pb-8">
          <CardEnter>
            <p className="mt-3 text-[16px] leading-[1.4] text-ink-2">{t("place.passport.new.lead")}</p>
          </CardEnter>

          <CardEnter index={1} className="relative mt-6">
            <Input
              label={t("place.passport.new.address")}
              placeholder={t("place.passport.new.addressPh")}
              value={address}
              autoComplete="off"
              role="combobox"
              aria-expanded={showList}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
              prefix={<MapPinIcon width={20} height={20} />}
              hint={point ? undefined : address.trim().length >= GEOCODE_MIN_CHARS ? t("place.passport.new.noPoint") : t("place.passport.new.addressHint")}
              error={touched && !address.trim() ? t("place.passport.new.addressHint") : undefined}
              onChange={(e) => {
                setAddress(e.target.value);
                setPoint(null);
                picked.current = null;
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 120)}
              onKeyDown={(e) => {
                if (!showList) return;
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((i) => Math.min(hits.length - 1, i + 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((i) => Math.max(0, i - 1));
                } else if (e.key === "Enter" && active >= 0) {
                  e.preventDefault();
                  pick(hits[active]!);
                } else if (e.key === "Escape") setOpen(false);
              }}
            />
            <AnimatePresence>
              {showList && (
                <motion.ul
                  id={listId}
                  role="listbox"
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: reduced ? 0 : dur.fade, ease: ease.out }}
                  className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-row bg-surface p-1.5 shadow-[0_8px_24px_color-mix(in_srgb,var(--color-ink)_12%,transparent)]"
                >
                  {hits.map((h, i) => (
                    <li
                      key={`${h.lat},${h.lon},${h.label}`}
                      id={`${listId}-${i}`}
                      role="option"
                      aria-selected={i === active}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => pick(h)}
                      className={cx("flex min-h-12 cursor-pointer flex-col justify-center rounded-row px-3 py-2", i === active ? "bg-sunken" : "hover:bg-sunken")}
                    >
                      <span className="text-[16px] leading-snug">{h.label}</span>
                      {h.district && !h.label.includes(h.district) && <span className="text-[14px] text-ink-2">{h.district}</span>}
                    </li>
                  ))}
                </motion.ul>
              )}
            </AnimatePresence>
          </CardEnter>

          <CardEnter index={2} className="mt-5 grid grid-cols-2 gap-3">
            <Input
              label={t("place.passport.new.area")}
              placeholder={t("place.passport.new.areaPh")}
              inputMode="decimal"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              error={touched && !areaOk ? t("place.passport.new.invalidArea") : undefined}
            />
            <Input label={t("place.passport.new.free")} type="date" min={today} value={freeFrom} onChange={(e) => setFreeFrom(e.target.value)} />
          </CardEnter>

          <div className="mt-auto pt-8">
            <Button type="submit" size="lg" fullWidth loading={sending}>
              {t("place.passport.new.submit")}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
