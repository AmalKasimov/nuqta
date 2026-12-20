"""Население каждой ячейки грида 500 м: та же дасиметрия «сверху вниз» (docs/03 §3), но на уровне ячеек.
pop_c = P_d * L_c / sum(L_c района), L_c = (other_res_c + apt_c * mean_fp * med_floors) * 0.8 (mean_fp, med_floors — по многоэтажкам карточки EVOS).
Только жильё (аудит 20.12, п. 12): прежде other_c = built_c - apt_c * mean_fp брался целиком, и склады с цехами получали людей
(максимум населения — промзона Янгихаёт: 49 зданий по ~4 000 м²). Классов зданий по всему городу в репо нет (только счётчики
грида), поэтому применяем к ячейке то же правило, что population.is_residential к зданию без класса: жильё — до RES_FOOTPRINT_MAX_M2
(3 000 м²). Если средняя площадь прочих зданий ячейки (other_c / (n_c - apt_c)) больше — это склады и цеха, other_res_c = 0;
иначе other_res_c = other_c. Многоэтажки (class=apartments) — жильё всегда. Потолок «дома» (2 × медиана, ≈ 390 м²) не годится:
в Чиланзаре советские пятиэтажки в Overture без класса, средняя площадь 1 400–2 300 м², их бы срезало.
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


RES_FOOTPRINT_MAX_M2 = 3000.0  # тот же потолок, что population.is_residential для здания без класса


def living_estimate(row: dict, mean_fp: float, med_floors: float) -> float:
    """Жилая площадь ячейки: многоэтажки × этажи + прочая застройка, если её средняя площадь на здание как у жилья (≤ 3 000 м²)."""
    built = float(row["built_area_m2"] or 0)
    n_apt = float(row["apartment_blocks"] or 0)
    n_other = max(float(row["buildings"] or 0) - n_apt, 0.0)
    other = max(built - n_apt * mean_fp, 0.0)
    other_res = other if n_other > 0 and other / n_other <= RES_FOOTPRINT_MAX_M2 else 0.0
    return (other_res + n_apt * mean_fp * med_floors) * LIVING_RATIO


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
    card = load_buildings(ROOT / "data" / "layers" / "overture_buildings_card_evos_chilanzar.parquet")
    apts = [b for b in card if b.cls == "apartments"]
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
    print(f"wrote {OUT} (mean_fp={mean_fp:.0f} m2, med_floors={med_floors}, residential footprint max={RES_FOOTPRINT_MAX_M2:.0f} m2)")


if __name__ == "__main__":
    main()
