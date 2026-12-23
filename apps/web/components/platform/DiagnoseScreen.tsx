"use client";
// Разбор двух точек одного владельца. Считает только введённые числа, ничего не отправляет.
import { useMemo, useState } from "react";
import Link from "next/link";
import { Input, cx, formatInt, useLocale, useT } from "@nuqta/ui-kit";
import { ArrowRightIcon } from "@/components/icons";
import { routes } from "@/lib/app/routes";
import { parseNum } from "@/lib/calc/breakeven";
import { diagnose, type Outlet } from "@/lib/diagnose/diagnose";
import { Page, Panel } from "./Page";

const FIELDS = ["passers", "entered", "checks"] as const;
const CHECK = ["camera", "hand"] as const;
type Form = Record<(typeof FIELDS)[number] | (typeof CHECK)[number], string>;
const EMPTY: Form = { passers: "", entered: "", checks: "", camera: "", hand: "" };
const PLACEHOLDER: Record<"weak" | "other", Form> = {
  weak: { passers: "3 000", entered: "90", checks: "60", camera: "270", hand: "300" },
  other: { passers: "3 200", entered: "190", checks: "125", camera: "250", hand: "310" },
};
const num = (s: string) => parseNum(s) ?? NaN;
const toOutlet = (f: Form): Outlet => ({
  passers: num(f.passers), entered: num(f.entered), checks: num(f.checks),
  check: CHECK.some((k) => f[k].trim() !== "") ? { camera: num(f.camera), hand: num(f.hand) } : undefined,
});

export function DiagnoseScreen() {
  const t = useT();
  const locale = useLocale();
  const [forms, setForms] = useState({ weak: EMPTY, other: EMPTY });
  const filled = [forms.weak, forms.other].every((f) => FIELDS.every((k) => f[k].trim() !== ""));
  const result = useMemo(() => (filled ? diagnose(toOutlet(forms.weak), toOutlet(forms.other)) : null), [filled, forms]);
  const input = (side: "weak" | "other", k: keyof Form) => (
    <Input key={k} label={t(`platform.diagnose.f.${k}`)} placeholder={PLACEHOLDER[side][k]} inputMode="numeric" autoComplete="off" maxLength={9} value={forms[side][k]} onChange={(e) => setForms({ ...forms, [side]: { ...forms[side], [k]: e.target.value } })} />
  );
  const pct = (x: number) => `${(x * 100).toLocaleString(locale === "en" ? "en-US" : "ru-RU", { maximumFractionDigits: 1 })}%`;

  return (
    <Page title={t("platform.diagnose.title")} lead={t("platform.diagnose.lead")}>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-5">
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          {(["weak", "other"] as const).map((side) => (
            <Panel key={side} title={t(`platform.diagnose.${side}`)}>
              <div className="flex flex-col gap-4">
                {FIELDS.map((k) => input(side, k))}
              </div>
            </Panel>
          ))}
          <Panel title={t("platform.diagnose.checkTitle")} className="sm:col-span-2">
            <p className="max-w-[60ch] text-[15px] leading-snug text-ink-2">{t("platform.diagnose.checkLead")}</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {(["weak", "other"] as const).map((side) => (
                <fieldset key={side} className="flex min-w-0 flex-col gap-4">
                  <legend className="mb-3 text-[15px] font-medium">{t(`platform.diagnose.${side}`)}</legend>
                  {CHECK.map((k) => input(side, k))}
                </fieldset>
              ))}
            </div>
          </Panel>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[15px] leading-snug text-ink-2 sm:col-span-2">
            {["rule1", "rule2", "rule3"].map((k) => <li key={k}>{t(`platform.diagnose.${k}`)}</li>)}
          </ul>
        </div>
        <Panel className="lg:sticky lg:top-6">
          <div aria-live="polite">
            {result === null || typeof result === "string" ? (
              <p className="text-[15px] leading-snug text-ink-2">{t(`platform.diagnose.${result ?? "wait"}`)}</p>
            ) : (
              <>
                <div data-testid="diagnosis" className={cx("rounded-row p-4", result.loss ? "bg-danger-soft text-danger" : "bg-accent-soft text-accent-ink")}>
                  <p className="text-[17px] font-bold leading-snug">{t(`platform.diagnose.v.${result.loss ?? "none"}`)}</p>
                  <p className="mt-2 text-[15px] leading-snug">{t(`platform.diagnose.do.${result.loss ?? "none"}`)}</p>
                </div>
                <table className="mt-4 w-full text-[15px]">
                  <thead>
                    <tr className="text-left text-[13px] text-ink-2">
                      <th className="pb-1 font-normal">{t("platform.diagnose.step")}</th>
                      <th className="pb-1 pl-3 text-right font-normal">{t("platform.diagnose.weakShort")}</th>
                      <th className="pb-1 pl-3 text-right font-normal">{t("platform.diagnose.otherShort")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line tabular-nums">
                    {result.steps.map((s) => (
                      <tr key={s.step}>
                        <td className="py-2 leading-snug">{t(`platform.diagnose.s.${s.step}`)}</td>
                        {[s.weak, s.other].map((x, i) => <td key={i} className={cx("py-2 pl-3 text-right font-medium", i === 0 && s.behind && "text-danger")}>{s.step === "passers" ? formatInt(x, locale) : pct(x)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
          <p className="mt-4 text-[13px] leading-snug text-ink-2">{t("platform.diagnose.note")}</p>
          <Link href={routes.count()} className="mt-3 inline-flex items-center gap-1.5 text-[15px] font-medium text-accent-ink">
            {t("platform.count.calcLink")} <ArrowRightIcon width={17} height={17} />
          </Link>
        </Panel>
      </div>
    </Page>
  );
}
