import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

import count
from nuqta_cv.aggregate import Tables
from nuqta_cv.sync import Sync, windows

CV = Path(__file__).resolve().parents[1]


@pytest.fixture
def site():
    class H(BaseHTTPRequestHandler):
        got, code = [], 200

        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["content-length"])))
            H.got.append((self.path, self.headers["authorization"], body))
            self.send_response(H.code)
            self.end_headers()
            self.wfile.write(json.dumps({"accepted": len(body["windows"]), "skipped": 0, "status": "running"}).encode())

        def log_message(self, *a):
            pass

    srv = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    H.url = f"http://127.0.0.1:{srv.server_port}"
    yield H
    srv.shutdown()


def table(ts="2026-12-23T04:00:00Z", covered=100.0, n=7):
    return Tables(
        agg_15m=[{"line_or_zone_id": "sidewalk", "ts_15m": ts, "class": "person", "direction": "left", "count": n, "dwell_p50": None, "dwell_p90": None}],
        agg_people_15m=[{"ts_15m": ts, "age_band": "неизвестно", "gender": "неизвестно", "count": n}],
        agg_cars_15m=[{"ts_15m": ts, "make_model": "другое", "parked_or_passing": "passing", "count": 3}],
        measurement_quality_15m=[{"ts_15m": ts, "fps": 6.0, "frames_processed_pct": 100.0, "camera_ok": True, "covered_pct": covered}],
    )


def test_window_has_only_counts_and_site_words():
    w = windows(table())[0]
    assert w["people"] == [{"ageBand": "unknown", "gender": "unknown", "count": 7}]
    assert w["cars"] == [{"model": "other", "state": "passing", "count": 3}]
    assert "track" not in json.dumps(w)


def test_sends_with_key_and_clears_queue(site, tmp_path):
    s = Sync(site.url, "m-1", "key", "cam-1", tmp_path, log=lambda m: None)
    s.add(table(), demo=False)
    assert s.close() == 0 and s.sent == 1
    path, auth, body = site.got[0]
    assert path == "/api/measurements/m-1/camera/windows" and auth == "Bearer key" and body["cameraId"] == "cam-1"


def test_outage_keeps_windows_until_next_run(site, tmp_path):
    site.code = 503
    a = Sync(site.url, "m-1", "key", "cam-1", tmp_path, log=lambda m: None)
    a.add(table(), demo=False)
    assert a.close() == 1
    site.code = 200
    b = Sync(site.url, "m-1", "key", "cam-1", tmp_path, log=lambda m: None)
    b.add(table(covered=5.0, n=1), demo=False)  # перезапуск в том же окне
    assert b.close() == 0
    assert site.got[-1][2]["windows"][0]["counts"][0]["count"] == 7


def test_wrong_key_stops_and_keeps_data(site, tmp_path):
    site.code = 401
    said = []
    s = Sync(site.url, "m-1", "bad", "cam-1", tmp_path, log=said.append)
    s.add(table(), demo=False)
    assert s.close() == 1 and "401" in said[0] and "bad" not in said[0]


def test_key_never_goes_over_plain_http(tmp_path):
    with pytest.raises(SystemExit):
        Sync("http://example.com", "m", "key", "cam-1", tmp_path)


def test_cli_sends_every_window(site, tmp_path):
    count.main(["--synthetic", "--synthetic-minutes", "45", "--start", "2026-12-22T04:00:00+00:00", "--zones", str(CV / "lines_zones.sample.json"),
                "--measurement", "m-2", "--out-dir", str(tmp_path), "--sync", site.url, "--token", "key"])
    sent = {w["ts"] for _, _, b in site.got for w in b["windows"]}
    assert len(sent) == 3 and all(b["demo"] for _, _, b in site.got)
