"use client";
// Просмотр источника: кадр с рамками слева, счёт и настройки справа (на телефоне — под кадром).
import { useEffect, useRef, useState } from "react";
import type { Quality } from "@/lib/vision/engine";
import { Button, IconButton, SegmentedControl, Spinner, cx, useLocale, useT } from "@nuqta/ui-kit";
import { PauseIcon, PlayIcon } from "@/components/icons";
import { LineChart } from "@/components/measure/LineChart";
import { Panel } from "@/components/platform/Page";
import { AGE_CLIENT } from "@/lib/flags";
import { DEFAULT_LINE, DOOR_LINE } from "@/lib/vision/counter";
import { lineDoubt } from "@/lib/vision/doubt";
import { logCsv, logRows, type CamLog } from "@/lib/vision/log";
import type { Group } from "@/lib/vision/types";
import { CountLine } from "./CountLine";
import { MeasurementSync } from "./MeasurementSync";
import { clock, flow, type Source } from "./source";
import { useRecognition, type Recognition } from "./useRecognition";

export function Viewer({ source, measurementId, onDevice }: { source: Source; measurementId?: string; onDevice: (deviceId: string) => void }) {
  const t = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const r = useRecognition(source, canvas, video, measurementId);
  const on = r.phase.state === "on";
  const isFile = source.kind === "file";
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-5">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="overflow-hidden rounded-[22px] bg-ink">
          {/* Высота кадра ограничена экраном: вертикальное видео не уезжает за край. */}
          <div className="relative mx-auto" style={{ aspectRatio: r.ratio, maxWidth: `calc(max(340px, 100dvh - 300px) * ${r.ratio})` }}>
            <canvas ref={canvas} role="img" aria-label={t("platform.cam.stage")} className={cx("absolute inset-0 size-full transition-opacity duration-200", on ? "opacity-100" : "opacity-0")} />
            <video ref={video} muted playsInline preload="auto" aria-hidden="true" tabIndex={-1} className="pointer-events-none absolute left-0 top-0 size-px opacity-0" />
            {on && <CountLine line={r.line} ratio={r.ratio} label={t(r.line.door ? "platform.cam.doorIn" : "platform.cam.in")} onChange={r.setLine} />}
            {on && r.line.door && <CountLine both line={r.passLine} ratio={r.ratio} label={t("platform.cam.passed")} onChange={r.setPassLine} />}
            {on && (
              <span className="pointer-events-none absolute left-3 top-3 inline-flex h-8 items-center gap-2 rounded-pill bg-surface px-3 text-[14px] font-medium">
                <span aria-hidden="true" className={cx("size-2 rounded-full", isFile ? "bg-ink-3" : "bg-accent")} />
                {t(isFile ? "platform.cam.record" : "platform.cam.live")}
              </span>
            )}
            {r.phase.state === "loading" && (
              <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-[15px] text-bg">
                <Spinner />
                {t(r.phase.again ? "platform.cam.reconnecting" : source.kind === "link" ? "platform.cam.connecting" : r.loaded === 100 ? "platform.cam.starting" : "platform.cam.loading")}
                {r.loaded !== null && r.loaded < 100 && (
                  <div className="flex w-full max-w-[240px] flex-col gap-2" aria-live="off">
                    <div role="progressbar" aria-label={t("platform.cam.loadingLabel")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={r.loaded} className="h-1.5 overflow-hidden rounded-pill bg-bg/25">
                      <div className="h-full origin-left rounded-pill bg-bg transition-transform duration-300" style={{ transform: `scaleX(${r.loaded / 100})` }} />
                    </div>
                    <span className="tabular-nums">{r.loaded}%</span>
                  </div>
                )}
              </div>
            )}
            {r.phase.state === "error" && (
              <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-bg">
                <p className="max-w-[40ch] text-[16px] leading-snug">{t(`platform.cam.err.${r.phase.code}`)}</p>
                <Button variant="secondary" size="sm" onClick={r.retry}>{t("ui.retry")}</Button>
              </div>
            )}
          </div>
        </div>
        {isFile && on && <Player video={video} />}
        <p className="px-1 text-[14px] leading-snug text-ink-2">
          {on && r.stats.fps > 0 && <span className="tabular-nums">{t("platform.cam.fps", { n: r.stats.fps < 10 ? r.stats.fps.toFixed(1) : Math.round(r.stats.fps) })}. </span>}
          {t("platform.cam.privacy")}
        </p>
      </div>
      <aside className="flex min-w-0 flex-col gap-4">
        <Counts r={r} />
        {r.carState !== "off" && <Cars r={r} />}
        {r.ageState !== "off" && <Ages r={r} />}
        {r.isLiveSource && measurementId && <MeasurementSync id={measurementId} r={r} />}
        {r.isLiveSource && r.logs.length > 0 && <Quarters r={r} />}
        <Flow r={r} isFile={isFile} isDevice={source.kind === "device"} />
        <Settings r={r} source={source} onDevice={onDevice} />
      </aside>
    </div>
  );
}

