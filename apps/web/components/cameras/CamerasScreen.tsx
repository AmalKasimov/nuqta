"use client";
import { useEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Input, cx, useT } from "@nuqta/ui-kit";
import { CameraIcon, CloseIcon, FilmIcon, LinkIcon, PlusIcon } from "@/components/icons";
import { CardEnter } from "@/components/motion";
import { Page } from "@/components/platform/Page";
import { linkError, type LinkItem, type Source } from "./source";
import { Viewer } from "./Viewer";

const ICON = { device: CameraIcon, file: FilmIcon, link: LinkIcon };

export function CamerasScreen() {
  const t = useT();
  const measurementId = useSearchParams().get("measurement") ?? undefined;
  const [list, setList] = useState<Source[]>([]);
  const [activeId, setActive] = useState<string | null>(null);
  const [links, setLinks] = useState<{ enabled: boolean; items: LinkItem[] }>({ enabled: false, items: [] });
  const [over, setOver] = useState(false);
  const active = list.find((s) => s.id === activeId) ?? null;

  // Камеры по ссылке есть, только когда запущен обработчик (services/cv/serve.py).
  useEffect(() => {
    fetch("/api/cv/sources").then((r) => r.json()).then(setLinks).catch(() => undefined);
  }, []);

  const open = (s: Source) => {
    setList((l) => (l.some((x) => x.id === s.id) ? l : [...l, s]));
    setActive(s.id);
  };
  const openFile = (file?: File | null) => file && open({ kind: "file", id: crypto.randomUUID(), name: file.name, file });
  const openLink = (i: LinkItem) => open({ kind: "link", id: i.id, name: i.name, line: i.line });
  const name = (s: Source) => (s.kind === "device" ? t("platform.cam.pick") : s.name);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    openFile(e.dataTransfer.files[0]);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={drop}
      className={cx("min-h-[calc(100dvh-var(--tab-h))]", over && "bg-accent-soft/50")}
    >
      <Page title={t("platform.nav.cameras")} lead={active ? undefined : t(measurementId ? "platform.cam.sync.lead" : "platform.cam.lead")}>
        {list.length > 0 && (
          <ul aria-label={t("platform.cam.sources")} className="nq-hscroll -mx-4 mb-4 flex gap-2 px-4 sm:mx-0 sm:px-0">
            {list.map((s) => {
              const I = ICON[s.kind];
              const on = s.id === activeId;
              return (
                <li key={s.id} className={cx("flex h-11 shrink-0 items-center rounded-pill text-[15px]", on ? "bg-ink text-bg" : "bg-sunken")}>
                  <button type="button" aria-pressed={on} onClick={() => setActive(s.id)} className="flex h-full items-center gap-2 rounded-pill pl-4 pr-1.5">
                    <I width={18} height={18} />
                    <span className="max-w-[180px] truncate">{name(s)}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`${t("platform.cam.remove")}: ${name(s)}`}
                    onClick={() => {
                      setList((l) => l.filter((x) => x.id !== s.id));
                      if (on) setActive(null);
                    }}
                    className="flex h-full w-9 items-center justify-center rounded-pill opacity-70 hover:opacity-100"
                  >
                    <CloseIcon width={15} height={15} />
                  </button>
                </li>
              );
            })}
            {active && (
              <li>
                <Button variant="secondary" iconLeft={<PlusIcon width={17} height={17} />} onClick={() => setActive(null)}>{t("platform.cam.add")}</Button>
              </li>
            )}
          </ul>
        )}
        {active ? (
          <Viewer
            key={active.id}
            source={active}
            measurementId={measurementId}
            onDevice={(deviceId) => setList((l) => l.map((s) => (s.id === active.id ? { kind: "device", id: s.id, deviceId } : s)))}
          />
        ) : (
          <Start links={links} onDevice={() => open({ kind: "device", id: "device" })} onFile={openFile} onLink={openLink} />
        )}
      </Page>
    </div>
  );
}

