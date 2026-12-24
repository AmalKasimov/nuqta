"""Сторож ракурса: сравнивает кадр с эталоном по клеткам. Поворот камеры меняет почти все клетки, прохожие и машины — только часть.
Поворотная камера, удар по штативу, смена пресета → кадр помечается как необработанный (линии разметки не про него).
Эталон — медиана первых warmup кадров (проезжающий фургон его не портит), дальше медленно следует за светом.

Общая похожесть кадра не годится: камера, обходящая одну площадь, даёт 0,5–0,75 из-за одинаковой мостовой и логотипа.
Замер 23.12.2026 на живых камерах, доля совпавших клеток: 5 неподвижных — не ниже 0,65 (улица, забитая машинами), 2 поворотные — медиана 0,17 и 0,33."""
from __future__ import annotations

from typing import Any

import numpy as np

SIZE = (192, 108)
GRID = (8, 6)
CELL_CORR = 0.5  # клетка совпала: рисунок тот же, яркость не важна
MIN_SAME = 0.5  # совпало меньше половины клеток — другой ракурс
MIN_DETAIL = 4.0  # небо и ровная стена похожи на что угодно: такие клетки не спрашиваем
WARMUP = 30  # ~5 с при 6 кадрах/с
ADAPT = 0.01  # доля нового кадра в эталоне: тени и закат успевают, поворот камеры — нет


def _cells(frame: Any) -> np.ndarray:
    """Кадр → клетки × точки, в каждой клетке средняя яркость вычтена."""
    import cv2

    g = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY) if frame.ndim == 3 else frame
    t = cv2.GaussianBlur(cv2.resize(g, SIZE, interpolation=cv2.INTER_AREA).astype(np.float32), (0, 0), 1)
    (w, h), (nx, ny) = SIZE, GRID
    c = t.reshape(ny, h // ny, nx, w // nx).swapaxes(1, 2).reshape(nx * ny, -1)
    return c - c.mean(1, keepdims=True)


class ViewGuard:
    def __init__(self, min_same: float = MIN_SAME, warmup: int = WARMUP, adapt: float = ADAPT):
        self.min_same, self.warmup, self.adapt = min_same, max(1, warmup), adapt
        self._warm: list[np.ndarray] = []
        self.ref: np.ndarray | None = None
        self.last_same = 1.0

    def check(self, frame: Any) -> bool:
        t = _cells(frame)
        if self.ref is None:
            self._warm.append(t)
            if len(self._warm) >= self.warmup:
                self.ref = np.median(np.stack(self._warm), axis=0)
                self._warm.clear()
            return True
        detail = self.ref.std(1)
        ask = detail > MIN_DETAIL
        if not ask.any():
            return True  # эталон без деталей (туман, темнота): судить не по чему
        corr = (t * self.ref).mean(1)[ask] / (t.std(1)[ask] * detail[ask] + 1e-3)
        self.last_same = float((corr > CELL_CORR).mean())
        ok = self.last_same >= self.min_same
        if ok:
            self.ref = (1 - self.adapt) * self.ref + self.adapt * t
        return ok