function Player({ video }: { video: React.RefObject<HTMLVideoElement | null> }) {
  const t = useT();
  const [s, set] = useState({ t: 0, d: 0, paused: true });
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const read = () => set({ t: v.currentTime, d: Number.isFinite(v.duration) ? v.duration : 0, paused: v.paused });
    const names = ["timeupdate", "play", "pause", "seeked", "durationchange", "ended"];
    names.forEach((n) => v.addEventListener(n, read));
    read();
    return () => names.forEach((n) => v.removeEventListener(n, read));
  }, [video]);
  const toggle = () => {
    const v = video.current!;
    if (v.paused) void v.play().catch(() => undefined);
    else v.pause();
  };
  return (
    <div className="flex items-center gap-3">
      <IconButton variant="dark" icon={s.paused ? <PlayIcon width={20} height={20} /> : <PauseIcon width={20} height={20} />} label={t(s.paused ? "platform.cam.play" : "platform.cam.pause")} onClick={toggle} />
      <input
        type="range"
        min={0}
        max={s.d || 1}
        step={0.1}
        value={s.t}
        aria-label={t("platform.cam.seek")}
        aria-valuetext={clock(s.t)}
        onChange={(e) => {
          video.current!.currentTime = Number(e.target.value);
        }}
        className="h-11 min-w-0 flex-1 accent-accent"
      />
      <span className="text-[14px] tabular-nums text-ink-2">{clock(s.t)} / {clock(s.d)}</span>
    </div>
  );
}

const DOT: Record<Group, string> = { person: "bg-accent", vehicle: "bg-vehicle" };

function Counts({ r }: { r: Recognition }) {
  const t = useT();
  const { tally, passed, now, repeats, parties } = r.stats;
  const door = !!r.line.door;
  const doubt = door ? lineDoubt(tally, passed) : null;
  return (
    <Panel title={t("platform.cam.count")}>
      <SegmentedControl
        ariaLabel={t("platform.cam.where")}
        items={[{ value: "street", label: t("platform.cam.street") }, { value: "door", label: t("platform.cam.door") }]}
        value={door ? "door" : "street"}
        onChange={(v) => (v === "door") !== door && r.setLine(v === "door" ? DOOR_LINE : DEFAULT_LINE)}
        className="mb-4"
      />
      {door && <p className="mb-4 text-[14px] leading-snug text-ink-2">{t("platform.cam.doorHint")}</p>}
      <dl className="grid grid-cols-2 gap-4">
        {(door ? (["person"] as const) : (["person", "vehicle"] as const)).map((g) => (
          <div key={g} data-count={g}>
            <dt className="flex items-center gap-2 text-[15px] text-ink-2">
              <span aria-hidden="true" className={cx("size-2.5 rounded-full", DOT[g])} />
              {t(door ? "platform.cam.doorIn" : g === "person" ? "platform.cam.people" : "platform.cam.vehicles")}
            </dt>
            <dd>
              <span className="block text-[44px] font-medium leading-[1.1] tracking-[-0.02em] tabular-nums">{door ? tally[g].in : tally[g].in + tally[g].out}</span>
              {!door && <span className="block text-[14px] tabular-nums text-ink-2">{t("platform.cam.in")} {tally[g].in}</span>}
              <span className="block text-[14px] tabular-nums text-ink-2">{t(door ? "platform.cam.doorOut" : "platform.cam.out")} {tally[g].out}</span>
            </dd>
          </div>
        ))}
        {door && (
          <div data-count="passed">
            <dt className="text-[15px] text-ink-2">{t("platform.cam.passed")}</dt>
            <dd className="text-[44px] font-medium leading-[1.1] tracking-[-0.02em] tabular-nums">{passed}</dd>
          </div>
        )}
      </dl>
      <div role="status">
        {doubt && (
          <div className="mt-4 rounded-xl bg-sunken p-3 text-[15px] leading-snug">
            {t(`platform.cam.doubt.${doubt}`, { n: passed })}
            {doubt === "reversed" && (
              <button type="button" onClick={() => r.setLine({ ...r.line, a: r.line.b, b: r.line.a })} className="mt-1 block h-11 font-medium text-accent-ink">{t("platform.cam.doubt.flip")}</button>
            )}
          </div>
        )}
      </div>
      {parties.groups > 0 && <p className="mt-3 text-[14px] leading-snug tabular-nums text-ink-2">{t("platform.cam.parties", { n: parties.groups, m: parties.people })}</p>}
      {repeats > 0 && <p className="mt-3 text-[14px] leading-snug tabular-nums text-ink-2">{t("platform.cam.repeats", { n: repeats })}</p>}
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3 text-[15px]">
        <span className="tabular-nums">{t("platform.cam.now")}: <b className="font-medium">{now.person + now.vehicle}</b></span>
        <button type="button" onClick={r.reset} className="h-9 font-medium text-accent-ink">{t("platform.cam.reset")}</button>
      </div>
    </Panel>
  );
}

