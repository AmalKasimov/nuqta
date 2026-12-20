import { cx, useLocale } from "@nuqta/ui-kit";
import type { Fact } from "@nuqta/contracts";
import { CardEnter } from "@/components/motion";
import { factValue } from "../format";
import { factIcon } from "../icons";
import { usePlaceLabels } from "@/components/place/usePlaceLabels";
import { formatAsOf } from "@/components/place/format";

const tone = { good: "bg-success-soft text-success-ink", bad: "bg-danger-soft text-danger", neutral: "bg-sunken text-ink-2" } as const;
const toneText = { good: "text-success-ink", bad: "text-danger", neutral: "text-ink-2" } as const;

/**
 * Факты карточки: значение крупно, подпись, метка («выше среднего по району») — всё из API.
 * compact: плотная строка как на рефе S5 — иконка 36, метка строкой текста под значением (без плашки).
 */
export function FactList({ facts, start = 0, compact = false }: { facts: Fact[]; start?: number; compact?: boolean }) {
  const L = usePlaceLabels();
  if (compact)
    return (
      <ul data-block="facts" className="flex flex-col">
        {facts.map((f, i) => (
          <CardEnter key={`${f.label}-${i}`} index={start + i}>
            <li className={cx("flex items-center gap-3 py-1", start + i > 0 && "border-t border-line")}>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-row bg-accent-soft text-accent">{factIcon(f.source.id)}</span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-[16px] font-medium leading-5">
                  <span className="tabular-nums">{factValue(f)}</span> <span className="font-normal text-ink-2">· {L.plain(f.label)}</span>
                </span>
                {f.tag && <span className={cx("text-[13px] leading-[18px]", toneText[f.tag.tone])}>{L.plain(f.tag.text)}</span>}
              </span>
            </li>
          </CardEnter>
        ))}
      </ul>
    );
  return (
    <ul data-block="facts" className="flex flex-col">
      {facts.map((f, i) => (
        <CardEnter key={`${f.label}-${i}`} index={start + i}>
          <li className={cx("flex items-start gap-3 py-3", i > 0 && "border-t border-line")}>
            <span className="flex size-10 shrink-0 items-center justify-center rounded-row bg-accent-soft text-accent">{factIcon(f.source.id)}</span>
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="text-[17px] font-medium leading-snug">
                <span className="tabular-nums">{factValue(f)}</span> <span className="font-normal text-ink-2">· {L.plain(f.label)}</span>
              </span>
              {f.tag && <span className={cx("self-start rounded-pill px-2.5 py-0.5 text-[13px] font-medium", tone[f.tag.tone])}>{L.plain(f.tag.text)}</span>}
            </span>
          </li>
        </CardEnter>
      ))}
    </ul>
  );
}

/** Источники фактов одной строкой (без повторов): «Overture Maps, places (16 декабря 2026)». */
export function Sources({ facts, label }: { facts: Fact[]; label: string }) {
  const locale = useLocale();
  const seen = new Map<string, string>();
  for (const f of facts) if (!seen.has(f.source.id)) seen.set(f.source.id, `${f.source.name} (${formatAsOf(f.source.asOf, locale)})`);
  if (!seen.size) return null;
  return (
    <p className="text-[12px] leading-snug text-ink-3">
      {label}: {[...seen.values()].join(" · ")}
    </p>
  );
}
