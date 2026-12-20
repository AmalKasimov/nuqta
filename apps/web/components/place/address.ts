"use client";
import { districtName } from "@nuqta/places";
import { useLocale, useT } from "@nuqta/ui-kit";

/** Полный адрес места: первая строка (адрес или ориентир из API) + «р-н X, Ташкент» по district из API. */
export function usePlaceAddress() {
  const t = useT();
  const locale = useLocale();
  return (p: { title: string; address?: string; district?: string }) => ({
    line1: p.address && p.address.trim() ? p.address : p.title,
    line2: p.district ? t("place.districtLine", { district: districtName(p.district, locale) }) : null,
  });
}
