// Короткий текст бота по карточкам: шаблон, цифры только из карточек. Используется в демо-режиме
// и как замена ответу Claude, если в нём нашлась цифра, которой нет в результатах инструментов.
import type { Card, Format, Lang, PlaceDetail } from "@nuqta/contracts";
import { fmtNum, STRINGS, t } from "./prompts/strings";

function one(c: Card, lang: Lang): string | undefined {
  switch (c.type) {
    case "parsed": return t(lang, "parsedIntro");
    case "shortlist": {
      const top = c.places[0];
      return top ? t(lang, "shortlistIntro", { n: c.places.length, title: top.title, score: top.score }) : undefined;
    }
    case "place": return t(lang, "placeIntro", { title: c.place.title, score: c.place.score });
    case "measure_offer": return t(lang, "offerIntro");
    case "measure_result": {
      const base = t(lang, "resultIntro", { weekday: fmtNum(c.summary.passersWeekday.value) });
      return c.summary.demo ? `${base} ${t(lang, "resultDemo")}` : base;
    }
    case "passport": return t(lang, "passportIntro", { title: c.passport.title, area: c.passport.areaM2 });
    case "question": return t(lang, "questionIntro");
  }
}

export function narrate(cards: Card[], lang: Lang): string {
  const parts = cards.map((c) => one(c, lang)).filter((x): x is string => !!x);
  const text = (parts.length > 1 ? parts.filter((_, i) => cards[i]?.type !== "question") : parts).join(" ");
  return text || t(lang, "genericIntro");
}

/**
 * «Почему?» без модели: доводы из компонентов оценки места (два сильных, один слабый) и, если спросили про формат, —
 * под какой формат считаем. Цифры — только из компонентов (данные).
 */
export function whyText(d: PlaceDetail, lang: Lang, format?: Format, askedFormat = false, o: { measured?: boolean } = {}): string {
  const sorted = [...d.components].sort((a, b) => b.value - a.value);
  const of = lang === "uz" ? (v: number) => `100 dan ${v}` : lang === "en" ? (v: number) => `${v} of 100` : (v: number) => `${v} из 100`;
  const item = (c: PlaceDetail["components"][number]) => `${c.label.toLowerCase()}${lang === "en" ? ", " : " — "}${of(c.value)}`;
  const parts: string[] = [];
  if (askedFormat && format) parts.push(t(lang, "whyFormat", { format: STRINGS[lang].formats[format].toLowerCase() }));
  parts.push(`${d.title}: ${lang === "uz" ? "baho" : lang === "en" ? "score" : "оценка"} ${of(d.score)}.`);
  if (sorted.length) parts.push(t(lang, "whyPros", { pros: sorted.slice(0, 2).map(item).join(", ") }));
  // Риски — слабые компоненты оценки (ниже 50), до двух; нет таких — самый слабый (QA 20.12, M8: «главные риски из данных»).
  const low = sorted.slice(2).filter((c) => c.value < 50).reverse().slice(0, 2);
  const weak = low.length ? low : sorted.length > 2 ? [sorted.at(-1)!] : [];
  if (weak.length) parts.push(t(lang, "whyRisk", { risk: weak.map(item).join(", ") }));
  // Замер уже сделан — «проверьте замером» не к месту (QA 20.12).
  if (!o.measured) parts.push(t(lang, "whyNext"));
  return parts.join(" ");
}
