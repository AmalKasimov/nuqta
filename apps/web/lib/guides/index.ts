// Статьи «перед открытием» (сервер). Тексты в messages/{ru,uz,en}/guides.json, числа из data/ и калькулятора подставляются здесь.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { RENT_DISTRICT_MIN_N, RENT_SNAPSHOT_FILE, districtName, type RentSnapshot, type RentStats } from "@nuqta/places";
import { findDataDir } from "@nuqta/places/node";
import ru from "@/messages/ru/guides.json";
import uz from "@/messages/uz/guides.json";
import en from "@/messages/en/guides.json";
import { breakeven, type CalcInput } from "@/lib/calc/breakeven";
import { routes } from "@/lib/app/routes";
import type { AppLocale } from "@/lib/i18n-locale";
import type { GuideSlug } from "./slugs";

export type SourceKey = keyof typeof ru.sources;
export type CtaKey = keyof typeof ru.cta;
export type GuideSection = { h: string; p?: string[]; list?: string[]; steps?: string[]; table?: "rent" | "calc" };
export type Guide = { title: string; short: string; description: string; answer: string; sections: GuideSection[]; faq: { q: string; a: string }[]; sources: SourceKey[]; cta: CtaKey };
type Content = Omit<typeof ru, "guides"> & { guides: Record<GuideSlug, Guide> };

const CONTENT = { ru, uz, en } as unknown as Record<AppLocale, Content>;

export const SOURCE_URLS: Record<SourceKey, string> = {
  law: "https://lex.uz/ru/docs/5511900",
  turnover: "https://gov.uz/ru/soliq/news/view/248290",
  ip: "https://gov.uz/ru/soliq/sections/view/50017",
  ijara: "https://buxgalter.uz/publish/doc/text175344_instrukciya_kak_zaregistrirovat_dogovor_arendy_na_e-ijara",
  premises: "https://buxgalter.uz/publish/doc/text193303_chto_uchityvat_pri_registracii_dogovora_arendy_s_fizlicom_v_e-ijara",
  olx: "https://www.olx.uz/nedvizhimost/kommercheskie-pomeshcheniya/arenda/tashkent/",
};
export const CTA_HREF: Record<CtaKey, string> = {
  find: routes.find(),
  address: routes.find({ mode: "address" }),
  count: routes.count(),
  calc: routes.calc(),
};

/** Условный пример для статьи об окупаемости; результат считает тот же калькулятор, что и на /calc. */
export const EXAMPLE: CalcInput = { check: 35_000, costPct: 35, taxPct: 1, rent: 8_500_000, staff: 9_000_000, other: 2_500_000, daysOpen: 30 };
const EXAMPLE_AREA_M2 = 60;

let snapshot: RentSnapshot | undefined;
function rentSnapshot(): RentSnapshot {
  snapshot ??= JSON.parse(readFileSync(resolve(findDataDir(), RENT_SNAPSHOT_FILE), "utf8")) as RentSnapshot;
  return snapshot;
}

export const num = (n: number, l: AppLocale) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, l === "en" ? "," : "\u00a0");
/** Ставка за м²: доли доллара читателю не нужны. */
const usd = (n: number) => String(Math.round(n));
export const fmtDate = (iso: string, l: AppLocale) =>
  l === "en"
    ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    : iso.split("-").reverse().join(".");

export type RentRow = { name: string; median: string; range: string; n: string };
export function rentTable(l: AppLocale): { rows: RentRow[]; city: RentRow; date: string; min: string } {
  const s = rentSnapshot();
  const row = (name: string, r: RentStats): RentRow => ({ name, median: usd(r.medianUsdM2), range: `${usd(r.p25)}–${usd(r.p75)}`, n: num(r.n, l) });
  const rows = Object.entries(s.districts)
    .filter(([, r]) => r.n >= RENT_DISTRICT_MIN_N)
    .sort((a, b) => b[1].medianUsdM2 - a[1].medianUsdM2)
    .map(([d, r]) => row(districtName(d, l), r));
  return { rows, city: row(CONTENT[l].ui.rent.city, s.city), date: fmtDate(s.snapshotDate, l), min: String(RENT_DISTRICT_MIN_N) };
}

export function exampleResult() {
  const r = breakeven(EXAMPLE);
  if (!r) throw new Error("guides: example does not break even");
  return r;
}

function vars(l: AppLocale): Record<string, string> {
  const { city, snapshotDate } = rentSnapshot();
  const r = exampleResult();
  return {
    cityMedian: usd(city.medianUsdM2), cityN: num(city.n, l), p25: usd(city.p25), p75: usd(city.p75),
    rent60: num(Math.round(city.medianUsdM2 * EXAMPLE_AREA_M2), l), rentDate: fmtDate(snapshotDate, l),
    need: num(r.checksPerDay, l), need15: num(r.rentUp[0]!.checksPerDay, l), need2: num(r.rentUp[1]!.checksPerDay, l),
    everyNth: num(Math.floor(1000 / r.checksPerDay), l),
  };
}

export const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k: string) => v[k] ?? m);
function fillDeep<T>(x: T, v: Record<string, string>): T {
  if (typeof x === "string") return fill(x, v) as T;
  if (Array.isArray(x)) return x.map((y) => fillDeep(y, v)) as T;
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, fillDeep(y, v)])) as T;
  return x;
}

export const guideUi = (l: AppLocale) => CONTENT[l].ui;
export const guideCta = (l: AppLocale, k: CtaKey) => CONTENT[l].cta[k];
export const guideSource = (l: AppLocale, k: SourceKey) => ({ title: fill(CONTENT[l].sources[k], vars(l)), url: SOURCE_URLS[k] });
export const getGuide = (l: AppLocale, slug: GuideSlug): Guide => fillDeep(CONTENT[l].guides[slug], vars(l));
