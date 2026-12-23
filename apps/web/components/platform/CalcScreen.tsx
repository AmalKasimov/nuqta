"use client";
// Калькулятор владельца: считает только введённые числа, наших оценок и медиан аренды здесь нет.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Button, Input, cx, formatInt, useLocale, useT, useToast } from "@nuqta/ui-kit";
import { ArrowRightIcon } from "@/components/icons";
import { routes } from "@/lib/app/routes";
import { CAUTION, breakeven, fromHash, toHash, toInput, type CalcForm, type CalcKey } from "@/lib/calc/breakeven";
import { Page, Panel } from "./Page";

const EMPTY: CalcForm = { check: "", costPct: "", taxPct: "", rent: "", staff: "", other: "", daysOpen: "30", passers: "", ownChecks: "", ownPassers: "" };
const MONEY: CalcKey[] = ["check", "costPct", "taxPct", "daysOpen", "rent", "staff", "other"];
const PEOPLE: CalcKey[] = ["passers", "ownChecks", "ownPassers"];
const REQUIRED: CalcKey[] = ["check", "costPct", "taxPct", "rent", "staff", "other", "daysOpen"];
const HINTED = new Set<CalcKey>(["costPct", "taxPct", "other", "passers", "ownChecks", "ownPassers"]);
const PLACEHOLDER: Partial<Record<CalcKey, string>> = { check: "35 000", costPct: "35", taxPct: "1", rent: "12 000 000", staff: "15 000 000", other: "3 000 000", passers: "1 500", ownChecks: "60", ownPassers: "2 000" };
const TONE = { holds: "bg-success-soft text-success-ink", thin: "bg-accent-soft text-accent-ink", fails: "bg-danger-soft text-danger" } as const;

export function CalcScreen() {
  const t = useT();
  const locale = useLocale();
  const toast = useToast();
  const [form, setForm] = useState<CalcForm>(EMPTY);
  useEffect(() => {
    const shared = fromHash(window.location.hash);
    if (shared) setForm(shared);
  }, []);
  const input = useMemo(() => toInput(form), [form]);
  const result = useMemo(() => breakeven(input), [input]);
  const n = (x: number) => formatInt(x, locale);
  const pct = (x: number) => `${(x * 100).toLocaleString(locale === "en" ? "en-US" : "ru-RU", { maximumFractionDigits: 1 })}%`;
  const filled = REQUIRED.every((k) => form[k].trim() !== "");
  const ownWrong = (input.ownChecks ?? 0) > 0 && (input.ownPassers ?? 0) > 0 && input.ownChecks! > input.ownPassers!;

  const field = (k: CalcKey) => (
    <Input
      key={k}
      label={t(`platform.calc.f.${k}`)}
      hint={HINTED.has(k) ? t(`platform.calc.h.${k}`) : undefined}
      error={k === "ownPassers" && ownWrong ? t("platform.calc.ownWrong") : undefined}
      placeholder={PLACEHOLDER[k]}
      inputMode="decimal"
      autoComplete="off"
      maxLength={14}
      value={form[k]}
      onChange={(e) => setForm({ ...form, [k]: e.target.value })}
    />
  );
  const share = async () => {
    const url = `${window.location.origin}${routes.calc()}${toHash(form)}`;
    try {
      if (navigator.share) await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        toast.show({ message: t("platform.calc.copied") });
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast.show({ message: t("platform.calc.copyFailed") });
    }
  };

  return (
    <Page title={t("platform.calc.title")} lead={t("platform.calc.lead")}>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-5">
        <div className="flex min-w-0 flex-col gap-4">
          <Panel title={t("platform.calc.money")}><div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">{MONEY.map(field)}</div></Panel>
          <Panel title={t("platform.calc.people")}>
            <p className="-mt-1 mb-4 max-w-[60ch] text-[15px] leading-snug text-ink-2">{t("platform.calc.peopleText")}</p>
            <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">{PEOPLE.map(field)}</div>
            <Link href={routes.count()} className="mt-4 inline-flex items-center gap-1.5 text-[15px] font-medium text-accent-ink">
              {t("platform.count.calcLink")} <ArrowRightIcon width={17} height={17} />
            </Link>
          </Panel>
        </div>
        <Panel className="lg:sticky lg:top-6">
          <div aria-live="polite">
            {!result ? (
              <p className="text-[15px] leading-snug text-ink-2">{t(filled ? "platform.calc.invalid" : "platform.calc.wait")}</p>
            ) : (
              <>
                <p className="text-[15px] text-ink-2">{t("platform.calc.need")}</p>
                <p data-testid="calc-need" className="mt-1 text-[48px] font-medium leading-none tracking-[-0.02em]">{n(result.checksPerDay)}</p>
                <dl className="mt-5 flex flex-col divide-y divide-line">
                  <Row k={t("platform.calc.perCheck")} v={t("platform.calc.som", { n: n(result.perCheck) })} />
                  {result.needShare !== null && <Row k={t("platform.calc.needShare")} v={pct(result.needShare)} />}
                  {result.own && <Row k={t("platform.calc.ownShare")} v={pct(result.own.share)} />}
                  {result.rentUp.map((r) => <Row key={r.x} k={t(r.x === 2 ? "platform.calc.up2" : "platform.calc.up15")} v={n(r.checksPerDay)} />)}
                </dl>
                {result.own && (
                  <div className={cx("mt-4 rounded-row p-4", TONE[result.own.verdict])}>
                    <p className="text-[17px] font-bold leading-snug">{t(`platform.calc.v.${result.own.verdict}`)}</p>
                    <p className="mt-2 text-[15px] leading-snug">{t("platform.calc.ownText", { expected: n(result.own.expected), cautious: n(result.own.cautious), caution: Math.round(CAUTION * 100) })}</p>
                    <p className="mt-2 text-[15px] leading-snug">{result.own.maxRent > 0 ? t("platform.calc.maxRent", { n: n(result.own.maxRent) }) : t("platform.calc.noRent")}</p>
                  </div>
                )}
                <Button variant="secondary" fullWidth className="mt-4" onClick={share}>{t("platform.calc.share")}</Button>
              </>
            )}
          </div>
          <p className="mt-4 text-[13px] leading-snug text-ink-2">{t("platform.calc.note")}</p>
          <Link href={routes.find({ mode: "address" })} className="mt-3 inline-flex items-center gap-1.5 text-[15px] font-medium text-accent-ink">
            {t("platform.calc.next")} <ArrowRightIcon width={17} height={17} />
          </Link>
        </Panel>
      </div>
    </Page>
  );
}

const Row = ({ k, v }: { k: ReactNode; v: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-4 py-2.5">
    <dt className="text-[15px] leading-snug text-ink-2">{k}</dt>
    <dd className="shrink-0 text-[16px] font-medium">{v}</dd>
  </div>
);
