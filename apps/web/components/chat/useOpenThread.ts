"use client";
import { useCallback } from "react";
import { useRouter } from "next/navigation";
import type { Format } from "@nuqta/contracts";
import { useApi } from "@/lib/app/ApiProvider";
import { routes } from "@/lib/app/routes";

/** Чат места: существующий тред этого места или новый (crypto.randomUUID), контекст уходит через query. format — если известен. */
export function useOpenThread() {
  const api = useApi();
  const router = useRouter();
  return useCallback(
    async (placeId: string, measurementId?: string, format?: Format) => {
      const found = await api.chatThreads().then(
        (r) => r.threads.find((x) => x.placeId === placeId && (!measurementId || x.measurementId === measurementId)),
        () => undefined,
      );
      const id = found?.threadId ?? crypto.randomUUID();
      router.push(routes.thread(id, { placeId, measurementId: measurementId ?? found?.measurementId, format: format ?? found?.format }));
    },
    [api, router],
  );
}
