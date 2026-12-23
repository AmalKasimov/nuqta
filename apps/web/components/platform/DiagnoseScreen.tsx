"use client";
// Разбор двух точек одного владельца. Считает только введённые числа, ничего не отправляет.
import { useMemo, useState } from "react";
import Link from "next/link";
import { Input, cx, formatInt, useLocale, useT } from "@nuqta/ui-kit";
import { ArrowRightIcon } from "@/components/icons";
import { routes } from "@/lib/app/routes";
import { parseNum } from "@/lib/calc/breakeven";
import { diagnose, gap, type Outlet } from "@/lib/diagnose/diagnose";
import { compare, readTables, total, type Kind, type Table } from "@/lib/diagnose/tables";
import { worth } from "@/lib/diagnose/worth";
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

/** Два числа из кассы до всякого замера. */
function Worth() {
  const t = useT();
  const [v, setV] = useState({ weak: "", other: "" });
  const answer = v.weak.trim() && v.other.trim() ? (worth(num(v.weak), num(v.other)) ?? "bad") : null;
  return (
    <Panel title={t("platform.diagnose.worth.title")} className="mb-4 lg:mb-5">
      <p className="max-w-[60ch] text-[15px] leading-snug text-ink-2">{t("platform.diagnose.worth.lead")}</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:max-w-[640px]">
        {(["weak", "other"] as const).map((k) => (
          <Input key={k} label={t(`platform.diagnose.${k}`)} placeholder={k === "weak" ? "1 400" : "3 100"} inputMode="numeric" autoComplete="off" maxLength={9} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
        ))}
      </div>
      <p aria-live="polite" data-testid="worth" className="mt-4 max-w-[60ch] text-[15px] font-medium leading-snug empty:hidden">{answer && t(`platform.diagnose.worth.${answer}`)}</p>
    </Panel>
  );
}

type Tables = Partial<Record<Kind, Table>>;
type Side = "weak" | "other";

function FileButton({ label, onFiles }: { label: string; onFiles: (texts: string[]) => void }) {
  return (
    <label className="inline-flex h-11 cursor-pointer items-center self-start rounded-full border border-line bg-surface px-4 text-[15px] font-medium focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
      {label}
      <input
        type="file"
        multiple
        accept=".csv,text/csv"
        className="sr-only"
        onChange={async (e) => {
          const box = e.currentTarget;
          const texts = await Promise.all([...(box.files ?? [])].map((f) => f.text()));
          box.value = "";
          if (texts.length) onFiles(texts);
        }}
      />
    </label>
  );
}

export function DiagnoseScreen() {
  const t = useT();
  const locale = useLocale();
  const [forms, setForms] = useState({ weak: EMPTY, other: EMPTY });
  const [tables, setTables] = useState<Record<Side, Tables>>({ weak: {}, other: {} });
  const [wrong, setWrong] = useState<{ side: Side; kind: Kind; code: string } | null>(null);
  const load = (side: Side, kind: Kind) => (texts: string[]) => {
    const read = readTables(texts, kind);
    if (typeof read === "string") return setWrong({ side, kind, code: read });
    setWrong(null);
    const now = { ...tables[side], [kind]: read };
    setTables({ ...tables, [side]: now });
    const next = { ...forms[side] };
    if (kind === "camera") {
      const sum = total(read);
      next.passers = String(sum.people);
      next.entered = String(sum.entered);
    }
    if (now.camera && now.hand) {
      const c = compare(now.camera, now.hand);
      next.camera = c.windows ? String(c.camera) : "";
      next.hand = c.windows ? String(c.hand) : "";
    }
    setForms({ ...forms, [side]: next });
  };
  const files = (side: Side, kind: Kind) => {
    const { camera, hand } = tables[side];
    const minutes = kind === "camera" && camera ? Math.round(total(camera).minutes) : null;
    const c = kind === "hand" && hand && camera ? compare(camera, hand) : null;
    return (
      <div className="flex flex-col gap-2">
        <FileButton label={t(`platform.diagnose.file.${kind}`)} onFiles={load(side, kind)} />
        {wrong?.side === side && wrong.kind === kind && <p role="alert" className="text-[14px] leading-snug text-danger">{t(`platform.diagnose.file.${wrong.code}`)}</p>}
        {minutes !== null && <p className="text-[14px] leading-snug text-ink-2">{t("platform.diagnose.file.watched", { h: Math.floor(minutes / 60), m: minutes % 60 })}</p>}
        {kind === "hand" && hand && !camera && <p className="text-[14px] leading-snug text-ink-2">{t("platform.diagnose.file.needCamera")}</p>}
        {c && <p className="text-[14px] leading-snug text-ink-2">{c.windows ? t("platform.diagnose.file.matched", { n: c.windows }) : t("platform.diagnose.file.noMatch")}{c.entered && c.windows > 0 && ` ${t("platform.diagnose.file.door", { c: c.entered.camera, h: c.entered.hand })}`}</p>}
      </div>
    );
  };
  const filled = [forms.weak, forms.other].every((f) => FIELDS.every((k) => f[k].trim() !== ""));
  const result = useMemo(() => (filled ? diagnose(toOutlet(forms.weak), toOutlet(forms.other)) : null), [filled, forms]);
  const size = result && typeof result === "object" ? gap(result, num(forms.weak.checks)) : null;
  const input = (side: "weak" | "other", k: keyof Form) => (
    <Input key={k} label={t(`platform.diagnose.f.${k}`)} placeholder={PLACEHOLDER[side][k]} inputMode="numeric" autoComplete="off" maxLength={9} value={forms[side][k]} onChange={(e) => setForms({ ...forms, [side]: { ...forms[side], [k]: e.target.value } })} />
  );
  const pct = (x: number) => `${(x * 100).toLocaleString(locale === "en" ? "en-US" : "ru-RU", { maximumFractionDigits: 1 })}%`;

  return (
    <Page title={t("platform.diagnose.title")} lead={t("platform.diagnose.lead")}>
      <Worth />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-5">
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          {(["weak", "other"] as const).map((side) => (
            <Panel key={side} title={t(`platform.diagnose.${side}`)}>
              <div className="flex flex-col gap-4">
                {FIELDS.map((k) => input(side, k))}
                {files(side, "camera")}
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
                  {files(side, "hand")}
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
                  {size && <p data-testid="gap" className="mt-2 text-[15px] leading-snug">{t("platform.diagnose.gap", { now: formatInt(num(forms.weak.checks), locale), a: formatInt(size.from, locale), b: formatInt(size.to, locale) })}</p>}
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
