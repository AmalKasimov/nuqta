"""Линии и зоны из lines_zones.json (docs/07 §B5)."""
from __future__ import annotations

import json
from dataclasses import dataclass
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
