"use client";
// Подключение камеры к замеру: команда для установщика с ключом этого замера. Ключ запрашиваем только по нажатию.
import Link from "next/link";
import { useCallback, useState } from "react";
import type { MeasurementDetail } from "@nuqta/contracts";
import { Button, Card, useLocale, useT, useToast } from "@nuqta/ui-kit";
import { NuqtaApiError } from "@/lib/api";
import { useApi } from "@/lib/app/ApiProvider";
import { routes } from "@/lib/app/routes";

/** «23 декабря, 14:15» по Ташкенту: замер идёт там, где бы ни открыли страницу. */
export function useTashkentTime() {
  const locale = useLocale();
  return useCallback(
    (iso: string) =>
      new Date(iso).toLocaleString(locale === "uz" ? "uz-Latn-UZ" : locale === "en" ? "en-GB" : "ru-RU", { timeZone: "Asia/Tashkent", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }),
    [locale],
  );
}

export function CameraConnect({ m }: { m: MeasurementDetail }) {
  const t = useT();
  const api = useApi();
  const toast = useToast();
  const [command, setCommand] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const show = async () => {
    setBusy(true);
    try {
      const { token } = await api.cameraToken(m.measurementId);
      setCommand(
        `NUQTA_CAMERA_TOKEN=${token} python services/cv/count.py --stream "${t("measure.camera.source")}" --zones "${t("measure.camera.zones")}" --measurement ${m.measurementId} --sync ${window.location.origin}`,
      );
    } catch (e) {
      toast.show({ message: e instanceof NuqtaApiError ? e.message : t("measure.camera.error") });
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command!);
      toast.show({ message: t("measure.camera.copied") });
    } catch {
      toast.show({ message: t("measure.camera.copyError") });
    }
  };
  return (
    <Card data-block="ms-camera">
      <h2 className="text-[17px] font-bold leading-6">{t("measure.camera.hereTitle")}</h2>
      <p className="mt-1 text-[14px] leading-snug text-ink-2">{t("measure.camera.hereText")}</p>
      <Link href={routes.cameras(m.measurementId)} className="mb-6 mt-3 inline-flex h-11 items-center rounded-pill bg-ink px-5 text-[15px] font-medium text-bg">{t("measure.camera.hereGo")}</Link>
      <h2 className="text-[17px] font-bold leading-6">{t("measure.camera.title")}</h2>
      <p className="mt-1 text-[14px] leading-snug text-ink-2">{t("measure.camera.text")}</p>
      {command ? (
        <>
          <code className="mt-3 block select-all break-all rounded-xl bg-sunken p-3 text-[13px] leading-snug">{command}</code>
          <p className="mt-2 text-[13px] leading-snug text-ink-2">{t("measure.camera.secret")}</p>
          <Button variant="secondary" size="md" className="mt-3" onClick={copy}>{t("measure.camera.copy")}</Button>
        </>
      ) : (
        <Button variant="secondary" size="md" className="mt-3" loading={busy} onClick={show}>{t("measure.camera.get")}</Button>
      )}
    </Card>
  );
}
