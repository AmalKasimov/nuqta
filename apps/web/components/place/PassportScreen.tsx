"use client";
import type { PassportDetail, PublicPassport } from "@nuqta/contracts";
import { useState } from "react";
import { Badge, Button, Skeleton, cx, useLocale, useT, useToast } from "@nuqta/ui-kit";
import { AnimatedBars, CardEnter } from "@/components/motion";
import { Glow } from "@/components/shell";
import Link from "next/link";
import { useApi } from "@/lib/app/ApiProvider";
import { routes } from "@/lib/app/routes";
import { FactRow } from "./FactRow";
import { ScoreBar } from "./ScoreBar";
import { ScreenHeader } from "./ScreenHeader";
import { ScreenError } from "./ScreenState";
import { ChevronIcon, FormatIcon, MapPinIcon, ShareIcon } from "./icons";
import { formatFactValue, formatLongDate, formatRelativeDay } from "./format";
import { useLoad } from "./useLoad";
import { usePlaceLabels } from "@/components/place/usePlaceLabels";

/** Индекс 0 почасового ряда = 07:00 (контракт MeasurementDetail.hourly). */
const HOURLY_START = 7;
const LABEL_EVERY = 4;

/**
 * «Поделиться»: системное меню (navigator.share), иначе буфер обмена. Буфер закрыт (iframe Telegram, http, политика
 * браузера) — ссылка остаётся на экране в поле, которое выделяется целиком: скопировать руками (QA 20.12).
 */
function useShare() {
  const t = useT();
  const toast = useToast();
  const [manual, setManual] = useState<string | null>(null);
  const share = async (p: { title: string; shareUrl: string }) => {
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
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(url);
      setManual(null);
      toast.show({ message: t("place.passport.copied") });
    } catch {
      setManual(url);
      toast.show({ message: t("place.passport.copyFailed") });
    }
  };
  return { share, manual };
}

/** Ссылка паспорта, когда буфер обмена недоступен: поле только для чтения, фокус выделяет всю ссылку. */
function ManualLink({ url }: { url: string }) {
  const t = useT();
  return (
    <label data-block="pp-link" className="mt-2 flex flex-col gap-1">
      <span className="text-[13px] leading-[18px] text-ink-2">{t("place.passport.copyManual")}</span>
      <input
        readOnly
        value={url}
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        onClick={(e) => e.currentTarget.select()}
        className="h-11 w-full rounded-row bg-surface px-3 text-[15px] text-ink shadow-[0_0_0_1px_var(--color-line)] outline-none focus:shadow-[0_0_0_1.5px_var(--color-accent)]"
      />
    </label>
  );
}

/** S12: свой паспорт помещения. */
export function PassportScreen({ id }: { id: string }) {
  const t = useT();
  const api = useApi();
  const { share, manual } = useShare();
  const s = useLoad(() => api.passport(id), [api, id]);
  const data = s.status === "ok" ? s.data : null;
  return (
    <Frame
      header={
        <ScreenHeader
          title={t("place.passport.title")}
          right={
            data?.placeId && (
              <Link
                href={routes.map({ ids: [data.placeId], focus: data.placeId })}
                className="-mr-2 flex h-11 items-center gap-1 whitespace-nowrap rounded-pill px-2 text-[15px] text-ink active:scale-[0.97]"
              >
                <MapPinIcon width={20} height={20} />
                {t("place.passport.onMap")}
              </Link>
            )
          }
        />
      }
    >
      {s.status === "loading" && <PassportSkeleton />}
      {s.status === "error" && <ScreenError kind={s.kind} message={s.message} onRetry={s.retry} />}
      {data && <PassportView passport={data} onShare={() => share(data)} manualUrl={manual} />}
    </Frame>
  );
}

