"""Агрегация треков в 15-минутные ряды (docs/07 §B3). События и track_id живут только в памяти:
при смене окна всё состояние треков сбрасывается, наружу уходят только счётчики."""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import datetime, timezone

from .config import LinesZones, to_edge
from .geometry import Point, crossing, in_polygon, side

BUCKET_S = 900
OTHER_MODEL = "другое"
UNKNOWN = "неизвестно"
CAR_CONF_MIN = 0.6  # ниже — «другое»
ATTR_CONF_MIN = 0.7  # ниже — «неизвестно»
MIN_CELL = 5  # ячейки < 5 подавляются
OK_FRAMES_PCT = 70.0  # час с < 70 % кадров — «нет данных»
PARKED_MAX_DISPLACEMENT_PX = 30.0
PARKED_MIN_LIFETIME_S = 60.0
PASSING_MIN_DISPLACEMENT_PX = 80.0  # «проехала» только с реальным смещением; иначе обрывок трека стоящей машины
MIN_TRACK_LIFETIME_S = 1.0  # трек короче — вспышка детекции, в разбивки не идёт
ZONE_MIN_DWELL_S = 1.0  # заход в зону засчитывается после ≥ 1 с внутри подряд (мигание детекций в толпе — не заход)
LINE_BAND_PX = 12.0  # гистерезис: пересечение — только когда точка ушла от линии дальше чем на 12 px (дрожание рамки — не проход)
LINE_BAND_H = {"person": 0.3}  # и дальше 0,3 роста (≈ полметра): кто топчется у линии, никуда не прошёл
LINE_BAND_H_VEHICLE = 0.25
DOOR_BAND_PX, DOOR_BAND_H = 4.0, 0.1  # порог двери: за ним виден шаг-другой, полоса 0,3 роста теряла 53 из 65 проходов (README)
VEHICLES = {"car", "bus", "moto", "truck", "bike"}
CAR_MODELS = {"Spark", "Cobalt", "Nexia 3", "Damas", "Matiz", "Gentra", "Malibu", "Tracker"}


@dataclass(frozen=True)
class Observation:
    ts: float  # секунды с эпохи (UTC)
    track_id: int
    cls: str  # person | car | bus | moto | truck | bike
    pos: Point  # точка опоры: низ рамки по центру
    make_model: str | None = None
    model_conf: float = 0.0
    age_band: str | None = None
    gender: str | None = None
    attr_conf: float = 0.0
    h: float = 0.0  # высота рамки, px: ширина нейтральной полосы у линии


@dataclass
class _Track:
    cls: str
    first_ts: float
    last_ts: float
    first_pos: Point
    last_pos: Point
    best_model: tuple[str, float] | None = None
    best_attr: tuple[str, str, float] | None = None
    zone_entered: dict[str, float] = field(default_factory=dict)  # зона → ts входа (сейчас внутри)
    zones_counted: set[str] = field(default_factory=set)
    crossings_counted: set[str] = field(default_factory=set)  # линии, через которые уже прошёл: один человек — один проход
    line_anchor: dict[str, Point] = field(default_factory=dict)  # линия → последняя позиция вне полосы (уверенная сторона)


@dataclass
class Tables:
    agg_15m: list[dict] = field(default_factory=list)
    agg_people_15m: list[dict] = field(default_factory=list)
    agg_cars_15m: list[dict] = field(default_factory=list)
    measurement_quality_15m: list[dict] = field(default_factory=list)
    suppressed_cells: int = 0

    def as_dict(self) -> dict:
        return {
            "agg_15m": self.agg_15m,
            "agg_people_15m": self.agg_people_15m,
            "agg_cars_15m": self.agg_cars_15m,
            "measurement_quality_15m": self.measurement_quality_15m,
        }


def percentile(values: list[float], q: float) -> float | None:
    """Nearest-rank: q в [0, 100]."""
    if not values:
        return None
    s = sorted(values)
    return round(s[max(math.ceil(q / 100 * len(s)) - 1, 0)], 1)


def iso(ts: float) -> str:
    return datetime.fromtimestamp(ts, tz=timezone.utc).isoformat().replace("+00:00", "Z")


