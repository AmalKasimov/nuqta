"""Сторож ракурса: сравнивает кадр с эталоном по корреляции уменьшенной серой картинки.
Поворотная камера, удар по штативу, смена пресета → кадр помечается как необработанный (линии разметки не про него).
Эталон — медиана первых warmup кадров (проезжающий фургон его не портит), дальше медленно следует за светом."""
from __future__ import annotations

from typing import Any

import numpy as np

SIZE = (64, 36)
MIN_CORR = 0.6  # ниже — другой ракурс; люди и машины в кадре дают 0,8–0,98, яркость не влияет (корреляция)
WARMUP = 30  # ~5 с при 6 кадрах/с
ADAPT = 0.01  # доля нового кадра в эталоне: тени и закат успевают, поворот камеры — нет


def _thumb(frame: Any) -> np.ndarray:
    import cv2

    g = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY) if frame.ndim == 3 else frame
    return cv2.resize(g, SIZE, interpolation=cv2.INTER_AREA).astype(np.float32)


def _norm(t: np.ndarray) -> np.ndarray:
    return (t - t.mean()) / (t.std() + 1e-6)


class ViewGuard:
    def __init__(self, min_corr: float = MIN_CORR, warmup: int = WARMUP, adapt: float = ADAPT):
        self.min_corr, self.warmup, self.adapt = min_corr, max(1, warmup), adapt
        self._warm: list[np.ndarray] = []
        self.ref: np.ndarray | None = None
        self.last_corr = 1.0

    def check(self, frame: Any) -> bool:
        t = _norm(_thumb(frame))
        if self.ref is None:
            self._warm.append(t)
            if len(self._warm) >= self.warmup:
                self.ref = _norm(np.median(np.stack(self._warm), axis=0))
                self._warm.clear()
            return True
        self.last_corr = float((t * self.ref).mean())
        ok = self.last_corr >= self.min_corr
        if ok:
            self.ref = _norm((1 - self.adapt) * self.ref + self.adapt * t)
        return ok
