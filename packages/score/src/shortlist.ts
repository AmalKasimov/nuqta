import type { Format } from "@nuqta/contracts";
import { dailyOf, scoreCell } from "./score";
import type { Cell, FormatWeights, ScoredCell, ShortlistEntry, ShortlistQuery } from "./types";
import { FORMAT_DEFAULT_AREA_M2, FORMAT_WEIGHTS } from "./weights";

/** Оценка аренды $/мес для запроса: ставка $/м² рядом × площадь; null — данных об аренде нет. */
export function rentEstimateUsd(c: Pick<Cell, "rentUsdM2">, format: Format, areaM2?: number): number | null {
  return c.rentUsdM2 == null ? null : c.rentUsdM2 * (areaM2 ?? FORMAT_DEFAULT_AREA_M2[format]);
}

function distanceM(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const R = 6371008.8;
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLon = (bLon - aLon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Порядок: точный скор ↓; при равенстве — дневной поток ↓, затем id. Равенство округлённых (76 и 76) отмечается в reasonInputs. */
export function compareScored(a: ScoredCell, b: ScoredCell): number {
  if (a.scoreExact !== b.scoreExact) return b.scoreExact - a.scoreExact;
  const d = dailyOf(b) - dailyOf(a);
  if (d !== 0) return d;
  return a.cellId < b.cellId ? -1 : 1;
}

export function rankCells(cells: readonly Cell[], q: Omit<ShortlistQuery, "limit" | "pinned">, table: Record<Format, FormatWeights> = FORMAT_WEIGHTS): ScoredCell[] {
  const districts = q.districts?.map((d) => d.toLowerCase());
  const rentOf = new Map(cells.map((c) => [c.id, c.rentUsdM2 != null]));
  // С бюджетом: места, про которые известно, что они в бюджет влезают (объявления рядом или оценка по району), — выше мест без данных об аренде (QA 20.12, п. 4).
  const rentRank = (s: ScoredCell) => (q.rentMaxUsd !== undefined && !rentOf.get(s.cellId) ? 1 : 0);
  return cells
    // Данных нет совсем (жители неизвестны, в 500 м ни одной точки) — не рекомендуем (QA 20.12, п. 5).
    .filter((c) => !c.noData)
    .filter((c) => !districts || districts.includes(c.district.toLowerCase()))
    // Нет данных об аренде — место остаётся, но в reasonInputs.rentKnown = false: UI подписывает «нет данных об аренде».
    .filter((c) => {
      if (q.rentMaxUsd === undefined) return true;
      const est = rentEstimateUsd(c, q.format, q.areaM2);
      return est === null || est <= q.rentMaxUsd;
    })
    .filter((c) => !q.near || distanceM(q.near.lat, q.near.lon, c.lat, c.lon) <= q.near.radiusM)
    .map((c) => scoreCell(c, q.format, table))
    .sort((a, b) => rentRank(a) - rentRank(b) || compareScored(a, b));
}

/** Шорт-лист для API (`POST /api/shortlists`). Ячейки без процентилей (пустые) в выдачу не берём. */
export function shortlist(cells: readonly Cell[], q: ShortlistQuery, table: Record<Format, FormatWeights> = FORMAT_WEIGHTS): ShortlistEntry[] {
  const limit = q.limit ?? 4;
  const ranked = rankCells(cells, q, table);
  let picked = ranked.slice(0, limit);
  const pinnedIds = new Set(q.pinned ?? []);
  const missing = ranked.filter((r) => pinnedIds.has(r.cellId) && !picked.some((p) => p.cellId === r.cellId));
  if (missing.length) {
    const keep = picked.filter((p) => pinnedIds.has(p.cellId));
    const free = picked.filter((p) => !pinnedIds.has(p.cellId));
    picked = [...keep, ...free.slice(0, Math.max(0, limit - keep.length - missing.length)), ...missing].slice(0, limit).sort(compareScored);
  }
  const rentKnown = new Map(cells.map((c) => [c.id, c.rentUsdM2 != null && !c.rentEstimated]));
  const rentEstimated = new Set(cells.filter((c) => c.rentUsdM2 != null && c.rentEstimated).map((c) => c.id));
  return picked.map((s, i) => {
    const byContribution = [...s.components].sort((a, b) => b.contribution - a.contribution);
    const prev = picked[i - 1];
    // Равные округлённые скоры: ниже либо точный скор, либо (точные равны) дневной поток — подпись говорит, что именно.
    const tieBrokenBy = !prev || prev.score !== s.score ? undefined
      : prev.scoreExact > s.scoreExact ? ("exact" as const)
      : dailyOf(prev) > dailyOf(s) ? ("daytime" as const) : undefined;
    const tied = tieBrokenBy ? prev!.cellId : undefined;
    return {
      ...s,
      rank: i + 1,
      reasonInputs: {
        topComponents: byContribution.slice(0, 2).map((c) => c.key),
        weakestComponent: [...s.components].sort((a, b) => a.contribution / (a.weight || 1) - b.contribution / (b.weight || 1))[0]!.key,
        ...(tied ? { tiedWith: tied, tieBrokenBy } : {}),
        ...(pinnedIds.has(s.cellId) && missing.some((m) => m.cellId === s.cellId) ? { pinned: true } : {}),
        rentKnown: rentKnown.get(s.cellId) ?? false,
        ...(rentEstimated.has(s.cellId) ? { rentEstimated: true } : {}),
      },
    };
  });
}
