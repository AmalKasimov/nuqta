"use client";
import type { PassportDetail, PublicPassport } from "@nuqta/contracts";
import { Badge, Button, Skeleton, useLocale, useT, useToast } from "@nuqta/ui-kit";
import { AnimatedBars, CardEnter } from "@/components/motion";
import { Glow } from "@/components/shell";
import Link from "next/link";
import { useApi } from "@/lib/app/ApiProvider";
import { routes } from "@/lib/app/routes";
import { FactRow } from "./FactRow";
import { ScoreBar } from "./ScoreBar";
import { ScreenHeader } from "./ScreenHeader";
import { ScreenError } from "./ScreenState";
import { FormatIcon, MapPinIcon, ShareIcon } from "./icons";
import { formatFactValue, formatLongDate, formatRelativeDay } from "./format";
import { useLoad } from "./useLoad";

/** Индекс 0 почасового ряда = 07:00 (контракт MeasurementDetail.hourly). */
const HOURLY_START = 7;
const LABEL_EVERY = 4;

function useShare() {
  const t = useT();
  const toast = useToast();
  return async (p: { title: string; shareUrl: string }) => {
    const url = new URL(p.shareUrl, window.location.origin).href;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: p.title, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.show({ message: t("place.passport.copied") });
    } catch {
      toast.show({ message: t("place.passport.copyFailed") });
    }
  };
}

/** S12: свой паспорт помещения. */
export function PassportScreen({ id }: { id: string }) {
  const t = useT();
  const api = useApi();
  const share = useShare();
  const s = useLoad(() => api.passport(id), [api, id]);
  const data = s.status === "ok" ? s.data : null;
  return (
    <Frame
      header={
        <ScreenHeader
          title={t("place.passport.title")}
          right={
            data && (
              <button type="button" onClick={() => share(data)} className="-mr-2 flex h-11 items-center gap-1.5 rounded-pill px-2 text-[15px] text-ink active:scale-[0.97]">
                <ShareIcon />
                <span className="hidden min-[440px]:inline">{t("place.passport.share")}</span>
              </button>
            )
          }
        />
      }
    >
      {s.status === "loading" && <PassportSkeleton />}
      {s.status === "error" && <ScreenError kind={s.kind} message={s.message} onRetry={s.retry} />}
      {data && <PassportView passport={data} onShare={() => share(data)} />}
    </Frame>
  );
}

/** S12 публичный /p/[token]: тот же вид без шапки и без запросов арендаторов. */
export function PublicPassportScreen({ token }: { token: string }) {
  const t = useT();
  const api = useApi();
  const share = useShare();
  const s = useLoad(() => api.publicPassport(token), [api, token]);
  const data = s.status === "ok" ? s.data : null;
  return (
    <Frame header={<p className="px-[var(--screen-pad)] pt-6 text-[14px] font-medium text-ink-2">{t("place.passport.public")}</p>}>
      {s.status === "loading" && <PassportSkeleton />}
      {s.status === "error" && <ScreenError kind={s.kind} message={s.message} onRetry={s.retry} />}
      {data && <PassportView passport={data} onShare={() => share(data)} />}
    </Frame>
  );
}

function Frame({ header, children }: { header: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="relative mx-auto flex min-h-dvh w-full max-w-[560px] flex-col">
      <Glow />
      <div className="relative z-10 flex flex-1 flex-col">
        {header}
        <main className="flex flex-1 flex-col px-[var(--screen-pad)] pb-8">{children}</main>
      </div>
    </div>
  );
}

function PassportSkeleton() {
  return (
    <div aria-busy="true" className="mt-4 flex flex-col gap-4">
      <Skeleton width="70%" height={34} />
      <Skeleton width="55%" height={16} />
      <Skeleton shape="block" height={300} className="mt-2 rounded-card" />
      <Skeleton shape="block" height={260} className="rounded-card" />
    </div>
  );
}

function isPrivate(p: PassportDetail | PublicPassport): p is PassportDetail {
  return "requests" in p;
}

