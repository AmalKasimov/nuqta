"use client";
// Загрузка замера и места, к которому он относится. Только useApi() (docs/08).
import { useCallback, useEffect, useRef, useState } from "react";
import type { MeasurementDetail } from "@nuqta/contracts";
import { useLocale, useT } from "@nuqta/ui-kit";
import { NuqtaApiError } from "@/lib/api";
import { useApi } from "@/lib/app/ApiProvider";
import { formatDayMonth } from "@/components/place/format";

export type Load<T> = { state: "loading" } | { state: "error"; message: string; notFound: boolean } | { state: "ready"; data: T };

export function useMeasurement(id: string) {
  const api = useApi();
  const locale = useLocale();
  const t = useT();
  const [res, setRes] = useState<Load<MeasurementDetail>>({ state: "loading" });
  const [nonce, setNonce] = useState(0);
  const shown = useRef(false);
  useEffect(() => {
    shown.current = false;
  }, [api, id, locale]);
  useEffect(() => {
    let alive = true;
    api.measurement(id).then(
      (data) => {
        if (!alive) return;
        shown.current = true;
        setRes({ state: "ready", data });
      },
      (e: unknown) => {
        if (!alive) return;
        // Фоновое обновление не удалось — оставляем то, что уже на экране.
        if (shown.current) return;
        const notFound = e instanceof NuqtaApiError && e.status === 404;
        setRes({ state: "error", notFound, message: notFound ? t("measure.notFound") : e instanceof NuqtaApiError ? e.message : t("measure.error") });
      },
    );
    return () => {
      alive = false;
    };
    // locale: язык ответа API (подписи фактов)
  }, [api, id, locale, nonce, t]);
  // Замер идёт — цифры прибавляются каждые 15 минут: тихо обновляем раз в минуту, пока вкладка на экране.
  const waiting = res.state === "ready" && res.data.status !== "done";
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") setNonce((n) => n + 1);
    }, 60_000);
    return () => clearInterval(timer);
  }, [waiting]);
  const retry = useCallback(() => {
    setRes({ state: "loading" });
    setNonce((n) => n + 1);
  }, []);
  const replace = useCallback((data: MeasurementDetail) => setRes({ state: "ready", data }), []);
  return { res, retry, replace };
}

export type MeasurementPlace = { placeId: string; title: string; areaLine: string };

/** Место замера по MeasurementDetail.placeId (GET /api/places/:id). Нет placeId или ошибка — null. */
export function useMeasurementPlace(placeId: string | undefined): MeasurementPlace | null {
  const api = useApi();
  const locale = useLocale();
  const [place, setPlace] = useState<MeasurementPlace | null>(null);
  useEffect(() => {
    if (!placeId) return setPlace(null);
    let alive = true;
    api.place(placeId).then(
      (d) => alive && setPlace({ placeId, title: d.title, areaLine: d.areaLine }),
      () => alive && setPlace(null),
    );
    return () => {
      alive = false;
    };
  }, [api, placeId, locale]);
  return place;
}

/** «7 дней» / «3 дня» / «1 день» по правилам множественного числа языка. */
export function useDays() {
  const t = useT();
  const locale = useLocale();
  return useCallback(
    (n: number) => {
      const cat = new Intl.PluralRules(locale).select(n);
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
      return formatDayMonth(iso, locale);
    },
    [locale],
  );
}
