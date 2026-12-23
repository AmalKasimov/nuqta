"""Реальное видео: YOLO + ByteTrack (ultralytics, AGPL — для хакатона ок; для продакшна RF-DETR, Apache).
Кадры идут потоком (stream=True), на диск ничего не пишется (save=False), вырезки для классификаторов живут только в памяти."""
from __future__ import annotations

from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

from .aggregate import Observation
from .crops import Seen, clear, usable

# COCO: 0 person, 1 bicycle, 2 car, 3 motorcycle, 5 bus, 7 truck
COCO_CLASSES = {0: "person", 1: "bike", 2: "car", 3: "moto", 5: "bus", 7: "truck"}
# Классификатор: кроп (numpy BGR) → (метка, уверенность). Метка машины — модель; метка аудитории — "25-44_f".
Classifier = Callable[[Any], tuple[str | None, float]]


def yolo_classifier(weights: str) -> Classifier:
    """Классификатор ultralytics (classify-веса). Весов в репо нет: без них модель «другое», возраст «неизвестно»."""
    from ultralytics import YOLO

    model = YOLO(weights)

    def run(crop: Any) -> tuple[str | None, float]:
        r = model.predict(crop, verbose=False, save=False)[0]
        if r.probs is None:
            return None, 0.0
        return r.names[int(r.probs.top1)], float(r.probs.top1conf)

    return run


def car_classifier(weights: str) -> Classifier:
    """Модель марок из train_cars.py."""
    from .car_net import Classifier as CarClassifier

    return CarClassifier(weights, _device())


def doubles(boxes: list[tuple[list[float], str, float]]) -> set[int]:
    """Номера лишних рамок: машина обведена целиком и до столба. То же правило, что dedupe в apps/web/lib/vision/decode.ts."""
    drop: set[int] = set()
    order = sorted((i for i, b in enumerate(boxes) if b[1] != "person"), key=lambda i: -boxes[i][2])
    for n, i in enumerate(order):
        a = boxes[i][0]
        for j in order[:n]:
            if j in drop:
                continue
            b = boxes[j][0]
            w, h = min(a[2], b[2]) - max(a[0], b[0]), min(a[3], b[3]) - max(a[1], b[1])
            ha, hb = a[3] - a[1], b[3] - b[1]
            small = min((a[2] - a[0]) * ha, (b[2] - b[0]) * hb)
            if w > 0 and h > 0 and w * h > 0.85 * small and min(ha, hb) > 0.75 * max(ha, hb):
                drop.add(i)
                break
    return drop


def car_crop(frame: Any, car: Seen, others: list[Seen]) -> Any | None:
    """Чёткая вырезка для модели марок: сначала марка, размытие потом. Живёт только в памяти, до ответа модели.
    Обрезанную краем, закрытую и мелкую машину не спрашиваем."""
    h, w = frame.shape[:2]
    if not usable(car, others, w, h):
        return None
    x1, y1, x2, y2 = (int(v) for v in car.box)
    return clear(frame[y1:y2, x1:x2])


def _device() -> str:
    try:
        import torch

        return "mps" if torch.backends.mps.is_available() else ("0" if torch.cuda.is_available() else "cpu")
    except Exception:
        return "cpu"


def observations(
    video: str, *, start_ts: float, weights: str = "yolo11s.pt", conf: float = 0.1,
    car_clf: Classifier | None = None, audience_clf: Classifier | None = None,
    live: bool = False, vid_stride: int = 1, imgsz: int = 960, live_fps: float = 6.0,
    headers: dict[str, str] | None = None, view_guard: bool = True,
    reopen: Callable[[], tuple[str, dict[str, str]]] | None = None,
) -> Iterator[tuple[float, list[Observation] | None]]:
    """Кадр за кадром: (ts, наблюдения). Видео читается потоком, ничего не сохраняется.
    live=True — живой поток (веб-камера, RTSP): время кадра = текущее время, а не номер кадра / fps; обрыв и зависание
    дают (ts, None) по такту, переподключение через reopen() (свежий URL: токены YouTube/EarthCam истекают).
    view_guard: кадр с другим ракурсом (повернули, задели) отдаётся как (ts, None) — «не обработан», в подсчёт не идёт."""
    from .view import ViewGuard

    guard = ViewGuard() if view_guard else None
    import time

    import cv2
    from ultralytics import YOLO

    model = YOLO(weights)
    yolo_args = dict(persist=True, tracker=str(Path(__file__).with_name("tracker.yaml")), conf=conf, imgsz=imgsz, classes=list(COCO_CLASSES),
              verbose=False, save=False, save_txt=False, save_crop=False, device=_device())
    if live:
        # Живой поток (HLS/RTSP): ffmpeg отдаёт кадры в память с постоянным fps, YOLO трекает по кадру.
        def results():
            from .live import ffmpeg_reader, paced

            def open_reader():
                url, hdrs = reopen() if reopen else (video, headers or {})
                return ffmpeg_reader(url, fps=live_fps, headers=hdrs)

            first = [True]

            def open_first():  # первый раз — уже резолвленный URL, дальше — свежий
                if first[0]:
                    first[0] = False
                    return ffmpeg_reader(video, fps=live_fps, headers=headers)
                return open_reader()

            for frame in paced(open_first, fps=live_fps):
                if frame is None:
                    yield time.time(), None  # нет кадра вовремя — такт «не обработан»
                    continue
                if guard and not guard.check(frame):
                    yield time.time(), None  # трекер не кормим кадрами чужого ракурса
                    continue
                yield time.time(), model.track(frame, **yolo_args)[0]
    else:
        cap = cv2.VideoCapture(video)
        fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
        cap.release()  # только метаданные

        def results():
            for i, r in enumerate(model.track(source=video, stream=True, vid_stride=vid_stride, **yolo_args)):
                yield start_ts + i * vid_stride / fps, r

    for ts, r in results():
        if r is None or (not live and guard and not guard.check(r.orig_img)):
            yield ts, None
            continue
        out: list[Observation] = []
        boxes = r.boxes
        if boxes is not None and boxes.id is not None:
            found = list(zip(boxes.xyxy.tolist(), (COCO_CLASSES.get(c, "") for c in boxes.cls.int().tolist()), boxes.conf.tolist()))
            extra = doubles(found)
            seen = [Seen(k, c, tuple(b)) for b, k, c in found] if car_clf else []
            for i, (xyxy, tid, cls_id) in enumerate(zip(boxes.xyxy.tolist(), boxes.id.int().tolist(), boxes.cls.int().tolist())):
                cls = COCO_CLASSES.get(cls_id)
                if cls is None or i in extra:
                    continue
                x1, y1, x2, y2 = xyxy
                kw: dict[str, Any] = {}
                if cls == "car" and car_clf:
                    crop = car_crop(r.orig_img, seen[i], [o for j, o in enumerate(seen) if j != i and j not in extra])
                    if crop is not None:
                        label, c = car_clf(crop)
                        kw = {"make_model": label, "model_conf": c}
                elif cls == "person" and audience_clf and (crop := r.orig_img[max(int(y1), 0):int(y2), max(int(x1), 0):int(x2)]).size:
                    label, c = audience_clf(crop)
                    if label and "_" in label:
                        age, gender = label.split("_", 1)
                        kw = {"age_band": age, "gender": gender, "attr_conf": c}
                out.append(Observation(ts, int(tid), cls, ((x1 + x2) / 2, y2), h=y2 - y1, **kw))
        yield ts, out
