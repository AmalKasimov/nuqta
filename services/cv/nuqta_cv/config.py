"""Линии и зоны из lines_zones.json (docs/07 §B5)."""
from __future__ import annotations

import json
from dataclasses import dataclass, replace
from pathlib import Path

from .geometry import Point


@dataclass(frozen=True)
class Line:
    id: str
    label: str
    a: Point
    b: Point
    door: bool = False  # линия на пороге: полоса уже, см. DOOR_BAND_H в aggregate.py


@dataclass(frozen=True)
class Zone:
    id: str
    label: str
    polygon: list[Point]


@dataclass(frozen=True)
class LinesZones:
    lines: list[Line]
    zones: list[Zone]
    width: int
    height: int


def load_lines_zones(path: str | Path) -> LinesZones:
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    frame = raw.get("frame", {})
    lines = [Line(l["id"], l.get("label", l["id"]), tuple(l["a"]), tuple(l["b"]), l.get("kind") == "door") for l in raw.get("lines", [])]
    zones = [Zone(z["id"], z.get("label", z["id"]), [tuple(p) for p in z["polygon"]]) for z in raw.get("zones", [])]
    ids = [x.id for x in (*lines, *zones)]
    if len(ids) != len(set(ids)):
        raise ValueError("lines_zones: ids must be unique")
    if not lines and not zones:
        raise ValueError("lines_zones: need at least one line or zone")
    return LinesZones(lines, zones, int(frame.get("width", 1280)), int(frame.get("height", 720)))


EDGE = 0.06  # конец линии ближе к краю кадра — считаем, что она идёт до края
BEYOND = 0.15


def to_edge(ln: Line, width: int, height: int) -> Line:
    """Конец у самого края продлеваем за край: у близких людей ноги обрезаны кадром, и они прошли бы «под» линией."""
    def end(p: Point, other: Point) -> Point:
        x, y, ox, oy = p[0] / width, p[1] / height, other[0] / width, other[1] / height
        if min(x, y, 1 - x, 1 - y) > EDGE:
            return p
        k = BEYOND / (((x - ox) ** 2 + (y - oy) ** 2) ** 0.5 or 1.0)
        return ((x + (x - ox) * k) * width, (y + (y - oy) * k) * height)
    return replace(ln, a=end(ln.a, ln.b), b=end(ln.b, ln.a))
