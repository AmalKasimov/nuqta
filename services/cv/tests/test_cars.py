"""Сборщик машин: что попадает в вырезки, что номер не читается, что метки сохраняются и чужой сайт сюда не достучится."""
import json
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

import pytest

np = pytest.importorskip("numpy")
cv2 = pytest.importorskip("cv2")

import cars  # noqa: E402
from nuqta_cv.aggregate import CAR_MODELS, OTHER_MODEL  # noqa: E402
from nuqta_cv.crops import Collector, Seen, anonymise  # noqa: E402


def frame(seed=1):
    return cv2.resize(np.random.default_rng(seed).integers(0, 255, (72, 128, 3), dtype=np.uint8), (1280, 720))


def car(x, i=1, conf=0.9, w=200, h=140, y=300):
    return Seen("car", conf, (x, y, x + w, y + h), i)


def test_models_match_the_measurement():
    assert set(cars.MODELS) == CAR_MODELS and cars.OTHER == OTHER_MODEL
    assert len(cars.MODELS) == len(CAR_MODELS)
    assert not [m for m in cars.MODELS if "/" in m or m in (cars.OTHER, cars.BAD)]  # имя модели — это папка при обучении


@pytest.mark.parametrize("w,h", [(180, 150), (420, 340), (1200, 900)])
def test_plate_characters_disappear(w, h):
    """Чередование тёмных и светлых штрихов шириной в штрих буквы номера сливается в серое при любой крупности."""
    img = np.full((h, w, 3), 128, np.uint8)
    pw, ph = int(w * 0.3), int(h * 0.08)
    x0, y0 = (w - pw) // 2, int(h * 0.65)
    stroke = max(1, pw // 40)
    img[y0:y0 + ph, x0:x0 + pw] = np.where((np.arange(pw) // stroke % 2)[None, :, None], 255, 0)
    out = anonymise(img)
    assert max(out.shape[:2]) == 224
    k = out.shape[1] / w
    plate = out[int((y0 + ph * 0.3) * k):int((y0 + ph * 0.7) * k) + 1, int((x0 + pw * 0.15) * k):int((x0 + pw * 0.85) * k), 0]
    assert np.ptp(plate, axis=1).max() < 90  # было 255


def test_collects_several_views_and_only_clean_ones():
    c, f = Collector(), frame()
    for i in range(12):
        c.update(f, [car(20 + i * 80)], i * 0.25)
    assert [len(v) for v in c.finish()] == [3]
    c = Collector(1)  # ролик на ходу: одна вырезка, иначе в машину попадает соседняя
    for i in range(12):
        c.update(f, [car(20 + i * 80)], i * 0.25)
    assert [len(v) for v in c.finish()] == [1]
    c = Collector()
    for i, bad in enumerate([car(-5, 1), car(300, 2, conf=0.4), car(300, 3, w=60, h=40)]):
        c.update(f, [bad], i)
    c.update(f, [car(300, 4), Seen("person", 0.8, (340, 300, 420, 440), 5)], 4)  # закрыта прохожим
    assert c.finish() == []


def test_weak_double_of_the_same_car_does_not_wipe_it():
    c, f = Collector(), frame()
    c.update(f, [car(300, 1), car(300, 2, conf=0.2)], 0)
    alone = Collector()
    alone.update(f, [car(300, 1)], 0)
    assert np.array_equal(c.finish()[0][0], alone.finish()[0][0])
    c.update(f, [car(300, 3), Seen("person", 0.2, (300, 250, 560, 460), 4)], 9)  # человек важен при любой уверенности
    assert c.finish() == []


def test_parked_car_with_a_new_id_is_saved_once():
    c, f, out = Collector(), frame(), []
    for i in range(30):
        out += c.update(f, [car(300, 1 if i < 5 else 2)] if i < 5 or i > 20 else [], i * 0.5)
    assert len(out) + len(c.finish()) == 1


def test_camera_drop_reconnects_and_stop_is_quick(tmp_path, monkeypatch):
    import time

    import nuqta_cv.live as live
    import nuqta_cv.stream as stream

    opened = []

    def reader(url, **_):
        opened.append(url)
        quiet = threading.Event()

        def frames():
            yield "кадр"
            if len(opened) > 1:
                quiet.wait(20)  # камера замолчала

        return frames(), quiet.set

    monkeypatch.setattr(stream, "resolve_source", lambda url: stream.Source(url))
    monkeypatch.setattr(live, "ffmpeg_reader", reader)
    got, job = [], cars.Job(cars.Store(tmp_path), "none.pt")

    def loop(frames):
        for _, _, f in frames:
            got.append(f)
            if job.stopping:
                break
        frames.close()

    monkeypatch.setattr(job, "_loop", loop)
    job.start("камера", cars.link_frames("https://cams.example/a.m3u8", 5))
    time.sleep(1.5)
    assert len(opened) == 2 and got.count("кадр") == 2
    job.stopping = True
    time.sleep(0.7)
    assert not job.running and job.error is None


def test_http(tmp_path, monkeypatch):
    store = cars.Store(tmp_path)
    store.add([anonymise(frame()[:200, :300])], "a.mp4")
    job = cars.Job(store, "none.pt")
    monkeypatch.setattr(job, "_loop", lambda frames: list(frames))
    srv = ThreadingHTTPServer(("127.0.0.1", 0), cars.make_handler(store, job, False))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_port}"

    def post(path, body, **headers):
        raw = body if isinstance(body, bytes) else json.dumps(body).encode()
        return json.load(urllib.request.urlopen(urllib.request.Request(base + path, raw, {"x-nuqta": "1", **headers}), timeout=5))

    def refused(code, *a, **k):
        with pytest.raises(urllib.error.HTTPError) as e:
            post(*a, **k)
        assert e.value.code == code

    try:
        html = urllib.request.urlopen(base, timeout=5).read().decode()
        assert "--color-accent:" in html
        car_ = store.view()["queue"][0]
        assert urllib.request.urlopen(f"{base}/crops/{car_['files'][0]}", timeout=5).headers["content-type"] == "image/jpeg"
        assert post("/label", {"id": car_["id"], "label": "Cobalt"})["counts"]["Cobalt"] == 1
        assert cars.Store(tmp_path).cars[car_["id"]]["label"] == "Cobalt"  # пережило перезапуск
        assert post("/label", {"id": car_["id"], "label": None})["left"] == 1
        refused(400, "/label", {"id": car_["id"], "label": "../x"})
        refused(400, "/collect/link", {"url": "file:///etc/passwd"})
        refused(403, "/label", {"id": car_["id"], "label": "Spark"}, **{"x-nuqta": "0"})
        refused(403, "/label", {"id": car_["id"], "label": "Spark"}, Host="evil.example")
        monkeypatch.setattr(cars.tempfile, "tempdir", str(tmp_path))
        post("/collect/file", b"not a video", **{"x-name": "a.mp4"})
        for _ in range(50):
            if not job.running:
                break
            threading.Event().wait(0.05)
        assert job.error == "bad_file"
        assert not list(tmp_path.glob("nuqta-*"))  # копия ролика удалена
    finally:
        srv.shutdown()


def test_collect_goes_on_after_a_dead_camera(tmp_path, monkeypatch, capsys):
    def loop(self, frames):
        if self.name == "dead":
            raise ValueError("no_stream")
        self._keep([["img"]])

    monkeypatch.setattr(cars, "link_frames", lambda url, minutes: iter(()))
    monkeypatch.setattr(cars.Job, "_loop", loop)
    store = cars.Store(tmp_path)
    monkeypatch.setattr(store, "add", lambda images, source, credit=None: store.cars.update({source: images}))
    assert cars.collect(store, "w", ["dead", "ok"], 1) == 0 and list(store.cars) == ["ok"]
    assert "dead: машин 0, ошибка no_stream" in capsys.readouterr().out
    assert cars.collect(store, "w", ["dead"], 1) == 1


def test_recording_needs_an_open_licence_and_is_read_once(monkeypatch):
    import nuqta_cv.live as live
    import yt_dlp

    info = {"url": "u", "duration": 60, "width": 3840, "height": 2160, "channel": "Автор", "license": None}
    monkeypatch.setattr(yt_dlp.YoutubeDL, "extract_info", lambda self, url, download: info)
    link = "https://www.youtube.com/watch?v=abcdefghijk"
    with pytest.raises(ValueError, match="not_free"):
        cars.recording(link)
    info["license"] = "Creative Commons Attribution license (reuse allowed)"
    rec = cars.recording(link)
    assert rec["size"] == {"width": 1920, "height": 1080} and rec["credit"]["author"] == "Автор"
    monkeypatch.setattr(live, "ffmpeg_reader", lambda url, **_: (iter("abc"), lambda: None))
    assert [f for *_, f in cars.recording_frames(rec, 5)] == ["a", "b", "c"]
    monkeypatch.setattr(live, "ffmpeg_reader", lambda url, **_: (iter(()), lambda: None))
    with pytest.raises(ValueError, match="no_stream"):
        list(cars.recording_frames(rec, 5))
