"use client";
// «+» в поле ввода: геопозиция телефона (→ адрес из справочника OSM) и фото помещения (→ разбор Claude).
import { motion } from "motion/react";
import { press, useT } from "@nuqta/ui-kit";
import { CardEnter } from "@/components/motion";
import { CameraIcon, PinIcon } from "./icons";

export type AttachKind = "geo" | "photo";

export function AttachMenu({ onPick, busy }: { onPick: (k: AttachKind) => void; busy?: AttachKind | null }) {
  const t = useT();
  const rows: { k: AttachKind; title: string; sub: string; Icon: typeof PinIcon }[] = [
    { k: "geo", title: t("chat.attach.geo"), sub: t("chat.attach.geoSub"), Icon: PinIcon },
    { k: "photo", title: t("chat.attach.photo"), sub: t("chat.attach.photoSub"), Icon: CameraIcon },
  ];
  return (
    <ul data-block="attach" aria-label={t("chat.attach.label")} className="flex flex-col rounded-card bg-surface p-2 shadow-[0_10px_30px_-14px_var(--color-bar)]">
      {rows.map(({ k, title, sub, Icon }, i) => (
        <CardEnter key={k} index={i}>
          <li className={i ? "border-t border-line" : undefined}>
            <motion.button
              type="button"
              disabled={!!busy}
              onClick={() => onPick(k)}
              className="flex min-h-[68px] w-full items-center gap-3 rounded-row px-3 py-3 text-left transition-colors duration-150 hover:bg-accent-soft disabled:opacity-60"
              {...press}
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-pill bg-accent-soft text-accent">
                <Icon />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-[17px] font-bold leading-6">{busy === k ? t("chat.attach.wait") : title}</span>
                <span className="truncate text-[15px] leading-5 text-ink-2">{sub}</span>
              </span>
            </motion.button>
          </li>
        </CardEnter>
      ))}
    </ul>
  );
}

/** Сжать фото в браузере: длинная сторона до 1568 px, JPEG — меньше трафика, Claude видит столько же. */
export async function shrinkPhoto(file: File, maxSide = 1568): Promise<{ data: string; mediaType: "image/jpeg"; url: string }> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), "image/jpeg", 0.85));
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { data: btoa(bin), mediaType: "image/jpeg", url: URL.createObjectURL(blob) };
}

/** Геопозиция телефона одним промисом; отказ или таймаут — ошибка с кодом. */
export function currentPosition(): Promise<{ lat: number; lon: number }> {
  return new Promise((res, rej) => {
    if (!("geolocation" in navigator)) return rej(new Error("unsupported"));
    navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => rej(new Error(e.code === e.PERMISSION_DENIED ? "denied" : "unavailable")),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  });
}