const TOP = 6;
/** Кто проехал, по маркам. Неузнанных называем вслух: иначе доли марок выглядят точнее, чем есть. */
function Cars({ r }: { r: Recognition }) {
  const t = useT();
  const [all, setAll] = useState(false);
  const { total, known } = r.stats.cars;
  const unknown = total - known.reduce((a, x) => a + x.n, 0);
  return (
    <Panel title={t("platform.cam.cars")}>
      {r.carState !== "on" && <p role="status" className="mb-2 text-[15px] leading-snug text-ink-2">{t(r.carState === "failed" ? "platform.cam.carsFailed" : "platform.cam.carsLoading")}</p>}
      {r.carState === "on" && !total && <p className="text-[15px] leading-snug text-ink-2">{t("platform.cam.carsNone")}</p>}
      {known.length > 0 && (
        <ul data-cars className="divide-y divide-line text-[15px]">
          {known.slice(0, all ? undefined : TOP).map((x) => (
            <li key={x.name} className="flex items-baseline gap-3 py-2">
              <span className="min-w-0 flex-1">{x.name}</span>
              <span className="font-medium tabular-nums">{x.n}</span>
            </li>
          ))}
        </ul>
      )}
      {!all && known.length > TOP && <button type="button" onClick={() => setAll(true)} className="block h-11 text-[15px] font-medium text-accent-ink">{t("platform.cam.carsAll", { n: known.length })}</button>}
      {unknown > 0 && <p className="mt-2 text-[14px] leading-snug tabular-nums text-ink-2">{t("platform.cam.carsUnknown", { n: unknown, m: total })}</p>}
    </Panel>
  );
}

/** Грубый возраст прошедших. Неузнанных тоже называем вслух. */
function Ages({ r }: { r: Recognition }) {
  const t = useT();
  const { total, known } = r.stats.ages;
  const unknown = total - known.reduce((a, x) => a + x.n, 0);
  return (
    <Panel title={t("platform.cam.ages")}>
      {r.ageState !== "on" && <p role="status" className="mb-2 text-[15px] leading-snug text-ink-2">{t(r.ageState === "failed" ? "platform.cam.agesFailed" : "platform.cam.agesLoading")}</p>}
      {r.ageState === "on" && !total && <p className="text-[15px] leading-snug text-ink-2">{t("platform.cam.agesNone")}</p>}
      {known.length > 0 && (
        <ul data-ages className="divide-y divide-line text-[15px]">
          {known.map((x) => (
            <li key={x.age} className="flex items-baseline gap-3 py-2">
              <span className="min-w-0 flex-1 tabular-nums">{t("measure.ageBand", { band: x.age.replace("-", "–") })}</span>
              <span className="font-medium tabular-nums">{x.n}</span>
            </li>
          ))}
        </ul>
      )}
      {unknown > 0 && <p className="mt-2 text-[14px] leading-snug tabular-nums text-ink-2">{t("platform.cam.agesUnknown", { n: unknown, m: total })}</p>}
    </Panel>
  );
}

