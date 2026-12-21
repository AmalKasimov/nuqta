"use client";
import { useState, type ReactNode } from "react";
import {
  Badge,
  Button,
  Card,
  Chip,
  ChipGroup,
  I18nProvider,
  IconButton,
  Input,
  SegmentedControl,
  Skeleton,
  Spinner,
  Tabs,
  Textarea,
  ToastProvider,
  useReducedMotion,
  useT,
  useToast,
  type Locale,
} from "@nuqta/ui-kit";
import { BottomSheet, Composer, Drawer, Glow, Header, ModeSwitch, type Mode, type Snap } from "@/components/shell";
import { AnimatedBars, AnimatedLine, CardEnter, Pulse, SkeletonCard, StreamText } from "@/components/motion";
import { MapView, Pin } from "@/components/map";
import { PlusIcon } from "@/components/icons";
import { dictionaries } from "@/lib/i18n";

const HOURS = [120, 90, 70, 60, 80, 140, 260, 480, 720, 640, 590, 710, 820, 760, 690, 740, 900, 1060, 980, 720, 460, 280, 190, 130];
const LINE = [3, 4, 6, 5, 8, 12, 11, 15, 14, 19, 22, 20, 26];
const CARD_H = 188;
const DEMO_TEXT = "Для кофейни с собой лучше всего подходит Чиланзар: рядом метро и поток по утрам.";

