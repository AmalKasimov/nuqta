from nuqta_cv.aggregate import (
    ATTR_CONF_MIN, OTHER_MODEL, UNKNOWN, Aggregator, Observation, percentile,
)
from nuqta_cv.config import Line, LinesZones
from nuqta_cv.derived import hourly, passers, zone_share

T0 = 1_800_000_000 // 900 * 900  # начало окна


def walk(agg, tid, cls, ts, xs, y, **kw):
    for i, x in enumerate(xs):
        agg.observe(Observation(ts + i, tid, cls, (x, y), **kw))


def crossing_row(tables, cls="person", direction=None):
    return [r for r in tables.agg_15m if r["line_or_zone_id"] == "sidewalk" and r["class"] == cls and (direction is None or r["direction"] == direction)]


def test_one_person_is_one_pass_however_often_they_return(lz):
    agg = Aggregator("m1", "cam", lz)
    walk(agg, 1, "person", T0, [100, 600, 700, 600, 700], 300)  # туда-сюда-туда: один человек — один проход
    walk(agg, 2, "person", T0, [1200, 700, 100], 300)
    t = agg.finish()
    rows = crossing_row(t)
    by_dir = {r["direction"]: r["count"] for r in rows}
    assert by_dir == {"L2R": 1, "R2L": 1}
    assert passers(t, "sidewalk") == 2


def test_zone_entry_dwell_and_share(lz):
    agg = Aggregator("m1", "cam", lz)
    for tid in range(1, 11):  # 10 прохожих
        walk(agg, tid, "person", T0, [100, 700], 300)
    # двое заходят в «кластер общепита», стоят 30 с
    for tid in (1, 2):
        for i in range(0, 31):
            agg.observe(Observation(T0 + 10 + i, tid, "person", (1000, 300)))
        agg.observe(Observation(T0 + 41, tid, "person", (1000, 600)))
    t = agg.finish()
    enter = [r for r in t.agg_15m if r["line_or_zone_id"] == "food_cluster"]
    assert enter[0]["count"] == 2 and enter[0]["direction"] == "enter"
    assert enter[0]["dwell_p50"] == 31.0
    assert zone_share(t, "food_cluster", "sidewalk") == round(2 / 10, 4)


def test_windows_reset_track_ids_and_flush(lz):
    agg = Aggregator("m1", "cam", lz)
    walk(agg, 1, "person", T0, [100, 700], 300)
    walk(agg, 1, "person", T0 + 900, [100, 700], 300)  # тот же id в новом окне — снова новый человек
    t = agg.finish()
    rows = crossing_row(t)
    assert [r["ts_15m"] for r in rows] == ["2027-01-15T08:00:00Z", "2027-01-15T08:15:00Z"]
    assert all(r["count"] == 1 for r in rows)
    assert len(t.measurement_quality_15m) == 2


def test_cars_low_conf_become_other_and_parked_detected(lz):
    agg = Aggregator("m1", "cam", lz)
    walk(agg, 1, "car", T0, [0, 200], 100, make_model="Cobalt", model_conf=0.9)
    walk(agg, 2, "car", T0, [0, 200], 100, make_model="Spark", model_conf=0.59)  # < 0,6 → другое
    walk(agg, 3, "car", T0, [0, 200], 100, make_model="Lamborghini", model_conf=0.99)  # вне справочника → другое
    for i in range(0, 90, 5):  # стоит 90 с на месте
        agg.observe(Observation(T0 + i, 4, "car", (500, 100), make_model="Cobalt", model_conf=0.8))
    t = agg.finish()
    cars = {(r["make_model"], r["parked_or_passing"]): r["count"] for r in t.agg_cars_15m}
    assert cars == {("Cobalt", "passing"): 1, ("Cobalt", "parked"): 1, (OTHER_MODEL, "passing"): 2}


def test_people_attributes_threshold_and_cell_suppression(lz):
    agg = Aggregator("m1", "cam", lz)
    tid = 0
    for _ in range(5):  # ровно 5 — остаётся
        tid += 1
        walk(agg, tid, "person", T0, [100, 700], 300, age_band="25-44", gender="f", attr_conf=ATTR_CONF_MIN)
    for _ in range(4):  # 4 < 5 — подавляется
        tid += 1
        walk(agg, tid, "person", T0, [100, 700], 300, age_band="15-24", gender="m", attr_conf=0.95)
    for _ in range(6):  # conf < 0,7 → неизвестно
        tid += 1
        walk(agg, tid, "person", T0, [100, 700], 300, age_band="65+", gender="m", attr_conf=0.69)
    t = agg.finish()
    cells = {(r["age_band"], r["gender"]): r["count"] for r in t.agg_people_15m}
    assert cells == {("25-44", "f"): 5, (UNKNOWN, UNKNOWN): 6}
    assert t.suppressed_cells == 1


def test_quality_marks_no_data_hours_not_zero(lz):
    agg = Aggregator("m1", "cam", lz)
    for i in range(100):  # окно 1: 100 % кадров
        agg.record_frame(T0 + i, True)
    walk(agg, 1, "person", T0, [100, 700], 300)
    for i in range(100):  # окно 2 (другой час нет, тот же час): 50 % кадров
        agg.record_frame(T0 + 900 + i, i % 2 == 0)
    t = agg.finish()
    ok = [r["camera_ok"] for r in t.measurement_quality_15m]
    assert ok == [True, False]
    assert hourly(t, "sidewalk") == {}  # час с плохим окном — «нет данных», а не число


