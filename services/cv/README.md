# services/cv — подсчёт потока на устройстве (зона be-cv-ai)
docs/03 §5, docs/07 §B. Видео потоком, на диск не пишется; наружу только агрегаты по 15 мин.
Запуск: `python services/cv/count.py --video demo.mp4 --zones lines_zones.json --measurement <id>`.

## Запуск
- Окружение: `uv venv .venv --python 3.11 && uv pip install --python .venv/bin/python -e "services/cv[dev]"`; для реального видео ещё `"services/cv[detect]"` (ultralytics, AGPL).
- Тесты: `.venv/bin/python -m pytest services/cv` (модель не нужна).
- Демо без видео: `python services/cv/count.py --synthetic --zones services/cv/lines_zones.sample.json --measurement <id>` → JSON с `meta.demo: true`.
- Видео: `python services/cv/count.py --video demo.mp4 --zones lines_zones.json --measurement <id> [--car-weights ... --audience-weights ...]`. Без classify-весов машины идут как «другое», возраст и пол — «неизвестно» (весов в репо нет).
- Выход: `agg_15m`, `agg_people_15m` (ячейки < 5 отброшены), `agg_cars_15m`, `measurement_quality_15m` (docs/07 §B3); кадры и track_id не пишутся.