export function DesignSystem() {
  return (
    <ToastProvider>
      <div className="mx-auto w-full max-w-[560px] px-[var(--screen-pad)] pb-24 pt-8">
        <h1 className="text-[32px] font-bold">Nuqta · design system</h1>
        <p className="mt-2 text-ink-2">Каждый компонент во всех состояниях, ru и uz. Тексты оболочки из messages/*.json.</p>
        <Tokens />
        <Section title="Движение (общее для ru и uz)">
          <Motion />
        </Section>
        {(["ru", "uz", "en"] as Locale[]).map((loc) => (
          <I18nProvider key={loc} locale={loc} messages={dictionaries[loc]}>
            <section lang={loc} className="mt-12 border-t border-line pt-8">
              <h2 className="mb-6 text-[28px] font-bold">{loc === "ru" ? "Русский" : loc === "uz" ? "Oʻzbekcha" : "English"}</h2>
              <Kit />
              <Shell />
              <MapSection />
            </section>
          </I18nProvider>
        ))}
        <Reduced />
      </div>
    </ToastProvider>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h3 className="mb-4 text-[20px] font-medium">{title}</h3>
      <div className="flex flex-col gap-5">{children}</div>
    </section>
  );
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-[13px] text-ink-2">{label}</p>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

function Tokens() {
  const sw: Array<[string, string]> = [
    ["bg", "bg-bg"], ["surface", "bg-surface"], ["sunken", "bg-sunken"], ["ink", "bg-ink"], ["ink-2", "bg-ink-2"],
    ["accent", "bg-accent"], ["accent-soft", "bg-accent-soft"], ["success", "bg-success"], ["line", "bg-line"],
  ];
  return (
    <Section title="Токены">
      <div className="grid grid-cols-3 gap-3">
        {sw.map(([n, c]) => (
          <div key={n} className="text-[13px]">
            <div className={`${c} h-12 rounded-row shadow-[inset_0_0_0_1px_var(--color-line)]`} />
            <span className="mt-1 block text-ink-2">{n}</span>
          </div>
        ))}
      </div>
      <div className="flex gap-3 text-[13px] text-ink-2">
        <div className="h-12 w-20 rounded-card bg-sunken p-2">28</div>
        <div className="h-12 w-20 rounded-row bg-sunken p-2">20</div>
        <div className="h-12 w-20 rounded-pill bg-sunken p-2">999</div>
      </div>
    </Section>
  );
}

function Kit() {
  const t = useT();
  const toast = useToast();
  const [seg, setSeg] = useState("a");
  const [tab, setTab] = useState("flow");
  const [chip, setChip] = useState("all");
  const [on, setOn] = useState(true);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  return (
    <>
      <Section title="Button / IconButton">
        {(["primary", "dark", "secondary", "ghost", "danger"] as const).map((v) => (
          <Row key={v} label={v}>
            <Button variant={v}>{t("ui.retry")}</Button>
            <Button variant={v} size="sm">{t("ui.retry")}</Button>
            <Button variant={v} disabled>{t("ui.retry")}</Button>
            <Button variant={v} loading>{t("ui.retry")}</Button>
          </Row>
        ))}
        <Row label="loading (нажмите), iconLeft, fullWidth, lg">
          <Button
            variant="primary"
            loading={loading}
            onClick={() => {
              setLoading(true);
              setTimeout(() => setLoading(false), 1500);
            }}
          >
            {t("shell.composer.send")}
          </Button>
          <Button variant="secondary" iconLeft={<PlusIcon width={18} height={18} />}>{t("shell.composer.add")}</Button>
          <Button size="lg" fullWidth>{t("drawer.new")}</Button>
        </Row>
        <Row label="IconButton">
          <IconButton icon={<PlusIcon />} label={t("shell.composer.add")} />
          <IconButton icon={<PlusIcon />} label={t("shell.composer.add")} variant="secondary" />
          <IconButton icon={<PlusIcon />} label={t("shell.composer.add")} variant="primary" />
          <IconButton icon={<PlusIcon />} label={t("shell.composer.add")} disabled />
        </Row>
      </Section>
      <Section title="SegmentedControl / Tabs / Chip">
        <SegmentedControl ariaLabel="seg" value={seg} onChange={setSeg} items={[{ value: "a", label: t("shell.mode.pick") }, { value: "b", label: t("shell.mode.address") }]} />
        <Tabs ariaLabel="tabs" value={tab} onChange={setTab} items={[{ value: "flow", label: "Oqim / Поток" }, { value: "people", label: "Odamlar / Люди" }, { value: "cars", label: "Mashinalar / Машины" }, { value: "time", label: "Vaqt / Время" }]} />
        <ChipGroup ariaLabel="chips" value={chip} onChange={setChip} items={[{ value: "all", label: t("shell.mode.pick"), count: 12 }, { value: "cam", label: t("shell.mode.address"), count: null }, { value: "x", label: "Metro", count: 3 }, { value: "y", label: "Kafe", count: 7 }, { value: "z", label: "Optom", count: 1 }]} />
        <Row label="Chip: обычный, выбранный, счётчик загружается">
          <Chip label={t("ui.retry")} />
          <Chip label={t("ui.retry")} selected={on} onClick={() => setOn(!on)} />
          <Chip label={t("ui.close")} count={null} />
        </Row>
      </Section>
      <Section title="Badge / Spinner / Skeleton">
        <Row label="Badge">
          <Badge>{t("shell.demo")}</Badge>
          <Badge variant="neutral">{t("map.pin", { n: 76 })}</Badge>
          <Badge variant="success">{t("shell.demo")}</Badge>
          <Badge variant="dark">{t("shell.demo")}</Badge>
          <Spinner />
        </Row>
        <Skeleton lines={3} />
      </Section>
      <Section title="Input / Textarea">
        <Input label="Input" placeholder={t("shell.composer.placeholderAddress")} />
        <Input label="Hint" hint={t("toast.offline")} defaultValue="12" />
        <Input label="Error" error={t("toast.offline")} defaultValue="12" />
        <Input label="Disabled" disabled defaultValue="12" />
        <Textarea label="Textarea (до 4 строк)" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("shell.composer.placeholderPick")} />
      </Section>
      <Section title="Toast / Card">
        <Row label="Toast">
          <Button variant="secondary" onClick={() => toast.show({ message: t("toast.offline"), actionLabel: t("ui.retry") })}>{t("toast.offline")}</Button>
        </Row>
        <Card><p>Card default</p></Card>
        <Card variant="sunken"><p>Card sunken</p></Card>
        <Card loading skeleton={<Skeleton lines={2} />} />
      </Section>
    </>
  );
}

function Shell() {
  const t = useT();
  const [mode, setMode] = useState<Mode>("pick");
  const [open, setOpen] = useState(false);
  const [glow, setGlow] = useState(false);
  const [val, setVal] = useState("Кофейня с собой, Чиланзар, аренда до $700 и ещё несколько слов про площадь, чтобы поле выросло на две строки");
  return (
    <Section title="Оболочка">
      <div className="overflow-hidden rounded-card bg-bg shadow-[0_0_0_1px_var(--color-line)]">
        <Header onBack={() => setOpen(true)} />
      </div>
      <ModeSwitch value={mode} onChange={setMode} />
      <Row label="Composer: пустой">
        <div className="w-full"><Composer dock={false} placeholder={mode === "pick" ? t("shell.composer.placeholderPick") : t("shell.composer.placeholderAddress")} /></div>
      </Row>
      <Row label="Composer: текст (стрелка), авто-рост до 4 строк">
        <div className="w-full"><Composer dock={false} value={val} onChange={setVal} /></div>
      </Row>
      <Row label="Glow (фокус поля разгорает)">
        <div className="relative h-40 w-full overflow-hidden rounded-card bg-bg shadow-[0_0_0_1px_var(--color-line)]">
          <Glow active={glow} className="!absolute !h-full" />
          <div className="absolute inset-x-3 bottom-3">
            <Composer dock={false} onFocusChange={setGlow} placeholder={t("shell.composer.placeholderPick")} />
          </div>
        </div>
      </Row>
      <Row label="Drawer">
        <Button variant="secondary" onClick={() => setOpen(true)}>{t("shell.menu")}</Button>
      </Row>
      <Drawer open={open} onClose={() => setOpen(false)}>
        <p className="text-ink-2">{t("drawer.empty")}</p>
        <Button className="mt-4" fullWidth>{t("drawer.new")}</Button>
      </Drawer>
      <SheetDemo />
    </Section>
  );
}

function SheetDemo() {
  const t = useT();
  const [show, setShow] = useState(false);
  const [snap, setSnap] = useState<Snap>("peek");
  return (
    <Row label="BottomSheet peek / half / full">
      <Button variant="secondary" onClick={() => setShow(true)}>{t("sheet.handle")}</Button>
      {show && (
        <>
          <BottomSheet snap={snap} onSnapChange={setSnap} header={<div className="flex items-center justify-between"><span className="text-[18px] font-medium">ул. Катартал, 12</span><Badge>{t("map.pin", { n: 76 })}</Badge></div>}>
            <div className="flex gap-2 pb-4">
              {(["peek", "half", "full"] as Snap[]).map((s) => <Chip key={s} label={t(`sheet.${s}`)} selected={snap === s} onClick={() => setSnap(s)} />)}
              <Chip label={t("ui.close")} onClick={() => setShow(false)} />
            </div>
            {Array.from({ length: 8 }, (_, i) => <p key={i} className="py-3 text-ink-2">Чиланзарский р-н, Ташкент · {i + 1}</p>)}
          </BottomSheet>
        </>
      )}
    </Row>
  );
}

function Motion() {
  const [k, setK] = useState(0);
  const [stream, setStream] = useState("");
  const [streaming, setStreaming] = useState(false);
  const runStream = () => {
    setStream("");
    setStreaming(true);
    const words = DEMO_TEXT.split(" ");
    let i = 0;
    const id = setInterval(() => {
      i++;
      setStream(words.slice(0, i).join(" "));
      if (i >= words.length) {
        clearInterval(id);
        setStreaming(false);
      }
    }, 90);
  };
  return (
    <>
      <Button variant="secondary" onClick={() => setK((n) => n + 1)}>Повторить анимации</Button>
      <Card key={`t${k}`}><StreamText text={DEMO_TEXT} /></Card>
      <Card><Button variant="ghost" size="sm" onClick={runStream}>Стриминг (токены)</Button><StreamText mode="stream" text={stream} streaming={streaming} /></Card>
      <Card key={`b${k}`}><AnimatedBars ariaLabel="По часам" values={HOURS} peakLabel="1 060/ч" labels={HOURS.map((_, i) => (i % 6 === 0 ? String(i) : ""))} /></Card>
      <Card key={`l${k}`}><AnimatedLine ariaLabel="Динамика" values={LINE} /></Card>
      <div key={`c${k}`} className="flex flex-col gap-3">
        {[0, 1, 2].map((i) => <CardEnter key={i} index={i}><Card>Карточка {i + 1}</Card></CardEnter>)}
      </div>
      <Row label="Pulse: с кольцом и без"><Pulse size={16} /><Pulse size={16} pulse={false} /></Row>
      <Row label={`Скелетон и карточка одной высоты (${CARD_H} px)`}>
        <div className="grid w-full grid-cols-2 gap-3">
          <SkeletonCard height={CARD_H} />
          <Card className="flex items-center" style={{ height: CARD_H }}>Итоговая карточка</Card>
        </div>
      </Row>
    </>
  );
}

function MapSection() {
  const t = useT();
  const [sel, setSel] = useState("a");
  return (
    <Section title="Карта">
      <Row label="Pin"><Pin score={76} /><Pin score={71} selected /></Row>
      <MapView
        className="h-[320px] w-full rounded-card"
        center={[69.2048, 41.2756]}
        zoom={13.5}
        radiusM={500}
        selectedId={sel}
        onSelect={setSel}
        pins={[
          { id: "a", lng: 69.2048, lat: 41.2756, score: 76 },
          { id: "b", lng: 69.2125, lat: 41.2812, score: 71 },
          { id: "c", lng: 69.1962, lat: 41.2709, score: 64 },
        ]}
      />
      <p className="text-[13px] text-ink-2">{t("map.pinLabel", { n: 76 })}</p>
    </Section>
  );
}

function Reduced() {
  const reduced = useReducedMotion();
  return <p className="mt-12 text-[13px] text-ink-2">prefers-reduced-motion: {reduced ? "reduce (движение выключено)" : "no-preference"}</p>;
}
