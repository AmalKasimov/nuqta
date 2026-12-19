"""Население каждой ячейки грида 500 м: та же дасиметрия «сверху вниз» (docs/03 §3), но на уровне ячеек.
pop_c = P_d * L_c / sum(L_c района), L_c = ((built_c - apt_c * mean_fp) + apt_c * mean_fp * med_floors) * 0.8 —
та же оценка жилой площади, что district_living_area_estimate (mean_fp, med_floors — по многоэтажкам карточки EVOS).
Доли женщин и 15–24 — средние Meta по ячейке. Пишет data/raw/derived/cell_population.csv.
Запуск: .venv/bin/python scripts/ingest/cell_population.py
"""
from __future__ import annotations

import csv
import gzip
import statistics
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from population import LIVING_RATIO, ROOT, load_buildings, load_districts, load_grid  # noqa: E402

OUT = ROOT / "data" / "raw" / "derived" / "cell_population.csv"
HALF = 0.0025  # полуширина ячейки по широте, градусы (500 м)


def living_estimate(row: dict, mean_fp: float, med_floors: float) -> float:
    built = float(row["built_area_m2"] or 0)
    n_apt = float(row["apartment_blocks"] or 0)
    return max(((built - n_apt * mean_fp) + n_apt * mean_fp * med_floors) * LIVING_RATIO, 0.0)


LAT_STEP, LON_STEP = 0.0045, 0.006  # шаг грида 500 м (центры ячеек)


def cell_index(grid: list[dict]):
    lat0, lon0 = float(grid[0]["lat"]), float(grid[0]["lon"])
    cells = {(round((float(g["lat"]) - lat0) / LAT_STEP), round((float(g["lon"]) - lon0) / LON_STEP)): g["cell_id"] for g in grid}
    return lambda lat, lon: cells.get((round((lat - lat0) / LAT_STEP), round((lon - lon0) / LON_STEP)))


def meta_sum(name: str, locate) -> dict[str, float]:
    """Сумма слоя Meta по ячейкам. total: lat, lon, pop2015, pop2020 (берём 2020); остальные: lat, lon, population."""
    out: dict[str, float] = defaultdict(float)
    with gzip.open(ROOT / "data" / "layers" / f"meta_{name}_tashkent.csv.gz", "rt") as f:
        r = csv.reader(f)
        next(r)
        for a in r:
            cid = locate(float(a[0]), float(a[1]))
            if cid:
                out[cid] += float(a[-1] or 0)
    return out


def meta_shares(grid: list[dict]) -> dict[str, dict[str, float]]:
    """Доли Meta по ячейке: сумма слоя / сумма total (слои на разных сетках точек — делим суммы, не точки)."""
    locate = cell_index(grid)
    total, women, youth = (meta_sum(n, locate) for n in ("total", "women", "youth"))
    return {cid: {"women": min(women[cid] / t, 1.0), "youth": min(youth[cid] / t, 1.0)} for cid, t in total.items() if t > 50}


def main() -> None:
    grid = load_grid()
    districts = load_districts()
    apts = [b for b in load_buildings(ROOT / "data" / "layers" / "overture_buildings_card_evos_chilanzar.parquet") if b.cls == "apartments"]
    mean_fp = statistics.mean(b.footprint_m2 for b in apts)
    med_floors = statistics.median([b.floors for b in apts if b.floors] or [4])
    living = {g["cell_id"]: living_estimate(g, mean_fp, med_floors) for g in grid}
    per_district: dict[str, float] = defaultdict(float)
    for g in grid:
        per_district[g["district"]] += living[g["cell_id"]]
    shares = meta_shares(grid)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with open(OUT, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["cell_id", "population", "women_share", "youth_share"])
        for g in grid:
            d = districts.get(g["district"])
            denom = per_district[g["district"]]
            pop = float(d["population_k"]) * 1000 * living[g["cell_id"]] / denom if d and denom > 0 else ""
            s = shares.get(g["cell_id"], {})
            w.writerow([g["cell_id"], f"{pop:.0f}" if pop != "" else "", f"{s['women']:.4f}" if s else "", f"{s['youth']:.4f}" if s else ""])
    print(f"wrote {OUT} (mean_fp={mean_fp:.0f} m2, med_floors={med_floors})")


if __name__ == "__main__":
    main()