function Start({ links, onDevice, onFile, onLink }: { links: { enabled: boolean; items: LinkItem[] }; onDevice: () => void; onFile: (f?: File | null) => void; onLink: (i: LinkItem) => void }) {
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className={cx("grid gap-4", links.enabled ? "lg:grid-cols-3" : "sm:grid-cols-2")}>
        <CardEnter className="min-w-0">
          <div className="nq-hero flex h-full flex-col rounded-[22px] p-5 text-on-accent">
            <Head kind="device" />
            <button type="button" onClick={onDevice} className="mt-5 h-12 w-full rounded-pill bg-surface text-[16px] font-medium text-accent-ink transition-opacity duration-150 hover:opacity-90">{t("platform.cam.deviceGo")}</button>
          </div>
        </CardEnter>
        <CardEnter index={1} className="min-w-0">
          <div className="nq-panel flex h-full flex-col p-5">
            <Head kind="file" />
            <input
              ref={input}
              type="file"
              accept="video/*"
              className="sr-only"
              tabIndex={-1}
              aria-label={t("platform.cam.fileGo")}
              onChange={(e) => {
                onFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Button variant="dark" size="lg" fullWidth className="mt-5" onClick={() => input.current?.click()}>{t("platform.cam.fileGo")}</Button>
          </div>
        </CardEnter>
        {links.enabled && (
          <CardEnter index={2} className="min-w-0">
            <div className="nq-panel flex h-full flex-col p-5">
              <Head kind="link" />
              <LinkForm onLink={onLink} />
            </div>
          </CardEnter>
        )}
      </div>
      {links.items.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 text-[18px] font-bold">{t("platform.cam.ready")}</h2>
          <ul className="flex flex-wrap gap-2">
            {links.items.map((i) => (
              <li key={i.id}>
                <Button variant="secondary" iconLeft={<CameraIcon width={18} height={18} />} onClick={() => onLink(i)}>{i.name}</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ol className="mt-8 grid gap-5 sm:grid-cols-3 lg:mt-10">
        {([1, 2, 3] as const).map((n) => (
          <li key={n}>
            <h2 className="text-[18px] font-medium">{t(`platform.cam.how${n}`)}</h2>
            <p className="mt-1 text-[15px] leading-snug text-ink-2">{t(`platform.cam.how${n}Text`)}</p>
          </li>
        ))}
      </ol>
      <p className="mt-7 max-w-[70ch] text-[15px] leading-snug text-ink-2">{t("platform.cam.privacy")}</p>
    </>
  );
}

function Head({ kind }: { kind: keyof typeof ICON }): ReactNode {
  const t = useT();
  const I = ICON[kind];
  return (
    <div className="flex-1">
      <I width={28} height={28} className={kind === "device" ? undefined : "text-accent"} />
      <h2 className="mt-3 text-[20px] font-medium leading-snug">{t(`platform.cam.${kind}`)}</h2>
      <p className={cx("mt-1 text-[15px] leading-snug", kind !== "device" && "text-ink-2")}>{t(`platform.cam.${kind}Text`)}
        {kind === "device" && ` ${t("platform.cam.placeHint")}`}
        {kind === "file" && <span className="hidden lg:inline"> {t("platform.cam.fileDrop")}</span>}
      </p>
    </div>
  );
}

function LinkForm({ onLink }: { onLink: (i: LinkItem) => void }) {
  const t = useT();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/cv/sources", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: url.trim() }) });
      const body = (await res.json()) as LinkItem & { error?: string };
      if (res.ok) onLink(body);
      else setError(linkError(body.error ?? ""));
    } catch {
      setError("offline");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="mt-5 flex flex-col gap-2">
      <Input aria-label={t("platform.cam.linkLabel")} placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" autoComplete="off" spellCheck={false} error={error ? t(`platform.cam.err.${error}`) : undefined} />
      <Button type="submit" variant="dark" size="lg" fullWidth loading={busy}>{t("platform.cam.linkGo")}</Button>
    </form>
  );
}
