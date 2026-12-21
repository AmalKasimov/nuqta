// Форматирование значений из API для экранов места/замера/паспорта. Числа не придумываются — только отображение.
import type { Fact } from "@nuqta/contracts";
import type { Locale } from "@nuqta/ui-kit";
// прямой путь к чистому модулю: без React, чтобы хелперы тестировались в node
import { NBSP, formatInt } from "@nuqta/ui-kit/src/format";

const intlLocale = (l: Locale) => (l === "uz" ? "uz-Latn" : l === "en" ? "en-GB" : "ru-RU");

// В ICU браузеров и Node у uz нет названий месяцев: Intl даёт «2026 M12 20» (QA 20.12). Узбекские даты собираем сами.
const UZ_MONTHS = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"] as const;
const EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;
const RU_MONTHS_GEN = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"] as const;

/** «20 декабря» / «20-dekabr» (без года). Даты из API — календарные, без часового пояса. */
export function formatDayMonth(iso: string, locale: Locale): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const day = Number(m[3]), mon = Number(m[2]) - 1;
  if (mon < 0 || mon > 11) return iso;
  if (locale === "en") return `${day}${NBSP}${EN_MONTHS[mon]}`;
  return locale === "uz" ? `${day}-${UZ_MONTHS[mon]}` : `${day}${NBSP}${RU_MONTHS_GEN[mon]}`;
}

/** Число факта: целые — с разделителем тысяч, дробные — с запятой (до 2 знаков). */
export function formatNumber(n: number, locale: Locale): string {
  if (Number.isInteger(n)) return formatInt(n, locale);
  return new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: 2 }).format(n);
}

/** «≈12 330 чел.», «48 %» → «48%», «2,53 млн сум/мес», «18–19». */
export function formatFactValue(f: Pick<Fact, "value" | "unit" | "approx">, locale: Locale): string {
  const v = typeof f.value === "number" ? formatNumber(f.value, locale) : f.value;
  const unit = f.unit ? (f.unit === "%" ? "%" : `${NBSP}${f.unit}`) : "";
  return `${f.approx ? "≈" : ""}${v}${unit}`;
}

/** Цена-факт: «$249» если единица $, иначе как обычный факт. */
export function formatPrice(f: Fact, locale: Locale): string {
  if (f.unit === "$" && typeof f.value === "number") return `$${formatNumber(f.value, locale)}`;
  return formatFactValue(f, locale);
}

/** asOf источника: «2026-12-16» → «16 декабря 2026», «2026-12» → «декабрь 2026», «2026» остаётся годом. */
export function formatAsOf(asOf: string, locale: Locale): string {
  const d = parseIsoDate(asOf);
  if (d) return formatLongDate(asOf, locale);
  const ym = /^(\d{4})-(\d{2})$/.exec(asOf);
  if (ym && locale === "uz") return `${UZ_MONTHS[Number(ym[2]) - 1] ?? ym[2]} ${ym[1]}`;
  if (ym) return new Intl.DateTimeFormat(intlLocale(locale), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(Number(ym[1]), Number(ym[2]) - 1, 1)));
  return asOf;
}

/** «2027-01-01» → «1 января 2027 г.» / «1-yanvar 2027-yil». */
export function formatLongDate(iso: string, locale: Locale): string {
  const d = parseIsoDate(iso);
  if (!d) return iso;
  if (locale === "uz") return `${formatDayMonth(iso, locale)} ${d.getUTCFullYear()}-yil`;
  return new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);
}

/** «вчера», «2 дня назад» относительно now (даты без времени). */
export function formatRelativeDay(iso: string, locale: Locale, now = new Date()): string {
  const d = parseIsoDate(iso);
  if (!d) return iso;
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((d.getTime() - today) / 86_400_000);
  return new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: "auto" }).format(days, "day");
}

function parseIsoDate(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

/** Локальная дата в формате API (YYYY-MM-DD), без сдвига по UTC. */
export function toIsoDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Варианты старта замера: завтра, послезавтра, ближайший понедельник после завтра (считаются от сегодня). */
export function startDateOptions(now = new Date()): { key: "tomorrow" | "dayAfter" | "monday"; date: string }[] {
  const at = (days: number) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
    return d;
  };
  const tomorrow = at(1);
  const dayAfter = at(2);
  // ближайший понедельник строго позже послезавтра
  let k = 3;
  while (at(k).getDay() !== 1) k++;
  return [
    { key: "tomorrow", date: toIsoDay(tomorrow) },
    { key: "dayAfter", date: toIsoDay(dayAfter) },
    { key: "monday", date: toIsoDay(at(k)) },
  ];
}

/** Короткая подпись источника для плотных строк: имя до запятой/скобки и год. «SIAT, зарплата МСБ» + «2025» → «SIAT · 2025». */
export function shortSource(name: string, asOf: string): string {
  const head = name.split(/[,(]/)[0]!.trim() || name;
  const year = /^(\d{4})/.exec(asOf)?.[1] ?? asOf;
  return `${head} · ${year}`;
}
