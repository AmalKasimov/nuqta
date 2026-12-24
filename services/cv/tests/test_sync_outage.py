"""Обрыв связи, повтор и перезапуск: каждое окно доходит до сайта, и ровно в одном экземпляре.
Сайт здесь — заглушка с тем же правилом, что у настоящего: окно с тем же ts заменяет прежнее (роут проверяет route.test.ts)."""
import json
import socket
import threading
import time
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from nuqta_cv.aggregate import Tables
from nuqta_cv.sync import Sync

T0 = datetime(2026, 12, 21, 2, 0, tzinfo=timezone.utc)
quiet = {"log": lambda m: None}


def ts(i: int) -> str:
    return (T0 + timedelta(minutes=15 * i)).strftime("%Y-%m-%dT%H:%M:%SZ")


def table(first: int, last: int) -> Tables:
    """Окна first..last-1; в окне i прошло 100 + i человек."""
    t = Tables()
    for i in range(first, last):
        t.agg_15m.append({"line_or_zone_id": "sidewalk", "ts_15m": ts(i), "class": "person", "direction": "left", "count": 100 + i, "dwell_p50": None, "dwell_p90": None})
        t.measurement_quality_15m.append({"ts_15m": ts(i), "fps": 6.0, "frames_processed_pct": 100.0, "camera_ok": True, "covered_pct": 100.0})
    return t


