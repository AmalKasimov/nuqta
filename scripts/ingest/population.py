"""Калибровка населения: дасиметрия «сверху вниз» (docs/03 §3).

Контроль — население района P_d (SIAT 246 / toshstat, data/districts_tashkent.csv).
Население здания = P_d * A_b / sum(A_b района), где A_b = footprint * этажи * 0.8.
Meta / Kontur используются только как доли и для сверки (не как абсолюты).

Ограничение: полные здания района в репо нет (только карточка EVOS, 615 зданий). Знаменатель sum(A_b) по району
оценивается по гриду (built_area_m2 — суммарный footprint Overture, apartment_blocks — число многоэтажек) и выборке
многоэтажек карточки; при полной загрузке зданий (scripts/ingest/overture_buildings) заменяется точной суммой.
"""
from __future__ import annotations

import csv
import gzip
import math
import sqlite3
import statistics
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

import pyarrow.parquet as pq
from shapely import wkb

ROOT = Path(__file__).resolve().parents[2]
RESIDENTIAL_CLASSES = {"apartments", "house", "residential", "detached", "terrace"}
LIVING_RATIO = 0.8
M_PER_DEG_LAT = 111_320.0
HOUSEHOLD_SIZE = 4.4  # SIAT 1325, Ташкент
M2_PER_HOUSEHOLD_FACTOR = 0.02  # docs/03 §3 п.5


@dataclass
class Building:
    lat: float
    lon: float
    footprint_m2: float
    cls: str | None
    floors: int | None
    height: float | None
    subtype: str | None = None


@dataclass
class PopulationResult:
    population: float
    buildings_in_radius: int
    residential_in_radius: int
    living_area_m2: float
    district_living_area_m2: float
    warnings: list[str] = field(default_factory=list)


def _kx(lat: float) -> float:
    return M_PER_DEG_LAT * math.cos(math.radians(lat))


def distance_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    lat0 = (lat1 + lat2) / 2
    return math.hypot((lon2 - lon1) * _kx(lat0), (lat2 - lat1) * M_PER_DEG_LAT)


def load_buildings(path: Path) -> list[Building]:
    out: list[Building] = []
    for r in pq.read_table(path).to_pylist():
        g = wkb.loads(r["geometry"])
        c = g.centroid
        area = g.area * _kx(c.y) * M_PER_DEG_LAT
        out.append(Building(c.y, c.x, area, r.get("class"), r.get("num_floors"), r.get("height"), r.get("subtype")))
    return out


def is_residential(b: Building) -> bool:
    if b.cls in RESIDENTIAL_CLASSES:
        return True
    return b.cls is None and b.subtype in (None, "residential") and 40 <= b.footprint_m2 <= 3000


def floors_for(b: Building, neighbours: list[Building]) -> int:
    """num_floors -> height/3 -> медиана по классу в 300 м -> 1 (частный сектор) / 4 (apartments)."""
    if b.floors:
        return b.floors
    if b.height:
        return max(1, round(b.height / 3))
    same = [n.floors for n in neighbours if n.floors and n.cls == b.cls and distance_m(b.lat, b.lon, n.lat, n.lon) <= 300]
    if same:
        return int(statistics.median(same))
    return 4 if b.cls == "apartments" else 1


def living_area(b: Building, neighbours: list[Building]) -> float:
    return b.footprint_m2 * floors_for(b, neighbours) * LIVING_RATIO


def district_living_area_estimate(grid_rows: list[dict], district: str, buildings: list[Building]) -> float:
    """Оценка sum(A_b) района по гриду: (footprint - многоэтажки) * 1 этаж + многоэтажки * средний footprint * медиана этажей карточки."""
    cells = [r for r in grid_rows if r["district"] == district]
    built = sum(float(r["built_area_m2"] or 0) for r in cells)
    n_apt = sum(float(r["apartment_blocks"] or 0) for r in cells)
    apts = [b for b in buildings if b.cls == "apartments"]
    mean_fp = statistics.mean(b.footprint_m2 for b in apts)
    med_floors = statistics.median([b.floors for b in apts if b.floors] or [4])
    return ((built - n_apt * mean_fp) * 1 + n_apt * mean_fp * med_floors) * LIVING_RATIO


def population_in_radius(buildings: list[Building], lat: float, lon: float, radius_m: float, district_pop: float, district_area_m2: float) -> PopulationResult:
    inside = [b for b in buildings if distance_m(lat, lon, b.lat, b.lon) <= radius_m]
    res = [b for b in inside if is_residential(b)]
    area = sum(living_area(b, buildings) for b in res)
    pop = district_pop * area / district_area_m2
    warnings: list[str] = []
    bottom_up = area * M2_PER_HOUSEHOLD_FACTOR * HOUSEHOLD_SIZE
    if abs(bottom_up / pop - 1) > 0.30:
        warnings.append(f"сверка снизу расходится с top-down более чем на 30 %: bottom_up={bottom_up:.0f}, top_down={pop:.0f} (константа 0,02 кв/м² из docs/03 §3 п.5 требует уточнения)")
    return PopulationResult(pop, len(inside), len(res), area, district_area_m2, warnings)


def _read_gz_csv(path: Path) -> list[dict]:
    with gzip.open(path, "rt") as f:
        return list(csv.DictReader(f))


def meta_in_radius(layers: Path, lat: float, lon: float, radius_m: float) -> dict[str, float]:
    """Сумма Meta HRSL (2020) в радиусе и доли женщин / молодёжи 15–24 / детей / 60+ — только доли, не абсолюты."""
    def total(name: str, col: str) -> float:
        s = 0.0
        for r in _read_gz_csv(layers / f"meta_{name}_tashkent.csv.gz"):
            if distance_m(lat, lon, float(r["latitude"]), float(r["longitude"])) <= radius_m:
                s += float(r[col])
        return s
    t = total("total", "population_2020")
    out = {"meta_total": t}
    for name in ("women", "youth", "kids", "elderly"):
        out[f"share_{name}"] = total(name, "population") / t if t else float("nan")
    return out


def kontur_in_radius(gpkg_gz: Path, lat: float, lon: float, radius_m: float) -> float:
    """Сумма Kontur по гексам r8, центр которых в радиусе (сверка; занижает панельные дома)."""
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "k.gpkg"
        with gzip.open(gpkg_gz) as src, open(p, "wb") as dst:
            while chunk := src.read(1 << 20):
                dst.write(chunk)
        con = sqlite3.connect(p)
        total = 0.0
        # слой в EPSG:3857: переводим центр и радиус (масштаб 1/cos(lat))
        R = 6378137.0
        cx = math.radians(lon) * R
        cy = math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) * R
        r3857 = radius_m / math.cos(math.radians(lat))
        for geom, pop in con.execute("select geom, population from population"):
            env = {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}.get((geom[3] >> 1) & 7, 0)
            c = wkb.loads(bytes(geom[8 + env:])).centroid
            if math.hypot(c.x - cx, c.y - cy) <= r3857:
                total += pop
        con.close()
        return total


def load_grid(path: Path = ROOT / "data" / "grid_500m_tashkent.csv") -> list[dict]:
    with open(path) as f:
        return list(csv.DictReader(f))


def load_districts(path: Path = ROOT / "data" / "districts_tashkent.csv") -> dict[str, dict]:
    with open(path) as f:
        return {r["district"]: r for r in csv.DictReader(f)}
