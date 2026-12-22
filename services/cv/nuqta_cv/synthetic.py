"""Профиль --synthetic: детерминированный поток без видео и без модели. Результат ВСЕГДА помечается demo: true.
Нужен, пока нет ролика services/cv/samples/demo.mp4, и для тестов конвейера."""
from __future__ import annotations

import random
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime

from .aggregate import Observation
from .config import LinesZones
from .geometry import Point

# Профиль людей/час по часам с 07:00 (форма суточного профиля демо-замера, docs/08 §3).
HOURLY_PROFILE = [218, 445, 514, 475, 485, 574, 633, 583, 554, 603, 732, 949, 880, 801, 613, 455, 326]
CAR_SHARES = [("Cobalt", 0.24), ("Spark", 0.21), ("Nexia 3", 0.14), ("Damas", 0.1), ("Gentra", 0.08), ("Matiz", 0.07), ("Malibu 2", 0.05), ("Tracker", 0.04)]
AGE_BANDS = ["15-24", "25-44", "45-64", "65+"]
FPS = 5.0


@dataclass
class _Walker:
    track_id: int
    cls: str
    waypoints: list[tuple[float, Point]]  # (время от старта, точка)
    model: tuple[str, float] | None = None
    attrs: tuple[str, str, float] | None = None

    @property
    def t0(self) -> float:
        return self.waypoints[0][0]

    @property
    def t1(self) -> float:
        return self.waypoints[-1][0]

    def at(self, t: float) -> Point:
        wp = self.waypoints
        for (ta, pa), (tb, pb) in zip(wp, wp[1:]):
            if ta <= t <= tb:
                k = 0.0 if tb == ta else (t - ta) / (tb - ta)
                return (pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k)
        return wp[-1][1]


def _centroid(poly: list[Point]) -> Point:
    return (sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly))


def _pick(rng: random.Random, pairs: list[tuple[str, float]]) -> str:
    x, acc = rng.random() * sum(w for _, w in pairs), 0.0
    for name, w in pairs:
        acc += w
        if x <= acc:
            return name
    return pairs[-1][0]


def build_walkers(lz: LinesZones, start: datetime, minutes: int, seed: int) -> list[_Walker]:
    rng = random.Random(seed)
    zones = {z.id: _centroid(z.polygon) for z in lz.zones}
    w, h = lz.width, lz.height
    out: list[_Walker] = []
    tid = 0
    for minute in range(minutes):
        hour_idx = min(max((start.hour * 60 + start.minute + minute) // 60 - 7, 0), len(HOURLY_PROFILE) - 1)
        rate = HOURLY_PROFILE[hour_idx] / 60.0
        for _ in range(int(rate) + (1 if rng.random() < rate - int(rate) else 0)):
            tid += 1
            t0 = minute * 60 + rng.random() * 60
            ltr = rng.random() < 0.5
            y = h * (0.85 + 0.07 * rng.random())  # ниже зон: просто прохожие
            xs, xe = (0.0, float(w)) if ltr else (float(w), 0.0)
            speed = 130 + 40 * rng.random()  # px/с
            mid = w * (0.5 + 0.1 * (rng.random() - 0.5))
            pts: list[Point] = [(xs, y), (mid, y)]
            roll = rng.random()
            if "entrance" in zones and roll < 0.18:
                pts.append(zones["entrance"])
            elif "food_cluster" in zones and roll < 0.32:
                pts.append(zones["food_cluster"])
            pts.append((xe, y))
            t, wp = t0, [(t0, pts[0])]
            for a, b in zip(pts, pts[1:]):
                dist = ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) ** 0.5
                t += dist / speed
                wp.append((t, b))
                if b in zones.values():  # постоит в зоне
                    t += 5 + 20 * rng.random()
                    wp.append((t, b))
            attrs = (rng.choice(AGE_BANDS), rng.choice(["m", "f"]), 0.45 + 0.5 * rng.random())
            out.append(_Walker(tid, "person", wp, attrs=attrs))
        # машины: ~4 в минуту, быстрее пешеходов, верхняя полоса кадра
        for _ in range(4 if rng.random() < 0.9 else 3):
            tid += 1
            t0 = minute * 60 + rng.random() * 60
            ltr = rng.random() < 0.5
            y = h * 0.2
            a, b = (0.0, float(w)) if ltr else (float(w), 0.0)
            dur = w / (400 + 150 * rng.random())
            model = (_pick(rng, CAR_SHARES), 0.4 + 0.55 * rng.random())
            out.append(_Walker(tid, "car", [(t0, (a, y)), (t0 + dur, (b, y))], model=model))
    return out


def stream(lz: LinesZones, start: datetime, minutes: int, seed: int = 7) -> Iterator[tuple[float, list[Observation]]]:
    """Кадр за кадром: (ts, наблюдения в кадре). Весь поток живёт в памяти по одному кадру."""
    walkers = sorted(build_walkers(lz, start, minutes, seed), key=lambda x: x.t0)
    base = start.timestamp()
    frames = int(minutes * 60 * FPS)
    nxt, active = 0, []
    for i in range(frames):
        t = i / FPS
        while nxt < len(walkers) and walkers[nxt].t0 <= t:
            active.append(walkers[nxt])
            nxt += 1
        active = [a for a in active if a.t1 >= t]
        obs = [
            Observation(
                base + t, a.track_id, a.cls, a.at(t),
                make_model=a.model[0] if a.model else None, model_conf=a.model[1] if a.model else 0.0,
                age_band=a.attrs[0] if a.attrs else None, gender=a.attrs[1] if a.attrs else None, attr_conf=a.attrs[2] if a.attrs else 0.0,
            )
            for a in active
            if a.t0 <= t <= a.t1
        ]
        yield base + t, obs
