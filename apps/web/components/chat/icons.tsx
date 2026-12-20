import type { SVGProps } from "react";
// Иконки чата: форматы бизнеса (чипсы вопроса) и факты карточки места. Линия 1.75, currentColor.
const base = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.75, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
type P = SVGProps<SVGSVGElement>;
export const CupIcon = (p: P) => (
  <svg {...base} {...p}>
    <path d="M4 10h13v4a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-4ZM17 11h1.5a2.5 2.5 0 0 1 0 5H17M8 3.5v3M11 3.5v3M14 3.5v3" />
  </svg>
);
export const BurgerIcon = (p: P) => (
  <svg {...base} {...p}>
    <path d="M4 11a8 6 0 0 1 16 0H4ZM3.5 14.5h17M5 18h14a1 1 0 0 0 1-1v-.5H4v.5a1 1 0 0 0 1 1Z" />
  </svg>
);
export const StoreIcon = (p: P) => (
  <svg {...base} {...p}>
    <path d="M4 9 5.5 4h13L20 9M4 9v10h16V9M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M10 19v-5h4v5" />
  </svg>
);
export const PharmacyIcon = (p: P) => (
  <svg {...base} {...p}>
    <rect x="4" y="4" width="16" height="16" rx="4" />
    <path d="M12 8.5v7M8.5 12h7" />
  </svg>
);
export const ScissorsIcon = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="6.5" cy="17.5" r="2.5" />
    <circle cx="17.5" cy="17.5" r="2.5" />
    <path d="M8.3 15.7 17 4M15.7 15.7 7 4" />
  </svg>
);
export const DotsIcon = (p: P) => (
  <svg {...base} strokeWidth={2.6} {...p}>
    <path d="M6 12h.01M12 12h.01M18 12h.01" />
  </svg>
);
export const PeopleIcon = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.2a3 3 0 0 1 0 5.6M17.5 14a5 5 0 0 1 3 5" />
  </svg>
);
export const CardMoneyIcon = (p: P) => (
  <svg {...base} {...p}>
    <rect x="3" y="6" width="18" height="12" rx="2.5" />
    <path d="M3 10h18" />
  </svg>
);
export const CameraIcon = (p: P) => (
  <svg {...base} {...p}>
    <path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2L8 5h8l1.5 2h2A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-9Z" />
    <circle cx="12" cy="13" r="3.5" />
  </svg>
);
export const KeyIcon = (p: P) => (
  <svg {...base} {...p}>
    <circle cx="8" cy="15" r="4" />
    <path d="m11 12 8-8M16 7l2 2M14 9l2 2" />
  </svg>
);
export const PinIcon = (p: P) => (
  <svg {...base} {...p}>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
    <circle cx="12" cy="10" r="2.3" />
  </svg>
);
export const CheckIcon = (p: P) => (
  <svg {...base} strokeWidth={2.25} {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);
export const ChevronIcon = (p: P) => (
  <svg {...base} {...p}>
    <path d="m9 6 6 6-6 6" />
  </svg>
);

/** Иконка варианта ответа: формат бизнеса по value (или option.icon). */
export function optionIcon(slot: string, value: string, icon?: string) {
  const k = icon ?? (slot === "format" ? value : "");
  switch (k) {
    case "coffee":
      return <CupIcon />;
    case "lavash":
      return <BurgerIcon />;
    case "minimarket":
      return <StoreIcon />;
    case "pharmacy":
      return <PharmacyIcon />;
    case "other":
      return <DotsIcon />;
    default:
      return null;
  }
}

/** Иконка факта по источнику (источник — из API, иконка — только картинка). */
export function factIcon(sourceId: string) {
  if (/dasymetric|siat|population/.test(sourceId)) return <PeopleIcon />;
  if (/atm|bank|cbu/.test(sourceId)) return <CardMoneyIcon />;
  if (/camera|mvd/.test(sourceId)) return <CameraIcon />;
  if (/olx|rent/.test(sourceId)) return <KeyIcon />;
  if (/overture|places/.test(sourceId)) return <CupIcon />;
  return <PinIcon />;
}