function PassportView({ passport: p, onShare }: { passport: PassportDetail | PublicPassport; onShare: () => void }) {
  const t = useT();
  const locale = useLocale();
  const m = p.measurement;
  const mainKpi = m?.kpis[0];
  const weekday = m ? m.hourly.weekday.map((v) => v ?? 0) : [];
  const hourLabels = weekday.map((_, i) => (i % LABEL_EVERY === 0 || i === weekday.length - 1 ? String(HOURLY_START + i) : ""));
  const formats = [...p.formats].sort((a, b) => b.score - a.score);
  const requests = isPrivate(p) ? p.requests : null;
  const newCount = requests?.filter((r) => r.status === "new").length ?? 0;
  let i = 0;

  return (
    <div className="flex flex-col gap-4">
      <CardEnter index={i++} className="mt-3">
        <h1 data-block="pp-title" className="text-[32px] font-bold leading-[1.15]">{p.title}</h1>
        {p.areaLine && <p className="mt-1 text-[16px] text-ink-2">{p.areaLine}</p>}
        <p className="mt-1 text-[16px] text-ink-2">
          {t("place.passport.area", { n: formatFactValue({ value: p.areaM2 }, locale) })} · {t("place.passport.freeFrom", { date: formatLongDate(p.freeFrom, locale) })}
        </p>
      </CardEnter>

      {m && weekday.length > 0 && (
        <CardEnter index={i++}>
          <section data-block="pp-flow" className="rounded-card bg-surface p-5">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-[22px] font-bold">{t("place.passport.flow")}</h2>
              {m.demo && <Badge variant="neutral">{t("place.demo")}</Badge>}
            </div>
            {mainKpi && (
              <>
                <p className="mt-2 text-[26px] font-bold leading-tight tabular-nums">{formatFactValue(mainKpi, locale)}</p>
                <p className="text-[16px] text-ink-2">{mainKpi.label}</p>
              </>
            )}
            <Badge className="mt-3">{t("place.passport.measured")}</Badge>
            <div className="mt-5">
              <AnimatedBars values={weekday} labels={hourLabels} height={128} ariaLabel={t("place.passport.flowAria")} />
            </div>
          </section>
        </CardEnter>
      )}

      {formats.length > 0 && (
        <CardEnter index={i++}>
          <section data-block="pp-fits" className="rounded-card bg-surface p-5">
            <h2 className="text-[22px] font-bold">{t("place.passport.fits")}</h2>
            <div className="mt-2">
              {formats.map((f, k) => (
                <ScoreBar key={f.format} label={t(`place.format.${f.format}`)} value={f.score} index={k} strong />
              ))}
            </div>
          </section>
        </CardEnter>
      )}

      {requests && (
        <CardEnter index={i++}>
          <section data-block="pp-requests" className="rounded-card bg-surface p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[22px] font-bold">{t("place.passport.requests")}</h2>
              {newCount > 0 && <span className="inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-pill bg-accent px-3 text-[15px] font-medium text-on-accent">{t("place.passport.newCount", { n: newCount })}</span>}
            </div>
            {requests.length === 0 ? (
              <p className="mt-3 text-[16px] text-ink-2">{t("place.passport.noRequests")}</p>
            ) : (
              <ul className="mt-3">
                {requests.map((r, k) => (
                  <li key={r.id} className={`flex items-center gap-4 py-2.5 ${k > 0 ? "border-t border-line" : ""}`}>
                    <span className="flex size-12 shrink-0 items-center justify-center rounded-row bg-accent-soft text-accent">
                      <FormatIcon format={r.format} />
                    </span>
                    <span className="min-w-0 flex-1 text-[16px]">
                      <span className="font-medium">{t(`place.format.${r.format}`)}</span>
                      <span className="text-ink-2"> · {formatRelativeDay(r.date, locale)}</span>
                    </span>
                    <span className={`shrink-0 text-[14px] ${r.status === "new" ? "text-accent-ink" : "text-ink-3"}`}>{t(`place.passport.status.${r.status}`)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </CardEnter>
      )}

      {p.facts.length > 0 && (
        <CardEnter index={i++}>
          <section className="rounded-card bg-surface p-5">
            <h2 className="text-[22px] font-bold">{t("place.passport.facts")}</h2>
            <div className="mt-1">
              {p.facts.map((f, k) => (
                <FactRow key={f.label} fact={f} divider={k > 0} />
              ))}
            </div>
          </section>
        </CardEnter>
      )}

      <div className="sticky bottom-0 -mx-[var(--screen-pad)] mt-2 flex gap-2 bg-bg px-[var(--screen-pad)] pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
        {p.placeId && (
          <Link
            href={routes.map({ ids: [p.placeId], focus: p.placeId })}
            className="flex h-14 min-w-0 flex-1 items-center justify-center gap-2 rounded-pill bg-surface px-4 text-[15px] font-medium text-ink shadow-[inset_0_0_0_1px_var(--color-line)] active:scale-[0.97]"
          >
            <MapPinIcon />
            <span className="truncate">{t("place.passport.onMap")}</span>
          </Link>
        )}
        <Button data-block="pp-share" size="lg" className="min-w-0 flex-1 px-4 text-[15px]" iconLeft={<ShareIcon />} onClick={onShare}>
          {p.placeId ? t("place.passport.share") : t("place.passport.shareFull")}
        </Button>
      </div>
    </div>
  );
}
