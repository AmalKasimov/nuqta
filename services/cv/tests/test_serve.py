"""Сервер камер: какие ссылки пускаем, что видно снаружи, что лица и номера скрыты до отправки."""
import json
import socket
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

import pytest

import serve


@pytest.fixture
def dns(monkeypatch):
    table = {"cams.example": "93.184.216.34", "lan.example": "192.168.1.20", "evil.example": "127.0.0.1", "meta.example": "169.254.169.254"}

    def fake(host, port, *_, **__):
        ip = table.get(host, host)
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, port))]

    monkeypatch.setattr(serve.socket, "getaddrinfo", fake)


def test_check_url(dns):
    assert serve.check_url(" https://cams.example/a.m3u8 ", False) == "https://cams.example/a.m3u8"
    assert serve.check_url("rtsp://lan.example/1", True)
    for bad in ("file:///etc/passwd.mp4", "pipe:0", "concat:a.mp4", "https://", "https://evil.example/x.mp4", "http://meta.example/", "rtsp://lan.example/1"):
        with pytest.raises(ValueError):
            serve.check_url(bad, False)
    for bad in ("http://evil.example/", "http://meta.example/"):  # локальная сеть разрешена, сам компьютер — нет
        with pytest.raises(ValueError):
            serve.check_url(bad, True)


def test_http(dns):
    hub = serve.Hub("yolo11n.pt", False)
    srv = ThreadingHTTPServer(("127.0.0.1", 0), serve.make_handler(hub))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_port}"

    def post(body, **headers):
        req = urllib.request.Request(f"{base}/sources", json.dumps(body).encode(), {"content-type": "application/json", **headers})
        return json.load(urllib.request.urlopen(req, timeout=5))

    try:
        items = json.load(urllib.request.urlopen(f"{base}/sources", timeout=5))["items"]
        assert items[0]["line"]["a"] == {"x": 0.5, "y": 250 / 720}
        cam = post({"url": "https://cams.example/a.m3u8?token=secret", "name": "Дверь"})
        assert cam["name"] == "Дверь" and "secret" not in json.dumps(cam)
        assert post({"url": "https://cams.example/a.m3u8?token=secret"})["id"] == cam["id"]
        for body, headers, code in [({"url": "file:///a.mp4"}, {}, 400), ({}, {}, 400), ({"url": "https://cams.example/b.m3u8"}, {"Host": "evil.example"}, 403)]:
            with pytest.raises(urllib.error.HTTPError) as e:
                post(body, **headers)
            assert e.value.code == code
    finally:
        srv.shutdown()


def test_head_share_grows_when_close():
    assert [serve.head_share(y, w, h, 4 / 3) for w, y, h in ((0.2, 0.1, 0.8), (0.2, 0.2, 0.8), (0.4, 0.1, 0.9), (0.8, 0, 1))] == [0.24, 0.5, 0.7, 1]


def test_to_hide():
    def box(kind, conf, w, h):
        return {"kind": kind, "conf": conf, "x": 0, "y": 0, "w": w, "h": h}

    front, person = box("truck", 0.2, 0.72, 0.94), box("person", 0.16, 0.05, 0.2)
    assert serve.to_hide([front, person], [[], []]) == [person]  # витрина, а не машина
    seen = box("car", 0.15, 0.6, 0.7)
    assert front in serve.to_hide([front], [[seen], []])
    for near in (box("person", 0.2, 0.9, 1), box("car", 0.8, 0.9, 0.9)):  # вплотную: видит только взгляд издали
        assert serve.to_hide([], [[near], []]) == [near] == serve.to_hide([], [[], [near]])
    assert serve.to_hide([], [[box("person", 0.9, 0.2, 0.9)], [box("car", 0.9, 0.3, 0.3)]]) == []


def test_pace_drops_frames_only_when_slow():
    def shown(work):
        pace, n = serve.Pace(0.125), 0
        for _ in range(80):  # 10 секунд потока
            if not pace.skip():
                n += 1
                pace.spent(work)
        return n

    assert shown(0.05) == shown(0.125) == 80
    assert 9.5 <= shown(0.17) * 0.17 <= 10.5  # успеваем ровно столько, сколько идёт время


def test_hide_identity():
    np = pytest.importorskip("numpy")
    pytest.importorskip("cv2")
    rng = np.random.default_rng(1)
    frame = rng.integers(0, 255, (360, 640, 3), dtype=np.uint8)
    before = frame.copy()
    serve.hide_identity(frame, [{"kind": "person", "x": 0.25, "y": 0.25, "w": 0.1, "h": 0.5}, {"kind": "car", "x": 0.6, "y": 0.5, "w": 0.2, "h": 0.2}])
    head = frame[92:130, 162:222]
    assert len(np.unique(head.reshape(-1, 3), axis=0)) <= 25  # от лица осталось 5×5 цветов
    assert (frame[150:260, 162:222] == before[150:260, 162:222]).all()  # тело не тронуто
    assert (frame[222:245, 400:500] != before[222:245, 400:500]).any()  # номер скрыт
