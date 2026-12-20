// Показ значений из API: Fact → «≈12 330 чел.», «$249», «14 %». Сами числа не меняем, только формат.
import { formatInt, NBSP } from "@nuqta/ui-kit";
import type { Fact } from "@nuqta/contracts";

export function factValue(f: Pick<Fact, "value" | "unit" | "approx">): string {
  const v = typeof f.value === "number" ? formatInt(f.value) : f.value;
  const approx = f.approx ? "≈" : "";
  if (!f.unit) return approx + v;
  if (f.unit === "$") return `${approx}$${v}`;
  if (f.unit === "%") return `${approx}${v}${NBSP}%`;
  return `${approx}${v}${NBSP}${f.unit}`;
}

/** Канонический район API → подпись из словаря (без словаря — как пришло). */
export function districtLabel(t: (k: string) => string, d?: string | null): string {
  if (!d) return "";
  const key = `chat.district.${d}`;
  const s = t(key);
  return s === key ? d : s;
}

/** Полная строка адреса: улица (если есть), район, город — как отдаёт API + подписи из словаря. */
export function fullAddress(t: (k: string) => string, address?: string | null, district?: string | null): string {
  return [address, districtLabel(t, district), t("chat.city")].filter(Boolean).join(", ");
}
