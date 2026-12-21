"use client";
// «Мои места»: чаты мест, свои проверки адреса и замеры; оценка — свежая под формат строки (components/sidebar/rows.ts).
import { useCallback, useEffect, useState } from "react";
import type { PlaceDetail } from "@nuqta/contracts";
import { useLocale } from "@nuqta/ui-kit";
import { buildRows, detailKey, rowTargets, type PlaceRow } from "@/components/sidebar/rows";
import { useApi } from "@/lib/app/ApiProvider";
import { loadChecks } from "@/lib/app/checks";

export type MyPlaces = { state: "loading" } | { state: "error" } | { state: "ready"; rows: PlaceRow[] };

export function useMyPlaces(): MyPlaces & { retry: () => void } {
  const api = useApi();
  const locale = useLocale();
  const [data, setData] = useState<MyPlaces>({ state: "loading" });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let alive = true;
    setData({ state: "loading" });
    (async () => {
      const [{ threads }, { items: measurements }] = await Promise.all([api.chatThreads(), api.measurements()]);
      const checks = loadChecks();
      const details = new Map<string, PlaceDetail | null>(
        await Promise.all(rowTargets({ threads, checks, measurements }).map(async (x) => [detailKey(x.placeId, x.format), await api.place(x.placeId, x.format).catch(() => null)] as const)),
      );
      if (alive) setData({ state: "ready", rows: buildRows({ threads, checks, measurements, details }) });
    })().catch(() => alive && setData({ state: "error" }));
    return () => {
      alive = false;
    };
  }, [api, locale, nonce]);
  return { ...data, retry: useCallback(() => setNonce((n) => n + 1), []) };
}
