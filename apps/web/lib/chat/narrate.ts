// Короткий текст бота по карточкам: шаблон, цифры только из карточек. Используется в демо-режиме
// и как замена ответу Claude, если в нём нашлась цифра, которой нет в результатах инструментов.
import type { Card, Lang } from "@nuqta/contracts";
import { fmtNum, t } from "./prompts/strings";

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
