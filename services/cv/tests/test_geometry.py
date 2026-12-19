from nuqta_cv.geometry import crossing, in_polygon

A, B = (10.0, 0.0), (10.0, 100.0)  # вертикальная линия, направление вниз


def test_crossing_directions_are_opposite():
    d1 = crossing(A, B, (0, 50), (20, 50))
    d2 = crossing(A, B, (20, 50), (0, 50))
    assert {d1, d2} == {"L2R", "R2L"}


def test_no_crossing_on_same_side_or_touch():
    assert crossing(A, B, (0, 50), (5, 60)) is None
    assert crossing(A, B, (0, 50), (10, 50)) is None  # касание — ещё не пересечение


def test_crossing_beyond_segment_end_is_ignored():
    assert crossing(A, B, (0, 150), (20, 150)) is None  # продолжение линии, не отрезок


def test_polygon():
    sq = [(0, 0), (10, 0), (10, 10), (0, 10)]
    assert in_polygon(sq, (5, 5))
    assert not in_polygon(sq, (15, 5))
    assert not in_polygon(sq, (5, -1))
