"""Сид для облачной демо-базы: supabase/seed.sql без сетки (grid_cells, cell_scores — ~1,9 МБ).
Места и карта в обоих режимах считаются из data/; в базе — только пользовательские данные и демо-записи.
У адресов cell_id = null (FK на grid_cells, которых в облаке нет). Запуск: python3 scripts/cloud-seed.py > supabase/seed-cloud.sql
"""
import re
import sys
from pathlib import Path

seed = (Path(__file__).resolve().parents[1] / "supabase/seed.sql").read_text(encoding="utf-8")
seed = re.sub(r"insert into (grid_cells|cell_scores)[^;]*?;\n", "", seed, flags=re.S)

def null_cells(m: re.Match) -> str:
    return re.sub(r"'C\d{5}'", "null", m.group(0))

seed = re.sub(r"insert into addresses \([^)]*\) values.*?;\n", null_cells, seed, flags=re.S)
sys.stdout.write(seed)
