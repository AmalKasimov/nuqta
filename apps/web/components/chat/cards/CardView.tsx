"use client";
import type { Card } from "@nuqta/contracts";
import { QuestionCard } from "./QuestionCard";
import { ShortlistCard } from "./ShortlistCard";
import { PlaceCard } from "./PlaceCard";
import { MeasureOfferCard } from "./MeasureOfferCard";
import { MeasureResultCard } from "./MeasureResultCard";
import { PassportCard } from "./PassportCard";
import { ParsedCard } from "./ParsedCard";
import { BusinessProfileCard } from "./BusinessProfileCard";

/** Карточка по type (docs/08 §1). */
export function CardView({ card, active, botText, showStop }: { card: Card; active: boolean; botText: string; showStop: boolean }) {
  switch (card.type) {
    case "question":
      return <QuestionCard card={card} active={active} showHeading={botText.trim() !== card.text.trim()} showStop={showStop} />;
    case "shortlist":
      return <ShortlistCard card={card} />;
    case "place":
      return <PlaceCard card={card} />;
    case "measure_offer":
      return <MeasureOfferCard card={card} />;
    case "measure_result":
      return <MeasureResultCard card={card} />;
    case "passport":
      return <PassportCard card={card} />;
    case "parsed":
      return <ParsedCard card={card} />;
    case "business_profile":
      return <BusinessProfileCard card={card} />;
    default:
      return null; // неизвестный тип (новее клиента) — не показываем
  }
}
