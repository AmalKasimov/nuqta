"use client";
// Разбор двух точек одного владельца. Считает только введённые числа, ничего не отправляет.
import { useMemo, useState } from "react";
import Link from "next/link";
import { Input, cx, formatInt, useLocale, useT } from "@nuqta/ui-kit";
import { ArrowRightIcon } from "@/components/icons";
import { routes } from "@/lib/app/routes";
import { parseNum } from "@/lib/calc/breakeven";
import { diagnose, gap, type Outlet } from "@/lib/diagnose/diagnose";
import { common, compare, readTables, spans, total, type Kind, type Table } from "@/lib/diagnose/tables";
import { where, worth } from "@/lib/diagnose/worth";
import { DiagnoseReport } from "./DiagnoseReport";
import { Page, Panel } from "./Page";

const FIELDS = ["passers", "entered", "checks"] as const;
const CHECK = ["camera", "hand"] as const;
const DOOR = ["doorCamera", "doorHand"] as const;
type Form = Record<(typeof FIELDS)[number] | (typeof CHECK)[number] | (typeof DOOR)[number], string>;
const EMPTY: Form = { passers: "", entered: "", checks: "", camera: "", hand: "", doorCamera: "", doorHand: "" };
const PLACEHOLDER: Record<"weak" | "other", Form> = {
  weak: { passers: "3 000", entered: "90", checks: "60", camera: "270", hand: "300", doorCamera: "11", doorHand: "12" },
  other: { passers: "3 200", entered: "190", checks: "125", camera: "250", hand: "310", doorCamera: "18", doorHand: "20" },
};
const num = (s: string) => parseNum(s) ?? NaN;
const toOutlet = (f: Form, byCamera: boolean): Outlet => ({
  byCamera,
  passers: num(f.passers), entered: num(f.entered), checks: num(f.checks),
  check: CHECK.some((k) => f[k].trim() !== "") ? { camera: num(f.camera), hand: num(f.hand) } : undefined,
  door: DOOR.some((k) => f[k].trim() !== "") ? { camera: num(f.doorCamera), hand: num(f.doorHand) } : undefined,
});

/** Два числа из кассы до всякого замера. */
function Worth() {
  const t = useT();
  const [v, setV] = useState({ weak: "", other: "" });
  const [seen, setSeen] = useState({ weak: "", other: "" });
  const answer = v.weak.trim() && v.other.trim() ? (worth(num(v.weak), num(v.other)) ?? "bad") : null;
  const place = answer && answer !== "bad" && seen.weak.trim() && seen.other.trim() ? (where([num(v.weak), num(v.other)], [num(seen.weak), num(seen.other)]) ?? "bad") : null;
  return (
    <Panel title={t("platform.diagnose.worth.title")} className="mb-4 lg:mb-5">
      <p className="max-w-[60ch] text-[15px] leading-snug text-ink-2">{t("platform.diagnose.worth.lead")}</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:max-w-[640px]">
        {(["weak", "other"] as const).map((k) => (
          <Input key={k} label={t(`platform.diagnose.${k}`)} placeholder={k === "weak" ? "1 400" : "3 100"} inputMode="numeric" autoComplete="off" maxLength={9} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
        ))}
      </div>
      <p aria-live="polite" data-testid="worth" className="mt-4 max-w-[60ch] text-[15px] font-medium leading-snug empty:hidden">{answer && t(`platform.diagnose.worth.${answer}`)}</p>
      {(answer === "yes" || answer === "maybe") && (
        <div className="mt-5 border-t border-line pt-5">
          <h3 className="text-[16px] font-medium">{t("platform.diagnose.self.title")}</h3>
          <p className="mt-1 max-w-[60ch] text-[15px] leading-snug text-ink-2">{t("platform.diagnose.self.lead")}</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:max-w-[640px]">
            {(["weak", "other"] as const).map((k) => (
              <Input key={k} label={t(`platform.diagnose.self.${k}`)} placeholder={k === "weak" ? "310" : "640"} inputMode="numeric" autoComplete="off" maxLength={9} value={seen[k]} onChange={(e) => setSeen({ ...seen, [k]: e.target.value })} />
            ))}
          </div>
          <p aria-live="polite" data-testid="where" className="mt-4 max-w-[60ch] text-[15px] font-medium leading-snug empty:hidden">{place && t(place === "bad" ? "platform.diagnose.worth.bad" : `platform.diagnose.self.${place}`)}</p>
          <Link href={routes.count()} className="mt-3 inline-flex items-center gap-1.5 text-[15px] font-medium text-accent-ink">
            {t("platform.count.calcLink")} <ArrowRightIcon width={17} height={17} />
          </Link>
        </div>
      )}
    </Panel>
  );
}

