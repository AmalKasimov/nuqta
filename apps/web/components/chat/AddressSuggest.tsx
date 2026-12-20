"use client";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { press, useT } from "@nuqta/ui-kit";
import type { GeocodeHit } from "@nuqta/contracts";
import { CardEnter } from "@/components/motion";
import { useApi } from "@/lib/app/ApiProvider";
import { fullAddress } from "./format";
import { PinIcon } from "./icons";

const DEBOUNCE_MS = 400;

const MIN_Q = 3;
export { withHouse } from "./address";

/** Подсказки адреса (S2): GET /api/geocode после паузы ввода ~400 мс, прошлый запрос отменяется. */
export function useGeocode(q: string, enabled: boolean) {
  const api = useApi();
  const [state, set] = useState<{ q: string; hits: GeocodeHit[] } | null>(null);
  const query = q.trim();
  useEffect(() => {
    if (!enabled || query.length < MIN_Q) {
      set(null);
      return;
    }
    const ctrl = new AbortController();
    const id = setTimeout(() => {
      api.geocode(query, ctrl.signal).then(
        (r) => set({ q: query, hits: r.results }),
        () => !ctrl.signal.aborted && set({ q: query, hits: [] }),
      );
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [api, query, enabled]);
  return enabled && query.length >= MIN_Q ? state : null;
}

export function AddressSuggest({ hits, onPick }: { hits: GeocodeHit[]; onPick: (h: GeocodeHit) => void }) {
  const t = useT();
  if (!hits.length) return <p data-block="suggest" className="px-2 text-[14px] text-ink-2">{t("chat.suggest.empty")}</p>;
  return (
    <ul data-block="suggest" aria-label={t("chat.suggest.label")} className="flex flex-col rounded-card bg-surface p-2 shadow-[0_10px_30px_-14px_var(--color-bar)]">
      {hits.map((h, i) => (
        <CardEnter key={`${h.lat},${h.lon},${i}`} index={i}>
          <li className={i ? "border-t border-line" : undefined}>
            <motion.button
              type="button"
              // фокус остаётся в поле: клавиатура не прячется до отправки
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onPick(h)}
              className="flex min-h-[76px] w-full items-center gap-3 rounded-row px-3 py-3 text-left transition-colors duration-150 hover:bg-accent-soft"
              {...press}
            >
              <PinIcon className="shrink-0 text-accent" />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-[17px] font-bold leading-6">{h.label}</span>
                <span className="truncate text-[15px] leading-5 text-ink-2">{fullAddress(t, null, h.district)}</span>
              </span>
            </motion.button>
          </li>
        </CardEnter>
      ))}
    </ul>
  );
}
