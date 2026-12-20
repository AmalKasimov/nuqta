"use client";
import { useMemo } from "react";
import { useLocale, useT } from "@nuqta/ui-kit";
import { areaText, placeTitle, plainWords, uzApostrophe } from "./labels";

/** Заголовок и район места в одном написании на всех экранах. */
export function usePlaceLabels() {
  const t = useT();
  const locale = useLocale();
  return useMemo(
    () => ({
      title: (s: string) => placeTitle(s, locale, t),
      /** подписи факторов, меток и причин из API — без жаргона */
      plain: (s: string) => plainWords(locale === "uz" ? uzApostrophe(s) : s, t),
      area: (s?: string | null) => areaText(s, t, locale),
    }),
    [t, locale],
  );
}
