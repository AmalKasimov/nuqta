"""Запись агрегатов: JSON / CSV. Только 15-минутные таблицы docs/07 §B3 и метаданные; ни кадров, ни track_id."""
from __future__ import annotations

import csv
import json
from pathlib import Path

from .aggregate import Tables

PRIVACY = "Only 15-min aggregates. No video, frames, faces or plates are stored; track ids live in memory only."


def write_json(path: Path, tables: Tables, meta: dict) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {"meta": {**meta, "privacy": PRIVACY, "suppressed_cells": tables.suppressed_cells}, **tables.as_dict()}
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


def write_csv(out_dir: Path, tables: Tables) -> list[Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    paths = []
    for name, rows in tables.as_dict().items():
        p = out_dir / f"{name}.csv"
        with p.open("w", newline="", encoding="utf-8") as f:
            if rows:
                w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
                w.writeheader()
                w.writerows(rows)
        paths.append(p)
    return paths