/** S12 публичный /p/[token]: тот же вид без шапки и без запросов арендаторов. */
export function PublicPassportScreen({ token }: { token: string }) {
  const t = useT();
  const api = useApi();
  const { share, manual } = useShare();
  const s = useLoad(() => api.publicPassport(token), [api, token]);
  const data = s.status === "ok" ? s.data : null;
  return (
    <Frame header={<p className="px-[var(--screen-pad)] pt-6 text-[14px] font-medium text-ink-2">{t("place.passport.public")}</p>}>
      {s.status === "loading" && <PassportSkeleton />}
      {s.status === "error" && <ScreenError kind={s.kind} message={s.message} onRetry={s.retry} />}
      {data && <PassportView passport={data} onShare={() => share(data)} manualUrl={manual} />}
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

function PassportView({ passport: p, onShare, manualUrl }: { passport: PassportDetail | PublicPassport; onShare: () => void; manualUrl?: string | null }) {
  const t = useT();
  const L = usePlaceLabels();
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
    <div className="flex flex-col gap-3">
      <CardEnter index={i++} className="mt-3">
        <h1 data-block="pp-title" className="text-[28px] font-bold leading-[1.2]">{L.title(p.title)}</h1>
        <p className="mt-1 text-[15px] leading-snug text-ink-2">
          {[L.area(p.areaLine), t("place.passport.area", { n: formatFactValue({ value: p.areaM2 }, locale) })].filter(Boolean).join(" · ")}
        </p>
        <p className="text-[15px] leading-snug text-ink-2">{t("place.passport.freeFrom", { date: formatLongDate(p.freeFrom, locale) })}</p>
      </CardEnter>

      {m && weekday.length > 0 && (
        <CardEnter index={i++}>
          <section data-block="pp-flow" className="rounded-card bg-surface px-5 pb-3 pt-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[20px] font-bold">{t("place.passport.flow")}</h2>
              {m.demo && <Badge variant="neutral">{t("place.demo")}</Badge>}
            </div>
            {mainKpi && <p className="mt-1 text-[22px] font-bold leading-tight tabular-nums">{formatFactValue(mainKpi, locale)}</p>}
            <div className="mt-1 flex items-center justify-between gap-2">
              {mainKpi && <span className="min-w-0 text-[13px] leading-snug text-ink-2">{mainKpi.label}</span>}
              <Badge className="shrink-0">{t("place.passport.measured")}</Badge>
            </div>
            <div className="mt-3">
              <AnimatedBars values={weekday} labels={hourLabels} height={100} ariaLabel={t("place.passport.flowAria")} />
            </div>
          </section>
        </CardEnter>
      )}

      {formats.length > 0 && (
        <CardEnter index={i++}>
          <section data-block="pp-fits" className="rounded-card bg-surface px-5 pb-3 pt-4">
            <h2 className="text-[20px] font-bold">{t("place.passport.fits")}</h2>
            <div className="mt-1">
              {formats.map((f, k) => (
                <ScoreBar key={f.format} label={t(`place.format.${f.format}`)} value={f.score} index={k} strong dense />
              ))}
            </div>
          </section>
        </CardEnter>
      )}

      {requests && (
        <CardEnter index={i++}>
          <section data-block="pp-requests" className="rounded-card bg-surface px-5 pb-2 pt-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="min-w-0 truncate text-[20px] font-bold">{t("place.passport.requests")}</h2>
              {newCount > 0 && <span className="inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-pill bg-accent px-3 text-[14px] font-medium text-on-accent">{t("place.passport.newCount", { n: newCount })}</span>}
            </div>
            {requests.length === 0 ? (
              <p className="mt-2 pb-2 text-[15px] text-ink-2">{t("place.passport.noRequests")}</p>
            ) : (
              <ul className="mt-1.5">
                {requests.map((r, k) => (
                  <li key={r.id} className={`flex items-center gap-3 py-1.5 ${k > 0 ? "border-t border-line" : ""}`}>
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                      <FormatIcon format={r.format} />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[15px]">
                      <span className="font-medium">{t(`place.format.${r.format}`)}</span>
                      <span className="text-ink-2"> · {formatRelativeDay(r.date, locale)}</span>
                    </span>
                    <span className={`shrink-0 text-[13px] ${r.status === "new" ? "text-accent-ink" : "text-ink-3"}`}>{t(`place.passport.status.${r.status}`)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </CardEnter>
      )}

      {p.facts.length > 0 && (
        <CardEnter index={i++}>
          <Around facts={p.facts} />
        </CardEnter>
      )}

      <div className="sticky bottom-0 -mx-[var(--screen-pad)] mt-1 bg-bg px-[var(--screen-pad)] pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
        <Button data-block="pp-share" size="lg" fullWidth iconLeft={<ShareIcon />} onClick={onShare}>
          {t("place.passport.shareFull")}
        </Button>
        {manualUrl && <ManualLink url={manualUrl} />}
      </div>
    </div>
  );
}

/** «Что вокруг» — за раскрытием (на рефе его нет): заголовок-кнопка, факты по нажатию. */
function Around({ facts }: { facts: PassportDetail["facts"] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <section className="rounded-card bg-surface px-5 py-1">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex h-12 w-full items-center justify-between gap-3 text-left">
        <span className="text-[17px] font-bold">
          {t("place.passport.facts")} <span className="font-normal tabular-nums text-ink-3">{facts.length}</span>
        </span>
        <ChevronIcon className={cx("text-ink-2 transition-transform duration-200 ease-out", open && "rotate-180")} />
      </button>
      {open && (
        <div className="pb-2">
          {facts.map((f, k) => (
            <CardEnter key={f.label} index={k}>
              <FactRow fact={f} divider />
            </CardEnter>
          ))}
        </div>
      )}
    </section>
  );
}
