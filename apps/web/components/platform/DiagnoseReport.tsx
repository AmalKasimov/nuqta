"use client";
// Отчёт на одну страницу: видно на экране, в печать и PDF уходит только он (правила в globals.css).
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Input, cx, formatInt, useLocale, useT } from "@nuqta/ui-kit";
import type { Diagnosis, Outlet } from "@/lib/diagnose/diagnose";
import { PLAN_STEPS, report, type Cell, type Report } from "@/lib/diagnose/report";
import { Panel } from "./Page";

type Names = { weak: string; other: string; when: string };
type Props = { diagnosis: Diagnosis; weak: Outlet; other: Outlet; size: { from: number; to: number } | null; hours: string };

export function DiagnoseReport({ diagnosis, weak, other, size, hours }: Props) {
  const t = useT();
  const [names, setNames] = useState<Names>({ weak: "", other: "", when: "" });
  const [body, setBody] = useState<HTMLElement | null>(null);
  useEffect(() => setBody(document.body), []);
  const set = (k: keyof Names) => (e: { target: { value: string } }) => setNames({ ...names, [k]: e.target.value });
  const sheet = <Sheet r={report(diagnosis, weak, other)} d={diagnosis} size={size} checks={weak.checks} names={{ weak: names.weak.trim(), other: names.other.trim(), when: names.when.trim() || hours }} />;
  return (
    <Panel title={t("platform.diagnose.report.title")} className="mt-4 lg:mt-5">
      <p className="max-w-[60ch] text-[15px] leading-snug text-ink-2">{t("platform.diagnose.report.lead")}</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <Input label={t("platform.diagnose.report.weakName")} placeholder={t("platform.diagnose.report.weakHint")} autoComplete="off" maxLength={60} value={names.weak} onChange={set("weak")} />
        <Input label={t("platform.diagnose.report.otherName")} placeholder={t("platform.diagnose.report.otherHint")} autoComplete="off" maxLength={60} value={names.other} onChange={set("other")} />
        <Input label={t("platform.diagnose.report.when")} placeholder={hours || t("platform.diagnose.report.whenHint")} autoComplete="off" maxLength={90} value={names.when} onChange={set("when")} />
      </div>
      <Button className="mt-4" onClick={() => window.print()}>{t("platform.diagnose.report.save")}</Button>
      <div data-testid="report" className="mt-5 rounded-row border border-line p-4 lg:p-8">{sheet}</div>
      {body && createPortal(<div className="nq-print">{sheet}</div>, body)}
    </Panel>
  );
}

function Sheet({ r, d, size, checks, names }: { r: Report; d: Diagnosis; size: Props["size"]; checks: number; names: Names }) {
  const t = useT();
  const locale = useLocale();
  const k = (s: string, v?: Record<string, string | number>) => t(`platform.diagnose.${s}`, v);
  const int = (x: number) => formatInt(x, locale);
  const pct = (x: number) => `${(x * 100).toLocaleString(locale === "en" ? "en-US" : "ru-RU", { maximumFractionDigits: 1 })}%`;
  const cell = (c: Cell, step: string) => (step === "passers" ? int(c.people) : `${c.value > 1 ? "—" : pct(c.value)} (${int(c.people)})`);
  const verdict = d.unchecked ? (d.buysLess ? "buysLess" : "unchecked") : (d.loss ?? "none");
  const h = "mt-5 text-[17px] font-bold";
  const found = (s: string, [a, b]: NonNullable<Report["passers"]>) => k(`report.${s}`, { a: int(a.camera), b: int(a.hand), c: int(b.camera), d: int(b.hand) });
  return (
    <article className="max-w-[720px] text-[15px] leading-snug">
      <h2 className="text-[24px] font-medium">{k("report.heading", { name: names.weak || k("weak") })}</h2>
      <p className="mt-1 text-ink-2">{k("report.versus", { name: names.other || k("other") })}{names.when && ` ${names.when}.`}</p>
      <h3 className={h}>{k("report.answer")}</h3>
      <p className="mt-1.5"><b className="font-bold">{k(`v.${verdict}`)}.</b> {d.unchecked ? k("do.unchecked", { step: k(`s.${d.unchecked}`) }) : k(`do.${verdict}`)}</p>
      <h3 className={h}>{k("report.counted")}</h3>
      <table className="mt-1.5 w-full tabular-nums">
        <thead>
          <tr className="text-left text-[13px] text-ink-2">
            <th className="pb-1 font-normal">{k("step")}</th>
            <th className="pb-1 pl-3 font-normal">{k("weakShort")}</th>
            <th className="pb-1 pl-3 font-normal">{k("otherShort")}</th>
            <th className="pb-1 pl-3 font-normal">{k("report.result")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line border-y border-line">
          {r.rows.map((x) => (
            <tr key={x.step} className="align-top">
              <td className="py-2">{k(`s.${x.step}`)}</td>
              <td className="py-2 pl-3">{cell(x.weak, x.step)}</td>
              <td className="py-2 pl-3">{cell(x.other, x.step)}</td>
              <td className={cx("py-2 pl-3", x.mark === "lags" && "font-bold text-danger")}>{k(`report.mark.${x.mark}`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {size && <p className="mt-3">{k("gap", { now: int(checks), a: int(size.from), b: int(size.to) })}</p>}
      <h3 className={h}>{k("report.todo")}</h3>
      <ol className="mt-1.5 flex list-decimal flex-col gap-1.5 pl-5">
        {Array.from({ length: PLAN_STEPS[r.plan] }, (_, i) => <li key={i}>{k(`report.plan.${r.plan}.${i + 1}`)}</li>)}
      </ol>
      <h3 className={h}>{k("report.trust")}</h3>
      <ul className="mt-1.5 flex list-disc flex-col gap-1.5 pl-5">
        <li>{r.passers ? found("checked", r.passers) : k("report.byHand")}</li>
        {r.door && <li>{found("checkedDoor", r.door)}</li>}
        <li>{k("report.onlyBig")}</li>
        <li>{k("report.noCause")}</li>
      </ul>
    </article>
  );
}
