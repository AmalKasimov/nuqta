"""Чистая геометрия: пересечение линии (с направлением) и вхождение в полигон."""
from __future__ import annotations

Point = tuple[float, float]


def side(a: Point, b: Point, p: Point) -> float:
    """Знак > 0: p слева от направленной линии a→b (в координатах кадра y вниз, «слева» считается алгебраически)."""
    return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])


def crossing(a: Point, b: Point, prev: Point, cur: Point) -> str | None:
    """Направление пересечения отрезка линии a–b шагом prev→cur: 'L2R' / 'R2L' / None.

    Пересечение считается, только если шаг пересекает сам отрезок, а не его продолжение.
    Касание линии (side == 0) не засчитывается, пока объект не перейдёт на другую сторону.
    """
    s_prev, s_cur = side(a, b, prev), side(a, b, cur)
    if s_prev == 0 or s_cur == 0 or (s_prev > 0) == (s_cur > 0):
        return None
    # шаг меняет сторону; проверяем, что точка пересечения лежит в пределах отрезка a–b
    t_prev, t_cur = side(prev, cur, a), side(prev, cur, b)
    if (t_prev > 0) == (t_cur > 0):
        return None
    return "L2R" if s_prev > 0 else "R2L"


def in_polygon(poly: list[Point], p: Point) -> bool:
    """Чётно-нечётное правило (ray casting)."""
    x, y = p
    inside = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside
