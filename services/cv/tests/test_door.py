"""Линия на пороге (kind: door): короткий шаг внутрь — вход, дрожание рамки и проход вдоль двери — нет."""
import json

from nuqta_cv.aggregate import Aggregator, Observation
from nuqta_cv.config import Line, LinesZones, load_lines_zones

T0 = 1_800_000_000 // 900 * 900


def count(pts, door, h=100.0):
    lz = LinesZones([Line("door", "вход", (400, 500), (600, 500), door)], [], 1280, 720)
    agg = Aggregator("m", "cam", lz)
    for i, p in enumerate(pts):
        agg.observe(Observation(T0 + i * 0.2, 1, "person", p, h=h))
    return [(r["direction"], r["count"]) for r in agg.finish().agg_15m]


def test_short_step_inside_counts_only_on_a_door_line():
    steps = [(500, y) for y in (520, 512, 495, 482, 475)]
    assert count(steps, door=False) == []
    assert len(count(steps, door=True)) == 1
    assert count(steps, True) != count(steps[::-1], True)  # вход и выход различаются


def test_jitter_and_walking_along_the_door_are_not_entries():
    assert count([(500, y) for y in (505, 497, 504, 496, 505)], door=True) == []
    assert count([(x, 520) for x in range(300, 800, 50)], door=True) == []


def test_kind_door_is_read_from_file(tmp_path):
    f = tmp_path / "z.json"
    f.write_text(json.dumps({"lines": [{"id": "s", "a": [0, 0], "b": [0, 9]}, {"id": "d", "kind": "door", "a": [0, 0], "b": [9, 0]}]}))
    assert [x.door for x in load_lines_zones(f).lines] == [False, True]
