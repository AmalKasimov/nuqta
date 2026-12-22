"""Список моделей машин для Узбекистана — один на разметку, загрузку фото, обучение и подсчёт (car_models.json).
priority: A — массовые, B — заметные на дорогах, C — редкие, D — прочие, что ездят в Ташкенте. commons — категории Викисклада с фото этой модели."""
from __future__ import annotations

import json
from pathlib import Path

CATALOG: list[dict] = json.loads(Path(__file__).with_suffix(".json").read_text(encoding="utf-8"))
NAMES: list[str] = [m["name"] for m in CATALOG]