def test_output_has_no_track_ids_or_frames(lz):
    agg = Aggregator("m1", "cam", lz)
    walk(agg, 99, "person", T0, [100, 700], 300)
    blob = repr(agg.finish().as_dict())
    assert "track" not in blob and "99" not in blob.replace("2027", "")


def test_percentile_nearest_rank():
    assert percentile([], 50) is None
    assert percentile([10, 20, 30, 40], 50) == 20
    assert percentile([10, 20, 30, 40], 90) == 40


def test_stationary_fragments_from_id_switches_are_not_passing(lz):
    """Живая камера: стоящая машина теряет track_id и рождается заново. Обрывки без движения — не «проехала»."""
    agg = Aggregator("m1", "cam", lz)
    for tid in range(10, 20):  # 10 обрывков по 5 с одной и той же стоящей машины, дрожание рамки 3 px
        for i in range(5):
            agg.observe(Observation(T0 + tid * 5 + i, tid, "car", (500 + i % 2 * 3, 100)))
    walk(agg, 1, "car", T0, [0, 200], 100)  # реально проехала
    agg.observe(Observation(T0 + 1, 2, "person", (300, 300)))  # вспышка детекции в одном кадре
    t = agg.finish()
    cars = {(r["make_model"], r["parked_or_passing"]): r["count"] for r in t.agg_cars_15m}
    assert cars == {(OTHER_MODEL, "passing"): 1}
    assert t.agg_people_15m == [] and t.suppressed_cells == 0  # единичный кадр не человек, даже в подавленной ячейке


def test_zone_flicker_shorter_than_min_dwell_is_not_an_entry(lz):
    """Живая камера в толпе: детекция мигает, треки по 1–2 кадра. Заход в зону = ≥ 1 с внутри подряд."""
    agg = Aggregator("m1", "cam", lz)
    for tid in range(100, 130):  # 30 вспышек по одному кадру
        agg.observe(Observation(T0 + tid * 0.2, tid, "person", (1000, 300)))
    for i in range(6):  # настоящий заход: 2,5 с внутри
        agg.observe(Observation(T0 + 50 + i * 0.5, 1, "person", (1000, 300)))
    agg.observe(Observation(T0 + 53, 1, "person", (1000, 600)))
    t = agg.finish()
    enter = [r for r in t.agg_15m if r["line_or_zone_id"] == "food_cluster"]
    assert len(enter) == 1 and enter[0]["count"] == 1
    assert enter[0]["dwell_p50"] == 3.0  # вспышки в dwell не попадают


def test_jitter_on_the_line_is_not_a_crossing(lz):
    """Живая камера: человек стоит на линии, точка опоры дрожит ±5 px — это не проходы в обе стороны."""
    agg = Aggregator("m1", "cam", lz)
    for i in range(40):  # линия sidewalk — x = 640
        agg.observe(Observation(T0 + i * 0.2, 1, "person", (640 + (5 if i % 2 else -5), 300)))
    walk(agg, 2, "person", T0, [600, 636, 644, 636, 700], 300)  # дрогнул у линии, потом реально прошёл
    t = agg.finish()
    assert {r["direction"]: r["count"] for r in crossing_row(t)} == {"L2R": 1}


def test_milling_within_half_a_metre_of_the_line_is_not_a_pass(lz):
    """Рост 200 px → полоса 60 px: шаги на ±45 px вокруг линии (x = 640) — человек топчется, а не проходит."""
    agg = Aggregator("m1", "cam", lz)
    walk(agg, 1, "person", T0, [500, 595, 685, 600, 680, 595, 500], 300, h=200)
    walk(agg, 2, "person", T0, [500, 600, 680, 760], 300, h=200)
    assert {r["direction"]: r["count"] for r in crossing_row(agg.finish())} == {"L2R": 1}


def test_fast_object_whose_track_ends_inside_the_band_still_counts(lz):
    """6 кадров/с: машина за кадр проскакивает к линии, последний кадр трека — в полосе за линией."""
    agg = Aggregator("m1", "cam", lz)
    walk(agg, 1, "car", T0, [560, 620, 646], 300)  # 646 — за линией (x = 640), но в полосе 12 px, дальше трек потерян
    walk(agg, 2, "person", T0, [600, 644, 636, 644, 636, 700], 300)  # перешёл и топчется у линии — один проход
    t = agg.finish()
    assert {r["direction"]: r["count"] for r in crossing_row(t, "car")} == {"L2R": 1}
    assert {r["direction"]: r["count"] for r in crossing_row(t, "person")} == {"L2R": 1}


def test_close_person_with_feet_cut_off_is_counted():
    """Линия почти до низа кадра: близкий человек, чьи ноги обрезаны краем, — тоже проход. Обошёл короткую линию — нет."""
    def total(bottom):
        agg = Aggregator("m1", "cam", LinesZones([Line("sidewalk", "", (960, 86), (960, bottom))], [], 1920, 1080))
        for i, x in enumerate([1700, 1300, 600, 200]):
            agg.observe(Observation(T0 + i, 1, "person", (x, 1078), h=900))
        return passers(agg.finish(), "sidewalk")
    assert total(1037) == 1
    assert total(700) == 0
