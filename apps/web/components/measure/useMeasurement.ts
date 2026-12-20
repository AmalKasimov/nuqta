"use client";
// Загрузка замера и места, к которому он относится. Только useApi() (docs/08).
import { useCallback, useEffect, useState } from "react";
import type { MeasurementDetail } from "@nuqta/contracts";
import { useLocale, useT } from "@nuqta/ui-kit";
import { NuqtaApiError } from "@/lib/api";
import { useApi } from "@/lib/app/ApiProvider";

export type Load<T> = { state: "loading" } | { state: "error"; message: string; notFound: boolean } | { state: "ready"; data: T };

export function useMeasurement(id: string) {
  const api = useApi();
  const locale = useLocale();
  const t = useT();
  const [res, setRes] = useState<Load<MeasurementDetail>>({ state: "loading" });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let alive = true;
    api.measurement(id).then(
      (data) => alive && setRes({ state: "ready", data }),
      (e: unknown) => {
        if (!alive) return;
        const notFound = e instanceof NuqtaApiError && e.status === 404;
        setRes({ state: "error", notFound, message: notFound ? t("measure.notFound") : e instanceof NuqtaApiError ? e.message : t("measure.error") });
      },
    );
    return () => {
      alive = false;
    };
    // locale: язык ответа API (подписи фактов)
  }, [api, id, locale, nonce, t]);
  const retry = useCallback(() => {
    setRes({ state: "loading" });
    setNonce((n) => n + 1);
  }, []);
  const replace = useCallback((data: MeasurementDetail) => setRes({ state: "ready", data }), []);
  return { res, retry, replace };
}

export type MeasurementPlace = { placeId: string; title: string; address?: string };

/** Место замера: из треда с этим measurementId или из сохранённых мест (PlaceDetail.measurement). Нет связи — null. */
export function useMeasurementPlace(measurementId: string): MeasurementPlace | null {
  const api = useApi();
  const locale = useLocale();
  const [place, setPlace] = useState<MeasurementPlace | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const [threads, places] = await Promise.all([api.chatThreads().catch(() => null), api.places().catch(() => [])]);
      const fromThread = threads?.threads.find((t) => t.measurementId === measurementId)?.placeId;
      const candidates = fromThread ? [fromThread] : [...new Set([...(threads?.threads.map((t) => t.placeId) ?? []), ...places.map((p) => p.placeId)])];
      for (const placeId of candidates) {
        const d = await api.place(placeId).catch(() => null);
        if (!d) continue;
        if (fromThread || d.measurement?.measurementId === measurementId) {
          if (alive) setPlace({ placeId, title: d.title, address: d.address || undefined });
          return;
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [api, measurementId, locale]);
  return place;
}

/** «7 дней» / «3 дня» / «1 день» по правилам множественного числа языка. */
export function useDays() {
  const t = useT();
  const locale = useLocale();
  return useCallback(
    (n: number) => {
      const cat = new Intl.PluralRules(locale === "uz" ? "uz" : "ru").select(n);
      const key = cat === "one" ? "one" : cat === "few" ? "few" : "many";
      return t(`measure.days.${key}`, { n });
    },
    [t, locale],
  );
}

/** Дата замера «2026-12-08» → «8 декабря» на языке интерфейса. */
export function useShortDate() {
  const locale = useLocale();
  return useCallback(
    (iso: string) => {
      const d = new Date(`${iso}T00:00:00`);
      if (Number.isNaN(d.getTime())) return iso;
      return d.toLocaleDateString(locale === "uz" ? "uz-Latn-UZ" : "ru-RU", { day: "numeric", month: "long" });
    },
    [locale],
  );
}
