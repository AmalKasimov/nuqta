"""Вырезки машин для обучения классификатора марок. Кадр живёт только в памяти; наружу — вырезка, на которой
номер и лицо уже нельзя разобрать. Номер отдельно не ищем (любой поиск иногда промахивается): нижние 70 % машины огрубляются
так, что на весь номер приходится меньше 14 точек по ширине, меньше двух на знак. Фары, решётка и форма кузова остаются."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

Box = tuple[float, float, float, float]  # x1, y1, x2, y2 в пикселях

OUT_SIDE = 224  # вход классификатора; крупнее не храним
PLATE_TOP = 0.3  # выше этой доли высоты номера не бывает
PLATE_CELLS = (40, 32)  # точек на ширину и высоту машины там, где бывает номер; при 64 крупный номер обрезанной машины угадывался
GLASS_CELLS = (128, 104)  # выше: лицо за стеклом — около 14 точек
MIN_W, MIN_H = 90, 64
MIN_CONF = 0.6
MAX_COVER = 0.15  # другой машиной или человеком закрыто не больше
VIEWS = 3  # вырезок с одной машины: разные места в кадре — разный ракурс
GONE_S = 3.0


@dataclass(frozen=True)
class Seen:
    kind: str  # person | car | truck | …
    conf: float
    box: Box
    id: int | None = None


@dataclass
class View:
    score: float
    box: Box
    image: Any


@dataclass
class _Car:
    last: float
    views: list[View] = field(default_factory=list)


def _cover(a: Box, b: Box) -> float:
    """Какая доля a закрыта b."""
    w, h = min(a[2], b[2]) - max(a[0], b[0]), min(a[3], b[3]) - max(a[1], b[1])
    return w * h / ((a[2] - a[0]) * (a[3] - a[1])) if w > 0 and h > 0 else 0.0


def _coarse(img: Any, cell: float) -> Any:
    import cv2

    h, w = img.shape[:2]
    if cell <= 1:
        return img
    small = cv2.resize(img, (max(1, int(w / cell)), max(1, int(h / cell))), interpolation=cv2.INTER_AREA)
    return cv2.resize(small, (w, h), interpolation=cv2.INTER_LINEAR)


def clear(crop: Any, side: int = 448) -> Any:
    """Чёткая вырезка для модели марок. Из камеры — только в памяти; на диск так кладём лишь открытые фото с Викисклада."""
    import cv2

    k = min(1.0, side / max(crop.shape[:2]))
    return cv2.resize(crop, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) if k < 1 else crop.copy()


def anonymise(crop: Any) -> Any:
    """Вырезка по рамке машины → 224 px, номер и лица неразличимы. Всё, что с камеры уходит на диск или на экран, проходит через неё."""
    import cv2

    h, w = crop.shape[:2]
    out = _coarse(crop, max(w / GLASS_CELLS[0], h / GLASS_CELLS[1])).copy()
    top = int(h * PLATE_TOP)
    out[top:] = _coarse(crop, max(w / PLATE_CELLS[0], h / PLATE_CELLS[1]))[top:]
    k = OUT_SIDE / max(h, w)
    return cv2.resize(out, (max(1, round(w * k)), max(1, round(h * k))), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_LINEAR)


def _real(o: Seen) -> bool:
    """Слабая рамка машины — обычно второй контур той же самой: не закрывает и не замазывается. Человека учитываем всегда."""
    return o.kind == "person" or o.conf >= 0.3


def usable(car: Seen, others: list[Seen], frame_w: int, frame_h: int) -> bool:
    x1, y1, x2, y2 = car.box
    w, h = x2 - x1, y2 - y1
    if car.kind not in ("car", "truck") or car.conf < MIN_CONF or w < MIN_W or h < MIN_H or not 0.7 <= w / h <= 3.5:
        return False
    if x1 < 3 or y1 < 3 or x2 > frame_w - 3 or y2 > frame_h - 3:  # обрезана краем кадра
        return False
    return all(_cover(car.box, o.box) <= MAX_COVER for o in others if _real(o))


class Collector:
    """Кадр за кадром выбирает с каждой машины до трёх лучших вырезок; готовые машины отдаёт, когда они уехали."""

    def __init__(self, views: int = VIEWS) -> None:
        self._limit = views
        self._cars: dict[int, _Car] = {}
        self._parked: list[tuple[Box, Any]] = []

    def update(self, frame: Any, seen: list[Seen], ts: float) -> list[list[Any]]:
        fh, fw = frame.shape[:2]
        for car in seen:
            if car.id is None or car.kind == "person":
                continue
            state = self._cars.setdefault(car.id, _Car(ts))
            state.last = ts
            others = [o for o in seen if o is not car]
            if usable(car, others, fw, fh):
                self._consider(state, frame, car, others)
        gone = [i for i, c in self._cars.items() if ts - c.last > GONE_S]
        return self._emit(gone)

    def finish(self) -> list[list[Any]]:
        return self._emit(list(self._cars))

    def _consider(self, state: _Car, frame: Any, car: Seen, others: list[Seen]) -> None:
        import cv2

        x1, y1, x2, y2 = (int(v) for v in car.box)
        crop = frame[y1:y2, x1:x2].copy()
        gray = cv2.resize(cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY), (160, 100), interpolation=cv2.INTER_AREA)
        sharp = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        score = car.conf * min(1.0, (x2 - x1) / OUT_SIDE) * min(1.0, sharp / 400)
        cx, cy, w = (x1 + x2) / 2, (y1 + y2) / 2, x2 - x1
        near = next((v for v in state.views if abs((v.box[0] + v.box[2]) / 2 - cx) + abs((v.box[1] + v.box[3]) / 2 - cy) < 0.6 * w), None)
        if near and near.score >= score:
            return
        if not near and len(state.views) >= self._limit and min(v.score for v in state.views) >= score:
            return
        for o in others:  # прохожие и соседние машины, попавшие в вырезку
            if _real(o):
                self._hide(crop, o, x1, y1)
        view = View(score, car.box, anonymise(crop))
        if near:
            state.views.remove(near)
        elif len(state.views) >= self._limit:
            state.views.remove(min(state.views, key=lambda v: v.score))
        state.views.append(view)

    @staticmethod
    def _hide(crop: Any, o: Seen, dx: int, dy: int) -> None:
        import cv2

        h, w = crop.shape[:2]
        x1, y1, x2, y2 = max(0, int(o.box[0]) - dx), max(0, int(o.box[1]) - dy), min(w, int(o.box[2]) - dx + 1), min(h, int(o.box[3]) - dy + 1)
        if x2 - x1 < 2 or y2 - y1 < 2:
            return
        small = cv2.resize(crop[y1:y2, x1:x2], (4, 4), interpolation=cv2.INTER_AREA)
        crop[y1:y2, x1:x2] = cv2.resize(small, (x2 - x1, y2 - y1), interpolation=cv2.INTER_LINEAR)

    def _emit(self, ids: list[int]) -> list[list[Any]]:
        out = []
        for i in ids:
            views = self._cars.pop(i).views
            views = [v for v in views if not self._again(v)]
            if views:
                out.append([v.image for v in views])
        return out

    def _again(self, v: View) -> bool:
        """Припаркованная машина теряет номер трека и приходит снова: то же место и та же картинка."""
        import cv2
        import numpy as np

        g = cv2.resize(cv2.cvtColor(v.image, cv2.COLOR_BGR2GRAY), (16, 12), interpolation=cv2.INTER_AREA).astype(np.float32).ravel()
        g = (g - g.mean()) / (g.std() + 1e-6)
        if any(_cover(v.box, b) > 0.8 and _cover(b, v.box) > 0.8 and float((g * p).mean()) > 0.85 for b, p in self._parked):
            return True
        self._parked = [*self._parked[-199:], (v.box, g)]
        return False
