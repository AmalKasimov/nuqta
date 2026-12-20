// Табы S11 (без "use client": читается и сервером страницы).
export const TABS = ["flow", "people", "cars", "time"] as const;
export type Tab = (typeof TABS)[number];
export const parseTab = (v: string | undefined): Tab => (TABS as readonly string[]).includes(v ?? "") ? (v as Tab) : "flow";
