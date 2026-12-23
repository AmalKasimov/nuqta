// Разделы платформы: один список для сайдбара (десктоп) и нижних вкладок (телефон).
export type NavKey = "home" | "find" | "map" | "cameras" | "my" | "landlord" | "chat";

const SECTION: [RegExp, NavKey][] = [
  [/^\/$/, "home"],
  [/^\/(find|places|calc|count|diagnose)(\/|$)/, "find"],
  [/^\/map$/, "map"],
  [/^\/cameras$/, "cameras"],
  [/^\/(my|measurements|order|t)(\/|$)/, "my"],
  [/^\/passports\//, "landlord"],
  [/^\/chat$/, "chat"],
];
export const activeKey = (path: string): NavKey | null => SECTION.find(([re]) => re.test(path))?.[1] ?? null;

/** Низ экрана занят полем ввода, шторкой или закреплённой кнопкой — вкладки прячем. */
export const showTabs = (path: string) => !/^\/(chat$|t\/|order\/|passports\/|places$)/.test(path);
