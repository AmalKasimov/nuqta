"""Производные показатели из агрегатов (docs/07 §B3 «вью»)."""
from __future__ import annotations

from .aggregate import Tables


def passers(tables: Tables, line_id: str, cls: str = "person") -> int:
    return sum(r["count"] for r in tables.agg_15m if r["line_or_zone_id"] == line_id and r["class"] == cls and r["direction"] != "enter")


def zone_enters(tables: Tables, zone_id: str, cls: str = "person") -> int:
    return sum(r["count"] for r in tables.agg_15m if r["line_or_zone_id"] == zone_id and r["class"] == cls and r["direction"] == "enter")


def zone_share(tables: Tables, zone_id: str, line_id: str) -> float | None:
    """Доля свернувших в зону = zone_enter / line_pass; нет прохожих — None, не 0."""
    total = passers(tables, line_id)
    return round(zone_enters(tables, zone_id) / total, 4) if total else None


def hourly(tables: Tables, line_id: str, tz_offset_h: int = 0) -> dict[int, int]:
    """Проходы по часам; часы, где хотя бы одно окно с camera_ok = false, в результат не попадают («нет данных»)."""
    bad_hours = {r["ts_15m"][:13] for r in tables.measurement_quality_15m if not r["camera_ok"]}
    out: dict[int, int] = {}
    for r in tables.agg_15m:
        if r["line_or_zone_id"] != line_id or r["class"] != "person" or r["direction"] == "enter" or r["ts_15m"][:13] in bad_hours:
            continue
        hour = (int(r["ts_15m"][11:13]) + tz_offset_h) % 24
        out[hour] = out.get(hour, 0) + r["count"]
    return out