class Aggregator:
    def __init__(self, measurement_id: str, camera_id: str, lz: LinesZones, *, min_cell: int = MIN_CELL, bucket_s: int = BUCKET_S):
        self.measurement_id, self.camera_id, self.lz = measurement_id, camera_id, lz
        self._lines = [to_edge(ln, lz.width, lz.height) for ln in lz.lines]
        self.min_cell, self.bucket_s = min_cell, bucket_s
        self.tables = Tables()
        self._bucket: int | None = None
        self._tracks: dict[int, _Track] = {}
        self._reset_bucket_counters()

    # ---- состояние окна ----
    def _reset_bucket_counters(self) -> None:
        self._passes: dict[tuple[str, str, str], int] = {}  # (line|zone, class, direction) → count
        self._dwell: dict[tuple[str, str], list[float]] = {}  # (zone, class) → dwell секунды
        self._people: dict[tuple[str, str], int] = {}
        self._cars: dict[tuple[str, str], int] = {}
        self._frames_total = 0
        self._frames_ok = 0
        self._first_ts: float | None = None
        self._last_ts: float | None = None

    def _roll(self, ts: float) -> None:
        bucket = int(ts // self.bucket_s) * self.bucket_s
        if self._bucket is None:
            self._bucket = bucket
        elif bucket > self._bucket:
            self._flush()
            self._bucket = bucket
        elif bucket < self._bucket:
            raise ValueError("timestamps must not go backwards across 15-min windows")

    # ---- вход ----
    def record_frame(self, ts: float, processed: bool = True) -> None:
        self._roll(ts)
        self._frames_total += 1
        self._frames_ok += 1 if processed else 0
        self._first_ts = ts if self._first_ts is None else self._first_ts
        self._last_ts = ts

    def observe(self, o: Observation) -> None:
        self._roll(o.ts)
        tr = self._tracks.get(o.track_id)
        if tr is None:
            tr = self._tracks[o.track_id] = _Track(o.cls, o.ts, o.ts, o.pos, o.pos)
        if o.make_model is not None and (tr.best_model is None or o.model_conf > tr.best_model[1]):
            tr.best_model = (o.make_model, o.model_conf)
        if o.age_band is not None and o.gender is not None and (tr.best_attr is None or o.attr_conf > tr.best_attr[2]):
            tr.best_attr = (o.age_band, o.gender, o.attr_conf)

        for ln in self._lines:
            # Проход = из-за полосы с одной стороны за полосу с другой. Вернулся или ходит туда-сюда — это тот же человек.
            length = ((ln.b[0] - ln.a[0]) ** 2 + (ln.b[1] - ln.a[1]) ** 2) ** 0.5 or 1.0
            if ln.door and tr.cls == "person":
                band = max(DOOR_BAND_PX, DOOR_BAND_H * o.h)
            else:
                band = max(LINE_BAND_PX, LINE_BAND_H.get(tr.cls, LINE_BAND_H_VEHICLE) * o.h)
            # Машина за кадр проскакивает полосу целиком и может пропасть сразу за линией: её засчитываем сразу.
            step = abs(side(ln.a, ln.b, o.pos) - side(ln.a, ln.b, tr.last_pos)) / length
            if abs(side(ln.a, ln.b, o.pos)) / length < band and not (tr.cls in VEHICLES and step >= band):
                continue
            anchor = tr.line_anchor.get(ln.id)
            d = crossing(ln.a, ln.b, anchor, o.pos) if anchor is not None else None
            if d and ln.id not in tr.crossings_counted:
                tr.crossings_counted.add(ln.id)
                self._bump((ln.id, tr.cls, d))
            tr.line_anchor[ln.id] = o.pos
        for z in self.lz.zones:
            inside = in_polygon(z.polygon, o.pos)
            if inside:
                t0 = tr.zone_entered.setdefault(z.id, o.ts)
                if z.id not in tr.zones_counted and o.ts - t0 >= ZONE_MIN_DWELL_S:
                    tr.zones_counted.add(z.id)
                    self._bump((z.id, tr.cls, "enter"))
            elif z.id in tr.zone_entered:
                stay = o.ts - tr.zone_entered.pop(z.id)
                if stay >= ZONE_MIN_DWELL_S:
                    self._dwell.setdefault((z.id, tr.cls), []).append(stay)
        tr.last_ts, tr.last_pos = o.ts, o.pos

    def _bump(self, key: tuple[str, str, str]) -> None:
        self._passes[key] = self._passes.get(key, 0) + 1

    # ---- выход ----
    def _flush(self) -> None:
        if self._bucket is None:
            return
        ts = iso(self._bucket)
        for tr in self._tracks.values():
            for zid, t0 in tr.zone_entered.items():
                if tr.last_ts - t0 >= ZONE_MIN_DWELL_S:
                    self._dwell.setdefault((zid, tr.cls), []).append(tr.last_ts - t0)
            if tr.last_ts - tr.first_ts < MIN_TRACK_LIFETIME_S:
                continue
            if tr.cls == "person":
                age, gender = (tr.best_attr[0], tr.best_attr[1]) if tr.best_attr and tr.best_attr[2] >= ATTR_CONF_MIN else (UNKNOWN, UNKNOWN)
                self._people[(age, gender)] = self._people.get((age, gender), 0) + 1
            elif tr.cls in VEHICLES:
                model = OTHER_MODEL
                if tr.cls == "car" and tr.best_model and tr.best_model[1] >= CAR_CONF_MIN and tr.best_model[0] in CAR_MODELS:
                    model = tr.best_model[0]
                moved = ((tr.last_pos[0] - tr.first_pos[0]) ** 2 + (tr.last_pos[1] - tr.first_pos[1]) ** 2) ** 0.5
                if moved >= PASSING_MIN_DISPLACEMENT_PX:
                    state = "passing"
                elif moved < PARKED_MAX_DISPLACEMENT_PX and tr.last_ts - tr.first_ts >= PARKED_MIN_LIFETIME_S:
                    state = "parked"
                else:
                    continue  # короткий неподвижный обрывок (смена track_id) — не считаем
                key = (model, state)
                self._cars[key] = self._cars.get(key, 0) + 1

        for (where, cls, direction), n in sorted(self._passes.items()):
            dw = self._dwell.get((where, cls), []) if direction == "enter" else []
            self.tables.agg_15m.append({
                "measurement_id": self.measurement_id, "camera_id": self.camera_id, "line_or_zone_id": where, "ts_15m": ts,
                "class": cls, "direction": direction, "count": n, "dwell_p50": percentile(dw, 50), "dwell_p90": percentile(dw, 90),
            })
        for (age, gender), n in sorted(self._people.items()):
            if n < self.min_cell:
                self.tables.suppressed_cells += 1
                continue
            self.tables.agg_people_15m.append({"measurement_id": self.measurement_id, "ts_15m": ts, "age_band": age, "gender": gender, "count": n})
        for (model, state), n in sorted(self._cars.items()):
            self.tables.agg_cars_15m.append({"measurement_id": self.measurement_id, "ts_15m": ts, "make_model": model, "parked_or_passing": state, "count": n})

        pct = 100.0 * self._frames_ok / self._frames_total if self._frames_total else 0.0
        span = (self._last_ts - self._first_ts) if self._first_ts is not None and self._last_ts is not None else 0.0
        fps = round((self._frames_total - 1) / span, 2) if span > 0 and self._frames_total > 1 else 0.0
        self.tables.measurement_quality_15m.append({
            "measurement_id": self.measurement_id, "camera_id": self.camera_id, "ts_15m": ts, "fps": fps,
            "frames_processed_pct": round(pct, 1), "camera_ok": pct >= OK_FRAMES_PCT,
            "covered_pct": round(min(100.0, 100.0 * span / self.bucket_s), 1),  # включили посреди окна — окно неполное
        })
        self._tracks.clear()  # track_id живёт только внутри окна
        self._reset_bucket_counters()

    def live_counts(self) -> dict[tuple[str, str, str], int]:
        """Счётчики текущего окна (для лога в консоль), без треков."""
        return dict(self._passes)

    def finish(self) -> Tables:
        self._flush()
        self._bucket = None
        return self.tables
