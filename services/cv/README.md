# services/cv — подсчёт потока на устройстве (зона be-cv-ai)
docs/03 §5, docs/07 §B. Видео потоком, на диск не пишется; наружу только агрегаты по 15 мин.
Запуск: `python services/cv/count.py --video demo.mp4 --zones lines_zones.json --measurement <id>`.

## Запуск
- Окружение: `uv venv .venv --python 3.11 && uv pip install --python .venv/bin/python -e "services/cv[dev]"`; для реального видео ещё `"services/cv[detect]"` (ultralytics, AGPL).
- Тесты: `.venv/bin/python -m pytest services/cv` (модель не нужна).
- Демо без видео: `python services/cv/count.py --synthetic --zones services/cv/lines_zones.sample.json --measurement <id>` → JSON с `meta.demo: true`.
- Видео: `python services/cv/count.py --video demo.mp4 --zones lines_zones.json --measurement <id> [--car-weights ... --audience-weights ...]`. Без classify-весов машины идут как «другое», возраст и пол — «неизвестно» (весов в репо нет).
- Выход: `agg_15m`, `agg_people_15m` (ячейки < 5 отброшены), `agg_cars_15m`, `measurement_quality_15m` (docs/07 §B3); кадры и track_id не пишутся.

## Живые веб-камеры (`--stream`)
- `python services/cv/count.py --stream <ссылка> --zones services/cv/lines_zones.<камера>.json --measurement <id> [--minutes 15] [--fps 6]`.
- Ссылка: YouTube, страница агрегатора (worldviewstream, webcamtaxi, camstreamer, SkylineWebcams, EarthCam), прямой m3u8 или rtsp. Куда резолвится: `cd services/cv && python -m nuqta_cv.stream <ссылка>`.
- Кадры идут через пайп ffmpeg только в памяти (1280×720, `--fps` кадров в секунду), YOLO на Apple GPU (MPS), ~4–10 мс на кадр. Агрегаты пишутся после каждого 15-минутного окна и при Ctrl+C.
- Разметки под тестовые камеры: `lines_zones.{chaweng,sagharbor,breckenridge,timessquare,shibuya,sukhumvit}.json` (координаты в кадре 1280×720).
- Сторож ракурса (`nuqta_cv/view.py`): если кадр не похож на первый (камеру повернули, PTZ-тур), он не считается, окно с < 70 % годных кадров → `camera_ok: false`. Отключить: `--no-view-guard`.
- Сводка: `python services/cv/summarize.py services/cv/out/<папка>/*.json`.

## Вкладка «Камеры» на сайте (`serve.py`)
- `python services/cv/serve.py --allow-lan` слушает 127.0.0.1:8765; сайту нужна переменная `CV_SERVICE_URL=http://127.0.0.1:8765`. Без неё камеры по ссылке на сайте скрыты.
- На сайт уходят кадры со скрытыми лицами и номерами и рамки; на диск ничего не пишется. `--allow-lan` разрешает камеры локальной сети (rtsp://192.168…).
- Камера телефона и записи работают без этого сервера: детектор (`apps/web/public/models/yolo11n-640x384.onnx`, веса Ultralytics, AGPL) считает в браузере.

## Известные ограничения (проверено на живых камерах 20.12.2026)
- Плотная толпа сверху и сильное сжатие (Times Square, Сибуя): YOLO любого размера видит единицы процентов людей. Для такого нужен подсчёт плотности толпы, не детектор. Наш кейс — камера у двери, сбоку, люди крупно — работает.
- Обрывки треков (детекция мигает): машина «проехала» только при смещении ≥ 80 px, заход в зону — после ≥ 1 с внутри, треки < 1 с в разбивки не идут.
- Поворотные камеры: разметка верна только для ракурса первого кадра.
