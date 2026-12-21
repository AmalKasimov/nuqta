"use client";
// Форма подбора вместо чата: формат, район, аренда — или адрес с подсказками. Одна и та же на главной и в «Подборе».
import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Format, type GeocodeHit } from "@nuqta/contracts";
import { pointPlaceId } from "@nuqta/places/point";
import { Button, SegmentedControl, cx, useT } from "@nuqta/ui-kit";
import { AddressSuggest, useGeocode, withHouse } from "@/components/chat/AddressSuggest";
import { ArrowRightIcon } from "@/components/icons";
import { ChevronIcon, FormatIcon } from "@/components/place/icons";
import { saveCheck } from "@/lib/app/checks";
import { DISTRICTS, useProfile } from "@/lib/app/profile";
import { routes } from "@/lib/app/routes";

export type Query = { mode: "pick" | "address"; format?: Format; district?: string; rent?: number };
const RENTS = [300, 500, 700, 1000, 1500] as const;

/** Параметры /find из URL: чужие значения отбрасываем. */
export function parseQuery(sp: { get(k: string): string | null }): Query {
  const rent = Number(sp.get("rent"));
  const district = sp.get("district");
  return {
    mode: sp.get("mode") === "address" ? "address" : "pick",
    format: Format.safeParse(sp.get("format")).data,
    district: DISTRICTS.find((d) => d === district),
    rent: Number.isFinite(rent) && rent > 0 && rent <= 100_000 ? rent : undefined,
  };
}

export function SearchForm({ initial, className }: { initial?: Query; className?: string }) {
  const t = useT();
  const router = useRouter();
  const [profile, updateProfile] = useProfile();
  const [mode, setMode] = useState<Query["mode"]>(initial?.mode ?? "pick");
  const [picked, setFormat] = useState<Format | undefined>(initial?.format);
  const [district, setDistrict] = useState(initial?.district ?? "");
  const [rent, setRent] = useState(initial?.rent ? String(initial.rent) : "");
  const [address, setAddress] = useState("");
  const [missing, setMissing] = useState(false);
  const geo = useGeocode(address, mode === "address");
  const format = picked ?? Format.safeParse(profile.format).data;

  const need = (): Format | null => {
    if (!format) {
      setMissing(true);
      return null;
    }
    if (!profile.format) updateProfile({ format });
    return format;
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const f = need();
    if (!f) return;
    if (mode === "address") {
      if (geo?.hits[0]) openAddress(geo.hits[0]);
      return;
    }
    router.push(routes.find({ format: f, district: district || undefined, rent: Number(rent) || undefined }));
  };
  const openAddress = (h: GeocodeHit) => {
    const f = need();
    if (!f) return;
    const placeId = pointPlaceId(h.lat, h.lon);
    saveCheck({ placeId, format: f, title: withHouse(h.label, address).text, at: new Date().toISOString() });
    router.push(routes.place(placeId, f));
  };

  return (
    <form onSubmit={submit} className={cx("@container flex flex-col gap-4 text-ink", className)}>
      <SegmentedControl<Query["mode"]>
        ariaLabel={t("shell.mode.label")}
        value={mode}
        onChange={setMode}
        tone="light"
        items={[{ value: "pick", label: t("shell.mode.pick") }, { value: "address", label: t("shell.mode.address") }]}
      />
      <fieldset>
        <legend className="mb-2 text-[14px] text-ink-2">{t("platform.form.format")}</legend>
        <div role="radiogroup" aria-label={t("platform.form.format")} className="grid grid-cols-2 gap-2 @lg:grid-cols-4">
          {Format.options.map((f) => {
            const on = f === format;
            return (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  setFormat(f);
                  setMissing(false);
                }}
                className={cx("flex h-12 items-center justify-center gap-2 rounded-xl px-2 text-[15px] transition-colors duration-150", on ? "bg-ink font-medium text-bg" : "bg-sunken hover:bg-line")}
              >
                <FormatIcon format={f} width={20} height={20} />
                {t(`chat.format.${f}`)}
              </button>
            );
          })}
        </div>
        {missing && <p role="alert" className="mt-2 text-[14px] text-danger">{t("platform.form.formatMissing")}</p>}
      </fieldset>
      {mode === "pick" ? (
        <div className="grid gap-3 @lg:grid-cols-2">
          <Select label={t("profile.district")} value={district} onChange={setDistrict}>
            <option value="">{t("platform.form.anyDistrict")}</option>
            {DISTRICTS.map((d) => <option key={d} value={d}>{t(`chat.district.${d}`)}</option>)}
          </Select>
          <Select label={t("platform.form.rent")} value={rent} onChange={setRent}>
            <option value="">{t("platform.form.anyRent")}</option>
            {[...new Set([...RENTS, ...(Number(rent) ? [Number(rent)] : [])])].sort((a, b) => a - b).map((r) => <option key={r} value={r}>{t("platform.form.rentUpTo", { n: r })}</option>)}
          </Select>
        </div>
      ) : (
        <div>
          <label className="block">
            <span className="mb-1.5 block text-[14px] text-ink-2">{t("platform.form.address")}</span>
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={t("platform.form.addressPh")}
              autoComplete="off"
              className="h-12 w-full rounded-xl bg-surface px-4 text-[16px] shadow-[inset_0_0_0_1px_var(--color-line)] outline-none placeholder:text-ink-2 focus:shadow-[inset_0_0_0_2px_var(--color-accent)]"
            />
          </label>
          {geo && <div className="mt-2"><AddressSuggest hits={geo.hits} onPick={openAddress} /></div>}
        </div>
      )}
      <Button type="submit" size="lg" fullWidth iconRight={<ArrowRightIcon width={20} height={20} />}>
        {t(mode === "pick" ? "platform.form.submitPick" : "platform.form.submitAddress")}
      </Button>
    </form>
  );
}

function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-[14px] text-ink-2">{label}</span>
      <span className="relative block">
        <select value={value} onChange={(e) => onChange(e.target.value)} className="h-12 w-full appearance-none truncate rounded-xl bg-surface pl-4 pr-10 text-[16px] shadow-[inset_0_0_0_1px_var(--color-line)] outline-none focus:shadow-[inset_0_0_0_2px_var(--color-accent)]">
          {children}
        </select>
        <ChevronIcon width={18} height={18} className="pointer-events-none absolute right-3.5 top-[15px] text-ink-2" />
      </span>
    </label>
  );
}