function download(log: CamLog) {
  const url = URL.createObjectURL(new Blob([logCsv(log)], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `camera-${new Date(log.start).toISOString().slice(0, 16).replace(":", "-")}.csv`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Таблица по 15 минут для сверки с ручным счётом. Прошлые счёты остаются, пока их не вытеснят новые. */
function Quarters({ r }: { r: Recognition }) {
  const t = useT();
  const locale = useLocale();
  // Первую минуту новый счёт ещё не таблица: показываем только прошлые.
  const log = r.logs.find((x) => x.id === r.logId);
  const older = r.logs.filter((x) => x.id !== r.logId);
  const time = (ts: number) => new Date(ts).toLocaleTimeString(locale === "en" ? "en-GB" : "ru-RU", { hour: "2-digit", minute: "2-digit" });
  const day = (ts: number) => new Date(ts).toLocaleDateString(locale === "en" ? "en-GB" : "ru-RU", { day: "2-digit", month: "2-digit" });
  return (
    <Panel title={t("platform.cam.quarters")}>
      {log ? <>
      <table className="w-full text-[15px] tabular-nums">
        <thead>
          <tr className="text-[13px] text-ink-2">
            <th className="pb-1 text-left font-normal">{t("platform.cam.from")}</th>
            <th className="pb-1 text-right font-normal">{t("platform.cam.passed")}</th>
            {log.door && <th className="pb-1 text-right font-normal">{t("platform.cam.doorIn")}</th>}
            <th className="pb-1 text-right font-normal">{t("platform.cam.minutes")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {logRows(log).slice(-6).map((w) => (
            <tr key={w.ts}>
              <td className="py-2">{time(w.ts)}</td>
              <td className="py-2 text-right">{w.people}</td>
              {log.door && <td className="py-2 text-right">{w.entered}</td>}
              <td className="py-2 text-right">{Math.round(w.minutes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {r.unsaved && <p role="alert" className="mt-3 text-[14px] leading-snug text-danger">{t("platform.cam.unsaved")}</p>}
      <Button variant="secondary" fullWidth className="mt-4" onClick={() => download(log)}>{t("platform.cam.csv")}</Button>
      </> : <p className="text-[15px] leading-snug text-ink-2">{t("platform.cam.soon")}</p>}
      {older.length > 0 && (
        <>
          <h3 className="mb-1 mt-5 text-[15px] font-medium">{t("platform.cam.older")}</h3>
          <ul className="flex flex-wrap gap-x-4 text-[15px]">
            {older.map((x) => (
              <li key={x.id}>
                <button type="button" onClick={() => download(x)} className="h-11 font-medium text-accent-ink">{day(x.start)}, {time(x.start)}</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

function Flow({ r, isFile, isDevice }: { r: Recognition; isFile: boolean; isDevice: boolean }) {
  const t = useT();
  const { events, from, t: now } = r.stats;
  // Запись — время ролика; живая камера — сколько прошло с начала счёта.
  const at = (x: number) => clock(isFile ? x : Math.max(0, x - from));
  if (!events.length)
    return (
      <Panel title={t("platform.cam.events")}>
        <p className="text-[15px] leading-snug text-ink-2">{t("platform.cam.noEvents")}</p>
        {isDevice && r.quality !== "top" && <p className="mt-2 text-[15px] leading-snug text-ink-2">{t("platform.cam.placeHint")}</p>}
      </Panel>
    );
  const f = flow(events, from, now);
  return (
    <Panel title={t("platform.cam.flow")}>
      <LineChart
        height={110}
        ariaLabel={t("platform.cam.flowAria")}
        series={[{ values: f.vehicle, tone: "muted", label: t("platform.cam.vehicles") }, { values: f.person, tone: "accent", label: t("platform.cam.people") }]}
        xLabels={[{ index: 0, text: at(from) }, { index: f.person.length - 1, text: at(now) }]}
      />
      <h3 className="mb-1 mt-5 text-[15px] font-medium">{t("platform.cam.events")}</h3>
      <ul className="divide-y divide-line text-[15px]">
        {events.slice(-5).reverse().map((e) => (
          <li key={`${e.id}-${e.t}`} className="flex items-center gap-2.5 py-2">
            <span aria-hidden="true" className={cx("size-2 rounded-full", DOT[e.group])} />
            <span className="min-w-0 flex-1">{r.stats.names[e.id] ?? `${t(e.group === "person" ? "platform.cam.kind.person" : "platform.cam.vehicles")} ${e.id}`}</span>
            <span className="text-ink-2">{t(r.line.door ? (e.dir === "in" ? "platform.cam.doorIn" : "platform.cam.doorOut") : `platform.cam.${e.dir}`)}</span>
            <span className="w-12 text-right tabular-nums text-ink-2">{at(e.t)}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Settings({ r, source, onDevice }: { r: Recognition; source: Source; onDevice: (id: string) => void }) {
  const t = useT();
  const usual = useRef<Quality>(r.quality === "top" ? "fast" : r.quality);
  const top = r.quality === "top";
  return (
    <Panel title={t("platform.cam.settings")}>
      <label className="flex min-h-11 items-center justify-between gap-3 text-[15px]">
        {t("platform.cam.boxes")}
        <input type="checkbox" checked={r.boxes} onChange={(e) => r.setBoxes(e.target.checked)} className="size-5 accent-accent" />
      </label>
      <label className="mt-1 block text-[15px]">
        <span className="tabular-nums">{t("platform.cam.conf", { n: Math.round(r.conf * 100) })}</span>
        <input type="range" min={0.25} max={0.8} step={0.05} value={r.conf} onChange={(e) => r.setConf(Number(e.target.value))} className="mt-1 h-9 w-full accent-accent" />
        <span className="block text-[14px] leading-snug text-ink-2">{t("platform.cam.confHint")}</span>
      </label>
      {source.kind !== "link" && (
        <label className="mt-3 flex min-h-11 items-center justify-between gap-3 text-[15px]">
          <span>
            {t("platform.cam.top")}
            <span className="block text-[14px] leading-snug text-ink-2">{t("platform.cam.topHint")}</span>
          </span>
          <input
            type="checkbox"
            checked={top}
            onChange={(e) => {
              if (e.target.checked) usual.current = r.quality;
              r.setQuality(e.target.checked ? "top" : usual.current);
            }}
            className="size-5 shrink-0 accent-accent"
          />
        </label>
      )}
      {source.kind !== "link" && !top && r.info?.provider !== "wasm" && (
        <label className="mt-3 flex min-h-11 items-center justify-between gap-3 text-[15px]">
          <span>
            {t("platform.cam.precise")}
            <span className="block text-[14px] leading-snug text-ink-2">{t(r.quality === "precise" && r.info?.quality === "fast" ? "platform.cam.preciseSlow" : "platform.cam.preciseHint")}</span>
          </span>
          <input type="checkbox" checked={r.quality === "precise"} onChange={(e) => r.setQuality(e.target.checked ? "precise" : "fast")} className="size-5 shrink-0 accent-accent" />
        </label>
      )}
      {source.kind !== "link" && !r.line.door && (
        <label className="mt-3 flex min-h-11 items-center justify-between gap-3 text-[15px]">
          <span>
            {t("platform.cam.carsOn")}
            <span className="block text-[14px] leading-snug text-ink-2">{t("platform.cam.carsHint")}</span>
          </span>
          <input type="checkbox" checked={r.carsOn} onChange={(e) => r.setCarsOn(e.target.checked)} className="size-5 shrink-0 accent-accent" />
        </label>
      )}
      {AGE_CLIENT && source.kind !== "link" && (
        <label className="mt-3 flex min-h-11 items-center justify-between gap-3 text-[15px]">
          <span>
            {t("platform.cam.agesOn")}
            <span className="block text-[14px] leading-snug text-ink-2">{t("platform.cam.agesHint")}</span>
          </span>
          <input type="checkbox" checked={r.agesOn} onChange={(e) => r.setAgesOn(e.target.checked)} className="size-5 shrink-0 accent-accent" />
        </label>
      )}
      {source.kind === "device" && r.devices.length > 1 && (
        <label className="mt-4 block text-[15px]">
          {t("platform.cam.pick")}
          <select value={source.deviceId ?? r.devices[0]!.deviceId} onChange={(e) => onDevice(e.target.value)} className="mt-1.5 h-11 w-full rounded-xl bg-sunken px-3 text-[15px]">
            {r.devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `${t("platform.cam.pick")} ${i + 1}`}</option>)}
          </select>
        </label>
      )}
    </Panel>
  );
}
