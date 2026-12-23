"use client";
// Ручной счёт у двери: одна большая кнопка. Всё хранится на устройстве, камера и геолокация не включаются.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button, Input, formatInt, useLocale, useT } from "@nuqta/ui-kit";
import { ArrowRightIcon } from "@/components/icons";
import { routes } from "@/lib/app/routes";
import { TALLY_KEY, enter, entered, finish, mark, observedMs, parseTallies, people, perHour, resume, startTally, tick, toCsv, undo, upsert, windows, type Tally } from "@/lib/tally/tally";
import { Page, Panel } from "./Page";

const load = () => {
  try {
    return parseTallies(window.localStorage.getItem(TALLY_KEY));
  } catch {
    return [];
  }
};

export function CountScreen() {
  const t = useT();
  const locale = useLocale();
  const [list, setList] = useState<Tally[]>([]);
  const [place, setPlace] = useState("");
  const [door, setDoor] = useState(true);
  const [unsaved, setUnsaved] = useState(false);
  const live = useRef<Tally[]>([]);
  const active = list.find((x) => !x.done) ?? null;
  const n = (x: number) => formatInt(x, locale);

  const commit = (next: Tally) => {
    live.current = upsert(live.current, next);
    setList(live.current);
    try {
      window.localStorage.setItem(TALLY_KEY, JSON.stringify(live.current));
      setUnsaved(false);
    } catch {
      setUnsaved(true);
    }
  };
  const change = (f: (x: Tally, now: number) => Tally) => {
    const cur = live.current.find((x) => !x.done);
    if (cur) commit(f(cur, Date.now()));
  };

  // Вернулись к незаконченному счёту: перерыв в наблюдение не входит.
  useEffect(() => {
    live.current = load();
    setList(live.current);
    change(resume);
  }, []);

  const activeId = active?.id;
  useEffect(() => {
    if (!activeId) return;
    let lock: WakeLockSentinel | undefined;
    const awake = async () => {
      try {
        lock = await navigator.wakeLock?.request("screen");
      } catch {
        /* экран может погаснуть: перерыв учтёт visibilitychange */
      }
    };
    const onVisible = () => {
      change(document.hidden ? tick : resume);
      if (!document.hidden) void awake();
    };
    void awake();
    const timer = window.setInterval(() => !document.hidden && change(tick), 1000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release();
    };
  }, [activeId]);

  const tap = (k: number) => {
    change((x, now) => mark(x, now, k));
    navigator.vibrate?.(12);
  };
  const tapIn = () => {
    change(enter);
    navigator.vibrate?.(24);
  };
  const download = (x: Tally) => {
    const url = URL.createObjectURL(new Blob([toCsv(x)], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `count-${new Date(x.seen[0]![0]).toISOString().slice(0, 10)}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (active) {
    const sec = Math.floor(observedMs(active) / 1000);
    return (
      <Page title={t("platform.count.running")} lead={active.place || undefined}>
        <div className="mx-auto flex max-w-[520px] flex-col gap-3">
          <div className="flex items-end justify-between gap-4">
            <p className="text-[15px] text-ink-2">
              {t("platform.count.total")}
              <span data-testid="tally-total" className="block text-[48px] font-medium leading-none tracking-[-0.02em] text-ink">{n(people(active))}</span>
              {entered(active) > 0 && <span data-testid="tally-in" className="mt-1 block">{t("platform.count.inN", { n: n(entered(active)) })}</span>}
            </p>
            <p className="text-right text-[15px] tabular-nums text-ink-2">{t("platform.count.time")}<span className="block text-[22px] font-medium text-ink">{Math.floor(sec / 60)}:{String(sec % 60).padStart(2, "0")}</span></p>
          </div>
          <button type="button" onClick={() => tap(1)} className="h-[34dvh] min-h-[200px] touch-manipulation select-none rounded-card bg-accent text-[30px] font-medium text-on-accent transition-colors duration-150 active:bg-accent-press">
            {t("platform.count.one")}
          </button>
          {(active.door || entered(active) > 0) && <Button variant="dark" size="lg" fullWidth className="touch-manipulation" onClick={tapIn}>{t("platform.count.in")}</Button>}
          <div className="grid grid-cols-3 gap-3">
            <Button variant="secondary" size="lg" className="touch-manipulation" onClick={() => tap(2)}>+2</Button>
            <Button variant="secondary" size="lg" className="touch-manipulation" onClick={() => tap(3)}>+3</Button>
            <Button variant="ghost" size="lg" className="touch-manipulation" disabled={!active.marks.length} onClick={() => change(undo)}>{t("platform.count.undo")}</Button>
          </div>
          {unsaved && <p role="alert" className="text-[15px] text-danger">{t("platform.count.unsaved")}</p>}
          <Button variant="secondary" size="lg" fullWidth className="mt-3" onClick={() => change(finish)}>{t("platform.count.finish")}</Button>
        </div>
      </Page>
    );
  }

  return (
    <Page title={t("platform.count.title")} lead={t("platform.count.lead")}>
      <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
        <Panel>
          <Input label={t("platform.count.place")} placeholder={t("platform.count.placePh")} maxLength={120} autoComplete="off" value={place} onChange={(e) => setPlace(e.target.value)} />
          <label className="mt-3 flex min-h-11 items-center gap-3 text-[15px]">
            <input type="checkbox" checked={door} onChange={(e) => setDoor(e.target.checked)} className="size-5 shrink-0 accent-accent" />
            {t("platform.count.door")}
          </label>
          <Button size="lg" fullWidth className="mt-2" onClick={() => commit(startTally(crypto.randomUUID(), place, Date.now(), door))}>{t("platform.count.start")}</Button>
          <ul className="mt-5 flex list-disc flex-col gap-1.5 pl-5 text-[15px] leading-snug text-ink-2">
            {["rule1", "rule4", "rule2", "rule3"].map((k) => <li key={k}>{t(`platform.count.${k}`)}</li>)}
          </ul>
          <Link href={routes.diagnose()} className="mt-4 inline-flex items-center gap-1.5 text-[15px] font-medium text-accent-ink">
            {t("platform.diagnose.link")} <ArrowRightIcon width={17} height={17} />
          </Link>
        </Panel>
        <div className="flex min-w-0 flex-col gap-4">
          {list.map((x) => {
            const pace = perHour(x);
            return (
              <Panel key={x.id} title={x.place || t("platform.count.noPlace")}>
                <p className="text-[15px] leading-snug text-ink-2">{new Date(x.seen[0]![0]).toLocaleDateString(locale === "en" ? "en-GB" : "ru-RU")}. {pace === null ? t("platform.count.short", { n: n(people(x)) }) : t("platform.count.sum", { n: n(people(x)), h: n(pace) })}{entered(x) > 0 && ` ${t("platform.count.inN", { n: n(entered(x)) })}.`}</p>
                <table className="mt-3 w-full text-[15px]">
                  <thead><tr className="text-left text-[13px] text-ink-2"><th className="pb-1 font-normal">{t("platform.count.from")}</th><th className="pb-1 text-right font-normal">{t("platform.count.people")}</th><th className="pb-1 text-right font-normal">{t("platform.count.minutes")}</th></tr></thead>
                  <tbody className="divide-y divide-line tabular-nums">
                    {windows(x).map((w) => (
                      <tr key={w.ts}>
                        <td className="py-1.5">{new Date(w.ts).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}</td>
                        <td className="py-1.5 text-right font-medium">{n(w.people)}</td>
                        <td className="py-1.5 text-right text-ink-2">{Math.round(w.minutes)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Button variant="secondary" size="sm" className="mt-3" onClick={() => download(x)}>{t("platform.count.csv")}</Button>
              </Panel>
            );
          })}
        </div>
      </div>
    </Page>
  );
}
