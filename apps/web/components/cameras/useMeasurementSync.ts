"use client";
// Счёт с камеры на этой странице уходит в замер. Повтор безопасен (сервер заменяет окно), поэтому после перезагрузки шлём всё, что лежит на устройстве.
import { useEffect, useRef, useState } from "react";
import type { MeasurementDetail } from "@nuqta/contracts";
import { NuqtaApiError } from "@/lib/api";
import { useApi } from "@/lib/app/ApiProvider";
import { WINDOW_MS, type CamLog } from "@/lib/vision/log";
import { closedWindows } from "@/lib/vision/windows";
import { readLogs } from "./useRecognition";

const TICK_MS = 15_000;
const RETRY_MS = 60_000;
/** Счёт сохраняется раз в 10 с: сразу после конца окна в копии ещё нет последних проходов. */
const SETTLE_MS = 20_000;
const BATCH = 48;
const CAMERA_KEY = "nq_camid";

export type SyncState = {
  m: MeasurementDetail | null;
  /** Конец последнего принятого окна. */
  last: number | null;
  /** offline — повторим сами; остальные повтором не исправить. */
  problem: "offline" | "notFound" | "taken" | null;
};

/** Замер закрепляется за одной камерой: у этого устройства имя постоянное. */
function cameraId(): string {
  const fresh = `web-${crypto.randomUUID()}`;
  try {
    const old = window.localStorage.getItem(CAMERA_KEY);
    if (!old) window.localStorage.setItem(CAMERA_KEY, fresh);
    return old ?? fresh;
  } catch {
    return fresh;
  }
}

export function useMeasurementSync(id: string, logs: CamLog[], fps: number): SyncState {
  const api = useApi();
  const [state, setState] = useState<SyncState>({ m: null, last: null, problem: null });
  const live = useRef({ logs, fps });
  live.current = { logs, fps };

  useEffect(() => {
    let alive = true, busy = false, stopped = false, retryAt = 0, token: string | null = null, m: MeasurementDetail | null = null;
    const sent = new Set<string>();
    const camera = cameraId();
    const put = (p: Partial<SyncState>) => alive && setState((s) => ({ ...s, ...p }));

    const tick = async () => {
      if (busy || stopped || Date.now() < retryAt) return;
      busy = true;
      try {
        if (!m) put({ m: (m = await api.measurement(id)) });
        token ??= (await api.cameraToken(id)).token;
        // Место на устройстве кончилось — счёт есть только на странице, поэтому сначала берём его.
        const all = live.current.logs.length ? live.current.logs : readLogs();
        const ready = closedWindows(all, id, Date.now() - SETTLE_MS, live.current.fps).filter((w) => !sent.has(w.ts));
        for (let i = 0; i < ready.length && alive; i += BATCH) {
          const windows = ready.slice(i, i + BATCH);
          const ack = await api.sendCameraWindows(id, token, { cameraId: camera, demo: false, windows });
          for (const w of windows) sent.add(w.ts);
          if (ack.accepted) put({ last: Date.parse(windows[windows.length - 1]!.ts) + WINDOW_MS });
        }
        put({ problem: null });
      } catch (e) {
        const status = e instanceof NuqtaApiError ? e.status : 0;
        stopped = status === 404 || status === 400;
        if (status === 401) token = null;
        retryAt = Date.now() + RETRY_MS;
        put({ problem: status === 404 ? "notFound" : status === 400 ? "taken" : "offline" });
      } finally {
        busy = false;
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), TICK_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [api, id]);
  return state;
}
