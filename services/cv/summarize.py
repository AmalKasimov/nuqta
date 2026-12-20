#!/usr/bin/env python3
"""Сводка по агрегатам count.py: python services/cv/summarize.py services/cv/out/round2/*.json
Печатает по каждой камере: окна, fps, люди и транспорт через линии, заходы в зоны и время в зоне."""
from __future__ import annotations

import json
import sys
from collections import defaultdict
from pathlib import Path

VEHICLES = {"car", "bus", "moto", "truck", "bike"}


def summarize(path: Path) -> str:
    d = json.loads(path.read_text(encoding="utf-8"))
    q = d["measurement_quality_15m"]
    fps = [r["fps"] for r in q if r["fps"]]
    lines: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    zones: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(list))
    for r in d["agg_15m"]:
        kind = "люди" if r["class"] == "person" else ("транспорт" if r["class"] in VEHICLES else r["class"])
        if r["direction"] == "enter":
            zones[r["line_or_zone_id"]][kind].append((r["count"], r["dwell_p50"]))
        else:
            lines[r["line_or_zone_id"]][f"{kind} {r['direction']}"] += r["count"]
    out = [f"## {d['meta']['measurement_id']}  ({d['meta']['source'][:70]})",
           f"окон 15 мин: {len(q)}, fps ≈ {round(sum(fps) / len(fps), 1) if fps else 0}, camera_ok: {all(r['camera_ok'] for r in q)}"]
    for lid, c in sorted(lines.items()):
        out.append(f"  линия {lid}: " + ", ".join(f"{k}={v}" for k, v in sorted(c.items())))
    for zid, c in sorted(zones.items()):
        parts = []
        for kind, rows in sorted(c.items()):
            n = sum(x for x, _ in rows)
            dw = [p for _, p in rows if p is not None]
            parts.append(f"{kind}={n}" + (f" (p50 {dw[0]} с)" if dw else ""))
        out.append(f"  зона {zid}: " + ", ".join(parts))
    cars = defaultdict(int)
    for r in d["agg_cars_15m"]:
        cars[r["parked_or_passing"]] += r["count"]
    if cars:
        out.append("  треки транспорта: " + ", ".join(f"{k}={v}" for k, v in sorted(cars.items())))
    return "\n".join(out)


if __name__ == "__main__":
    for p in sys.argv[1:]:
        print(summarize(Path(p)), end="\n\n")
