import type { ComponentKey, Format, SourceRef } from "@nuqta/contracts";
import { percentileRanks } from "./percentile";
import { COMPONENT_KEYS, type Cell, type ComponentValue } from "./types";

const ASOF = "2026-12-16";
export const COMPONENT_SOURCES: Record<ComponentKey, SourceRef> = {
  resident: { id: "overture-buildings", name: "Overture Maps, buildings (застроенная площадь в 1,5 км)", asOf: ASOF },
  daytime: { id: "overture-places", name: "Overture Maps, places (офисы, вузы, ТЦ, транспорт в 1,5 км)", asOf: ASOF },
  pyatak: { id: "overture-places", name: "Overture Maps, places (общепит в ячейке)", asOf: ASOF },
  wealth: { id: "siat-3377", name: "SIAT, зарплата МСБ по району", asOf: "2025" },
  momentum: { id: "siat-2157", name: "SIAT, субъекты торговли и новые МСБ", asOf: "2026" },
  competition: { id: "overture-places", name: "Overture Maps, places (тот же формат в ячейке)", asOf: ASOF },
};

/** Какой счётчик Overture считаем конкурентами формата. pharmacy/minimarket — прокси (отдельных категорий в CSV нет). */
export const COMPETITOR_COLUMN: Record<Format, { col: string; unit: string }> = {
  coffee: { col: "coffee_cafe", unit: "кафе и кофеен в ячейке" },
  lavash: { col: "fast_food", unit: "фастфуд-точек в ячейке" },
  pharmacy: { col: "health", unit: "медицинских точек в ячейке (прокси аптек)" },
  minimarket: { col: "retail_anchor", unit: "торговых точек в ячейке (прокси минимаркетов)" },
};

export type CsvRow = Record<string, string>;

export function parseCsv(text: string): CsvRow[] {
  const lines = text.split(/\r?\n/).filter((l) => l.length > 0);
  const split = (line: string): string[] => {
    const out: string[] = [];
    let cur = "";
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (q) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === ",") { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const head = split(lines[0] ?? "");
  return lines.slice(1).map((l) => {
    const v = split(l);
    return Object.fromEntries(head.map((h, i) => [h, v[i] ?? ""]));
  });
}

const num = (s: string | undefined): number | null => (s === undefined || s === "" || Number.isNaN(Number(s)) ? null : Number(s));
const n0 = (s: string | undefined): number => num(s) ?? 0;

/** Сырые значения компонентов из строки грида (формулы docs/03 §4). */
export function rawComponents(r: CsvRow): Record<Exclude<ComponentKey, "competition">, number | null> {
  return {
    resident: num(r.built_area_m2_1500m),
    daytime: n0(r.office_1500m) + 1.5 * n0(r.education_1500m) + n0(r.retail_anchor_1500m) + 0.5 * n0(r.health_1500m) + 0.5 * n0(r.hotel_1500m) + 2 * n0(r.transit_1500m),
    pyatak: num(r.food_all),
    wealth: num(r.avg_monthly_wage_msb_mln),
    momentum: num(r.trade_growth_pct),
  };
}

const UNITS: Record<ComponentKey, string> = {
  resident: "м² застройки в 1,5 км",
  daytime: "индекс дневного потока",
  pyatak: "точек общепита в ячейке",
  wealth: "млн сум/мес (зарплата МСБ района)",
  momentum: "% роста торговых субъектов района",
  competition: "",
};

/**
 * Ячейки из data/grid_500m_tashkent.csv. Пустые ячейки (без score) отбрасываем.
 * precomputed=true: процентили первых пяти компонент и конкуренции кофе берём из s_* колонок (контроль docs/08 §3);
 * иначе считаем percentileRanks по сырым значениям всех ячеек города.
 */
export function cellsFromGridRows(rows: CsvRow[], opts: { precomputed?: boolean } = {}): Cell[] {
  const live = rows.filter((r) => r.score !== "" && r.s_resident !== "");
  const raws = live.map(rawComponents);
  const computed = Object.fromEntries(
    (["resident", "daytime", "pyatak", "wealth", "momentum"] as const).map((k) => [k, percentileRanks(raws.map((x) => x[k] ?? 0))]),
  ) as Record<string, number[]>;
  const competitors = Object.fromEntries(
    (Object.keys(COMPETITOR_COLUMN) as Format[]).map((f) => {
      const vals = live.map((r) => n0(r[COMPETITOR_COLUMN[f].col]));
      return [f, { vals, pct: percentileRanks(vals) }];
    }),
  ) as Record<Format, { vals: number[]; pct: number[] }>;

  return live.map((r, i) => {
    const base = Object.fromEntries(
      (["resident", "daytime", "pyatak", "wealth", "momentum"] as const).map((k) => {
        const pct = opts.precomputed ? n0(r[`s_${k}`]) : computed[k]![i]!;
        const v: ComponentValue = { percentile: pct, raw: raws[i]![k], rawUnit: UNITS[k], source: COMPONENT_SOURCES[k] };
        return [k, v];
      }),
    ) as Record<Exclude<ComponentKey, "competition">, ComponentValue>;
    const byFormat = Object.fromEntries(
      (Object.keys(COMPETITOR_COLUMN) as Format[]).map((f) => {
        const pct = f === "coffee" && opts.precomputed ? n0(r.s_competition) : competitors[f].pct[i]!;
        const comp: ComponentValue = { percentile: pct, raw: competitors[f].vals[i]!, rawUnit: COMPETITOR_COLUMN[f].unit, source: COMPONENT_SOURCES.competition };
        return [f, { ...base, competition: comp } as Record<ComponentKey, ComponentValue>];
      }),
    ) as Record<Format, Record<ComponentKey, ComponentValue>>;
    return { id: r.cell_id!, district: r.district!, lat: Number(r.lat), lon: Number(r.lon), components: byFormat };
  });
}

export function cellsFromGridCsv(text: string, opts: { precomputed?: boolean } = {}): Cell[] {
  return cellsFromGridRows(parseCsv(text), opts);
}

export { COMPONENT_KEYS };