type Tables = Partial<Record<Kind, Table>>;
type Side = "weak" | "other";
/** Что из таблиц камер идёт в расчёт: общие полные отрезки, а пока таблица одна — её полные отрезки. */
function watched({ weak: { camera: a }, other: { camera: b } }: Record<Side, Tables>): Partial<Record<Side, Table>> {
  if (a && b) {
    const c = common(a, b);
    return { weak: c.a, other: c.b };
  }
  return { ...(a && { weak: common(a, a).a }), ...(b && { other: common(b, b).b }) };
}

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
    const now = { ...tables, [side]: { ...tables[side], [kind]: read } };
    setTables(now);
    const next = { ...forms };
    if (kind === "camera") {
      // Новая таблица меняет общие часы, поэтому числа обновляются у обеих точек, а чеки за прежние часы стираются.
      const was = watched(tables), is = watched(now);
      for (const s of ["weak", "other"] as const) {
        const x = is[s];
        if (!x) continue;
        const sum = total(x), same = JSON.stringify(was[s] && spans(was[s])) === JSON.stringify(spans(x));
        next[s] = { ...next[s], passers: x.rows.length ? String(sum.people) : "", entered: x.rows.length ? String(sum.entered) : "", ...(!same && { checks: "" }) };
      }
    }
    const { camera, hand } = now[side];
    if (camera && hand) {
      const c = compare(camera, hand);
      const door = c.windows ? c.entered : null;
      next[side] = { ...next[side], camera: c.windows ? String(c.camera) : "", hand: c.windows ? String(c.hand) : "", doorCamera: door ? String(door.camera) : "", doorHand: door ? String(door.hand) : "" };
    }
    setForms(next);
  };
  const hoursOf = (x: Table) => {
    const time = (ts: number) => new Date(ts).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    const day = (ts: number) => new Date(ts).toLocaleDateString(locale === "en" ? "en-GB" : "ru-RU", { day: "2-digit", month: "2-digit" });
    return spans(x).map(([from, to]) => `${day(from)} ${time(from)}–${time(to)}`).join(", ");
  };
  const files = (side: Side, kind: Kind) => {
    const { camera, hand } = tables[side];
    const used = kind === "camera" ? watched(tables)[side] : undefined;
    const hours = used && hoursOf(used);
    const c = kind === "hand" && hand && camera ? compare(camera, hand) : null;
    return (
      <div className="flex flex-col gap-2">
        <FileButton label={t(`platform.diagnose.file.${kind}`)} onFiles={load(side, kind)} />
        {wrong?.side === side && wrong.kind === kind && <p role="alert" className="text-[14px] leading-snug text-danger">{t(`platform.diagnose.file.${wrong.code}`)}</p>}
        {used && <p data-testid={`hours-${side}`} className="text-[14px] leading-snug text-ink-2">{hours ? t("platform.diagnose.file.hours", { hours }) : t("platform.diagnose.file.noCommon")}</p>}
        {kind === "hand" && hand && !camera && <p className="text-[14px] leading-snug text-ink-2">{t("platform.diagnose.file.needCamera")}</p>}
        {c && <p className="text-[14px] leading-snug text-ink-2">{c.windows ? t("platform.diagnose.file.matched", { n: c.windows }) : t("platform.diagnose.file.noMatch")}</p>}
      </div>
    );
  };
  const filled = [forms.weak, forms.other].every((f) => FIELDS.every((k) => f[k].trim() !== ""));
  const [weak, other] = useMemo(() => [toOutlet(forms.weak, !!tables.weak.camera), toOutlet(forms.other, !!tables.other.camera)], [forms, tables]);
  const result = useMemo(() => (filled ? diagnose(weak, other) : null), [filled, weak, other]);
  const both = tables.weak.camera && tables.other.camera ? watched(tables).weak : undefined;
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
                  {[...CHECK, ...DOOR].map((k) => input(side, k))}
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
                  <p className="text-[17px] font-bold leading-snug">{result.unchecked ? t(`platform.diagnose.v.${result.buysLess ? "buysLess" : "unchecked"}`) : t(`platform.diagnose.v.${result.loss ?? "none"}`)}</p>
                  <p className="mt-2 text-[15px] leading-snug">{result.unchecked ? t("platform.diagnose.do.unchecked", { step: t(`platform.diagnose.s.${result.unchecked}`) }) : t(`platform.diagnose.do.${result.loss ?? "none"}`)}</p>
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
                        {[s.weak, s.other].map((x, i) => <td key={i} className={cx("py-2 pl-3 text-right font-medium", i === 0 && s.behind && "text-danger")}>{s.step === "passers" ? formatInt(x, locale) : x > 1 ? "—" : pct(x)}</td>)}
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
      {result && typeof result === "object" && <DiagnoseReport diagnosis={result} weak={weak} other={other} size={size} hours={both ? hoursOf(both) : ""} />}
    </Page>
  );
}
