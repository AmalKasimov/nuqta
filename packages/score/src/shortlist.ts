import type { Format } from "@nuqta/contracts";
import { dailyOf, scoreCell } from "./score";
import type { Cell, FormatWeights, ScoredCell, ShortlistEntry, ShortlistQuery } from "./types";
import { FORMAT_WEIGHTS } from "./weights";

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
  return cells
    .filter((c) => !districts || districts.includes(c.district.toLowerCase()))
    .filter((c) => q.rentMaxUsd === undefined || c.rentUsd == null || c.rentUsd <= q.rentMaxUsd)
    .filter((c) => !q.near || distanceM(q.near.lat, q.near.lon, c.lat, c.lon) <= q.near.radiusM)
    .map((c) => scoreCell(c, q.format, table))
    .sort(compareScored);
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
  const rentKnown = new Map(cells.map((c) => [c.id, c.rentUsd != null]));
  return picked.map((s, i) => {
    const byContribution = [...s.components].sort((a, b) => b.contribution - a.contribution);
    const prev = picked[i - 1];
    const tied = prev && prev.score === s.score && dailyOf(prev) > dailyOf(s) ? prev.cellId : undefined;
    return {
      ...s,
      rank: i + 1,
      reasonInputs: {
        topComponents: byContribution.slice(0, 2).map((c) => c.key),
        weakestComponent: [...s.components].sort((a, b) => a.contribution / (a.weight || 1) - b.contribution / (b.weight || 1))[0]!.key,
        ...(tied ? { tiedWith: tied, tieBrokenBy: "daytime" as const } : {}),
        ...(pinnedIds.has(s.cellId) && missing.some((m) => m.cellId === s.cellId) ? { pinned: true } : {}),
        rentKnown: rentKnown.get(s.cellId) ?? false,
      },
    };
  });
}