class Site:
    """mode: ok | down (503) | lost_answer (данные записаны, ответ не дошёл) | cut_upload (связь пропала посреди отправки)."""

    def __init__(self, port: int = 0):
        self.rows: dict[str, int] = {}
        self.posts, self.mode = 0, "ok"
        site = self

        class H(BaseHTTPRequestHandler):
            def do_POST(self):
                site.posts += 1
                size = int(self.headers["content-length"])
                if site.mode == "cut_upload":
                    self.rfile.read(size // 2)
                    return self.drop()
                body = json.loads(self.rfile.read(size))
                if site.mode == "down":
                    self.send_response(503)
                    self.end_headers()
                    return
                for w in body["windows"]:
                    site.rows[w["ts"]] = w["counts"][0]["count"]
                if site.mode == "lost_answer":
                    return self.drop()
                self.send_response(200)
                self.end_headers()
                self.wfile.write(json.dumps({"accepted": len(body["windows"]), "skipped": 0, "status": "running"}).encode())

            def drop(self):
                self.close_connection = True
                self.connection.shutdown(socket.SHUT_RDWR)

            def log_message(self, *a):
                pass

        self.srv = ThreadingHTTPServer(("127.0.0.1", port), H)
        self.port = self.srv.server_port
        self.url = f"http://127.0.0.1:{self.port}"
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    def stop(self):
        self.srv.shutdown()
        self.srv.server_close()


@pytest.fixture
def site():
    s = Site()
    yield s
    s.stop()


def until(cond, limit=5.0):
    end = time.time() + limit
    while not cond():
        assert time.time() < end, "не дождались"
        time.sleep(0.01)


def expected(n: int) -> dict[str, int]:
    return {ts(i): 100 + i for i in range(n)}


@pytest.mark.parametrize("mode", ["down", "lost_answer", "cut_upload"])
def test_connection_breaks_then_everything_arrives_once(site, tmp_path, mode):
    site.mode = mode
    s = Sync(site.url, "m", "key", "cam-1", tmp_path, retry_s=0.05, **quiet)
    s.add(table(0, 60), demo=False)
    until(lambda: site.posts >= 2)
    assert len(s.pending()) == 60  # без подтверждения с диска не удаляем
    site.mode = "ok"
    until(lambda: not s.pending())
    assert s.close() == 0
    assert site.rows == expected(60)


def test_no_network_for_a_day_counting_goes_on(tmp_path):
    probe = Site()
    port = probe.port
    probe.stop()  # адрес есть, отвечать некому
    s = Sync(f"http://127.0.0.1:{port}", "m", "key", "cam-1", tmp_path, retry_s=0.05, **quiet)
    t0 = time.time()
    for n in range(1, 97):
        s.add(table(0, n), demo=False)  # таблицы растут, как в count.py
    assert time.time() - t0 < 5  # подсчёт отправку не ждёт
    assert len(s.pending()) == 96
    back = Site(port)
    try:
        until(lambda: not s.pending())
        s.close()
        assert back.rows == expected(96)
    finally:
        back.stop()


def test_process_dies_and_next_run_delivers(site, tmp_path):
    site.mode = "down"
    a = Sync(site.url, "m", "key", "cam-1", tmp_path, retry_s=60, **quiet)
    a.add(table(0, 5), demo=False)
    until(lambda: site.posts >= 1)
    a.rejected = True  # процесс «убит»: close() не звали, больше ничего не шлёт
    site.mode = "ok"
    b = Sync(site.url, "m", "key", "cam-1", tmp_path, retry_s=60, **quiet)
    b.add(table(5, 8), demo=False)
    assert b.close() == 0
    assert site.rows == expected(8)


def test_broken_file_after_power_loss_does_not_stop_the_rest(site, tmp_path):
    folder = tmp_path / "m" / "cam-1"
    folder.mkdir(parents=True)
    (folder / f"{ts(0).replace(':', '')}.json").write_text('{"demo": false, "win')
    said = []
    s = Sync(site.url, "m", "key", "cam-1", tmp_path, retry_s=60, log=said.append)
    s.add(table(1, 4), demo=False)
    assert s.close() == 0
    assert site.rows == {ts(i): 100 + i for i in range(1, 4)}
    assert any("повреждён" in m for m in said) and list(folder.glob("*.bad"))


def test_restart_in_same_window_while_old_file_is_being_sent(site, tmp_path):
    """Подсчёт перезаписывает окно, пока отправка его читает и удаляет: никто не падает, последнее значение доходит."""
    s = Sync(site.url, "m", "key", "cam-1", tmp_path, retry_s=0.001, **quiet)
    for n in range(400):
        t = table(0, 1)
        t.agg_15m[0]["count"] = n
        s._added = 0  # как новый запуск в том же окне
        s.add(t, demo=False)
    assert s.close() == 0
    assert site.rows == {ts(0): 399}


def test_queues_of_two_cameras_and_measurements_do_not_mix(site, tmp_path):
    site.mode = "down"
    for m, cam in (("m-1", "cam-1"), ("m-1", "cam-2"), ("m-2", "cam-1")):
        s = Sync(site.url, m, "key", cam, tmp_path, retry_s=60, **quiet)
        s.add(table(0, 2), demo=False)
        assert s.close() == 2
    assert len(list(tmp_path.rglob("*.json"))) == 6


def test_windows_skipped_by_site_stay_on_disk(tmp_path):
    """Часы камеры спешат: сайт такое окно не берёт, но данные не пропадают и отправку не держат."""
    import json
    import threading
    from http.server import BaseHTTPRequestHandler, HTTPServer

    from nuqta_cv.sync import Sync

    posts = []

    class Site(BaseHTTPRequestHandler):
        def do_POST(self):
            posts.append(json.loads(self.rfile.read(int(self.headers["content-length"])))["windows"])
            self.send_response(200)
            self.end_headers()
            self.wfile.write(json.dumps({"accepted": len(posts[-1]) - 1, "skipped": 1, "status": "running"}).encode())

        def log_message(self, *a):
            pass

    site = HTTPServer(("127.0.0.1", 0), Site)
    threading.Thread(target=site.serve_forever, daemon=True).start()
    folder = tmp_path / "m" / "c"
    folder.mkdir(parents=True)
    for h in ("08", "23"):
        (folder / f"2027-03-01T{h}0000Z.json").write_text(json.dumps({"demo": False, "window": {"ts": f"2027-03-01T{h}:00:00Z", "coveredPct": 100}}))
    log = []
    sync = Sync(f"http://127.0.0.1:{site.server_port}", "m", "k", "c", tmp_path, retry_s=0.05, log=log.append)
    assert sync.close() == 0
    site.shutdown()
    assert len(posts) == 1 and len(list(folder.glob("*.skipped"))) == 2
    assert "часы камеры спешат" in log[0]
