#!/usr/bin/env python3
"""Уличные камеры для вкладки «Камеры»: python services/cv/serve.py [--port 8765] [--allow-lan]
Ссылка → ffmpeg → YOLO → обезличенный кадр и рамки в браузер (SSE). На диск ничего не пишется.
Слушает только 127.0.0.1; сайт ходит сюда через свой /api/cv (CV_SERVICE_URL)."""
from __future__ import annotations

import argparse
import base64
import ipaddress
import json
import re
import socket
import sys
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))

from nuqta_cv.config import load_lines_zones  # noqa: E402

HERE = Path(__file__).resolve().parent
OUT_W = 960
LOW_CONF = 0.1  # слабые рамки нужны трекеру в браузере (apps/web/lib/vision/tracker.ts): он один для всех источников
HIDE_CONF = 0.15  # лица и номера скрываем и у неуверенных рамок
IMGSZ = 960
# Вплотную модель людей и машины не узнаёт, а издали узнаёт: смотрим ещё раз мельче в 2 и в 4 раза.
# (вход, доля кадра для машины, для человека) — как LOOKS в apps/web/lib/vision/hide.ts.
LOOKS = ((480, 0.05, 0.2), (256, 0.1, 0.3))
HUGE, SURE, SEEN = 0.4, 0.35, 0.2  # огромную и сомнительную машину (витрину) должен подтвердить взгляд 1/2
IDLE_S = 8.0  # никто не смотрит — камера отключается
FIRST_FRAME_S = 45.0
MAX_SOURCES = 24
MAX_RUNNING = 4
# Публичные уличные камеры из LIVE-TEST.md: стоят неподвижно, люди крупно, разметка уже есть.
PRESETS = [("sukhumvit", "Сукхумвит, Бангкок", "https://www.youtube.com/watch?v=UemFRPrl1hk")]


def check_url(url: str, allow_lan: bool) -> str:
    """Только видео по сети. file:, pipe: и адреса самого компьютера ffmpeg не получит."""
    u = urlsplit(url.strip())
    if u.scheme not in ("http", "https", "rtsp", "rtsps") or not u.hostname:
        raise ValueError("bad_url")
    try:
        infos = socket.getaddrinfo(u.hostname, u.port or 443, type=socket.SOCK_STREAM)
    except OSError as e:
        raise ValueError("no_host") from e
    for info in infos:
        ip = ipaddress.ip_address(info[4][0].split("%")[0])
        lan_ok = allow_lan and ip.is_private and not ip.is_loopback and not ip.is_link_local
        if not (ip.is_global or lan_ok):
            raise ValueError("private_host")
    return url.strip()


def _big(dets, person: bool, area: float) -> list[dict]:
    return [d for d in dets if (d["kind"] == "person") == person and d["conf"] >= HIDE_CONF and d["w"] * d["h"] >= area]


def to_hide(dets, looks) -> list[dict]:
    """Что закрыть мозаикой: как toHide в apps/web/lib/vision/hide.ts. looks — рамки того же кадра в порядке LOOKS."""
    confirmed = bool(_big(looks[0], False, SEEN))
    out = [d for d in dets if d["conf"] >= HIDE_CONF
           and (confirmed or d["kind"] == "person" or d["w"] * d["h"] < HUGE or d["conf"] >= SURE)]
    for (_, vehicle, person), look in zip(LOOKS, looks):
        out += _big(look, False, vehicle) + _big(look, True, person)
    return out


def detect(model, frame, imgsz: int, conf: float, device) -> list[dict]:
    from nuqta_cv.detect import COCO_CLASSES

    r = model.predict(frame, conf=conf, iou=0.6, imgsz=imgsz, classes=list(COCO_CLASSES), verbose=False, save=False, device=device)[0]
    h, w = frame.shape[:2]
    if r.boxes is None:
        return []
    return [{"kind": COCO_CLASSES[cls], "conf": round(score, 3), "x": round(x1 / w, 4), "y": round(y1 / h, 4),
             "w": round((x2 - x1) / w, 4), "h": round((y2 - y1) / h, 4)}
            for (x1, y1, x2, y2), cls, score in zip(r.boxes.xyxy.tolist(), r.boxes.cls.int().tolist(), r.boxes.conf.tolist())]


class Pace:
    """Не успеваем за камерой — пропускаем кадр целиком, а не копим отставание. Без мозаики кадр не уходит никогда."""

    def __init__(self, tick: float):
        self.tick, self.debt = tick, 0.0

    def spent(self, seconds: float) -> None:
        self.debt = max(0.0, self.debt + seconds - self.tick)

    def skip(self) -> bool:
        if self.debt < self.tick:
            return False
        self.debt -= self.tick
        return True


def head_share(y: float, bw: float, bh: float, ratio: float) -> float:
    """Какую часть рамки человека закрыть: как headShare в apps/web/lib/vision/hide.ts."""
    if y + bh <= 0.97:
        return 0.24
    wide = bw * ratio / bh
    return 0.5 if wide < 0.45 else 0.7 if wide < 0.7 else 1


def hide_identity(frame, tracks) -> None:
    """Мозаика на голову человека и нижнюю часть машины (номер) — до отправки кадра."""
    import cv2

    h, w = frame.shape[:2]
    for t in tracks:
        x, y, bw, bh = t["x"], t["y"], t["w"], t["h"]
        if t["kind"] == "person":
            a = (x, y - bh * 0.02, x + bw, y + bh * head_share(y, bw, bh, w / h))
        elif t["kind"] == "bike":
            continue
        else:
            a = (x, y + bh * 0.35, x + bw, y + bh)  # как hiddenArea в apps/web/lib/vision/hide.ts
        x1, y1, x2, y2 = max(0, int(a[0] * w)), max(0, int(a[1] * h)), min(w, int(a[2] * w) + 1), min(h, int(a[3] * h) + 1)
        if x2 - x1 < 3 or y2 - y1 < 3:
            continue
        small = cv2.resize(frame[y1:y2, x1:x2], (5, 5), interpolation=cv2.INTER_AREA)
        frame[y1:y2, x1:x2] = cv2.resize(small, (x2 - x1, y2 - y1), interpolation=cv2.INTER_NEAREST)


class Camera:
    def __init__(self, cid: str, name: str, url: str, line=None, weights: str = "yolo11s.pt", fps: float = 8.0):
        self.id, self.name, self.url, self.line, self.weights, self.fps = cid, name, url, line, weights, fps
        self.cond = threading.Condition()
        self.packet: str | None = None
        self.seq = 0
        self.error: str | None = None
        self.viewers = 0
        self.left_at = 0.0
        self.running = False

    def public(self) -> dict:
        return {"id": self.id, "name": self.name, "host": urlsplit(self.url).hostname, "line": self.line}

    def join(self) -> None:
        with self.cond:
            self.viewers += 1
            if not self.running:
                self.running, self.error, self.packet = True, None, None
                threading.Thread(target=self._run, daemon=True).start()

    def leave(self) -> None:
        with self.cond:
            self.viewers -= 1
            self.left_at = time.time()

    def _abandoned(self) -> bool:
        return self.viewers <= 0 and time.time() - self.left_at > IDLE_S

    def _run(self) -> None:
        try:
            self._loop()
        except (Exception, SystemExit) as e:  # resolve_source бросает SystemExit
            print(f"[{self.id}] {type(e).__name__}: {e}", flush=True)
            self.error = "no_stream"
        finally:
            with self.cond:
                self.running = False
                self.cond.notify_all()

    def _loop(self) -> None:
        import cv2
        from ultralytics import YOLO

        from nuqta_cv.detect import _device
        from nuqta_cv.live import ffmpeg_reader, paced
        from nuqta_cv.stream import resolve_source

        src = resolve_source(self.url)
        first = [src]

        def open_reader():
            s = first.pop() if first else resolve_source(self.url)  # токены истекают: переподключение со свежей ссылкой
            return ffmpeg_reader(s.url, fps=self.fps, headers=s.headers)

        model, device, pace = YOLO(self.weights), _device(), Pace(1 / self.fps)
        started, due = time.time(), time.time()
        for frame in paced(open_reader, fps=self.fps):
            if self._abandoned():
                return
            if frame is None:
                if self.seq == 0 and time.time() - started > FIRST_FRAME_S:
                    raise RuntimeError("no frames")
                continue
            due = max(due + 1 / self.fps, time.time() - 1.0)  # HLS приходит пачками — показываем ровно
            time.sleep(max(0.0, due - time.time()))
            if pace.skip():
                continue
            t0 = time.time()
            dets = detect(model, frame, IMGSZ, LOW_CONF, device)
            looks = [detect(model, frame, size, HIDE_CONF, device) for size, _, _ in LOOKS]  # только для мозаики, в счёт не идут
            h, w = frame.shape[:2]
            out = cv2.resize(frame, (OUT_W, round(OUT_W * h / w)), interpolation=cv2.INTER_AREA)
            hide_identity(out, to_hide(dets, looks))
            ok, jpg = cv2.imencode(".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, 72])
            if not ok:
                continue
            body = json.dumps({"t": round(time.time(), 3), "w": out.shape[1], "h": out.shape[0], "ms": round((time.time() - t0) * 1000, 1),
                               "dets": dets, "jpg": base64.b64encode(jpg.tobytes()).decode()})
            with self.cond:
                self.packet, self.seq = body, self.seq + 1
                self.cond.notify_all()
            pace.spent(time.time() - t0)


def preset_line(cid: str):
    lz = load_lines_zones(HERE / f"lines_zones.{cid}.json")
    a, b = lz.lines[0].a, lz.lines[0].b
    return {"a": {"x": a[0] / lz.width, "y": a[1] / lz.height}, "b": {"x": b[0] / lz.width, "y": b[1] / lz.height}}


class Hub:
    def __init__(self, weights: str, allow_lan: bool, presets=PRESETS):
        self.weights, self.allow_lan, self.lock = weights, allow_lan, threading.Lock()
        self.cams = {cid: Camera(cid, name, url, preset_line(cid), weights) for cid, name, url in presets}

    def add(self, url: str, name: str) -> Camera:
        url = check_url(url, self.allow_lan)
        with self.lock:
            for c in self.cams.values():
                if c.url == url:
                    return c
            if len(self.cams) >= MAX_SOURCES:
                raise ValueError("too_many")
            cam = Camera(uuid.uuid4().hex[:12], name.strip()[:60] or (urlsplit(url).hostname or "camera"), url, None, self.weights)
            self.cams[cam.id] = cam
            return cam

    def can_start(self, cam: Camera) -> bool:
        return cam.running or sum(c.running for c in self.cams.values()) < MAX_RUNNING


def make_handler(hub: Hub):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *args) -> None:
            pass

        def _json(self, code: int, body: dict) -> None:
            raw = json.dumps(body, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header("content-type", "application/json; charset=utf-8")
            self.send_header("content-length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def _local(self) -> bool:
            # Чужой сайт в браузере мог бы постучаться сюда через подмену DNS: принимаем только локальное имя.
            if (self.headers.get("host") or "").rsplit(":", 1)[0] in ("127.0.0.1", "localhost"):
                return True
            self._json(403, {"error": "forbidden"})
            return False

        def do_GET(self) -> None:
            if not self._local():
                return
            if self.path == "/sources":
                return self._json(200, {"enabled": True, "items": [c.public() for c in hub.cams.values()]})
            m = re.fullmatch(r"/sources/([a-z0-9]+)/stream", self.path)
            cam = hub.cams.get(m.group(1)) if m else None
            if not cam:
                return self._json(404, {"error": "not_found"})
            self._stream(cam)

        def do_POST(self) -> None:
            if not self._local():
                return
            n = int(self.headers.get("content-length") or 0)
            if self.path != "/sources" or n > 4000 or "application/json" not in (self.headers.get("content-type") or ""):
                self.close_connection = True
                return self._json(400, {"error": "bad_request"})
            try:
                body = json.loads(self.rfile.read(n))
                cam = hub.add(str(body["url"]), str(body.get("name") or ""))
            except ValueError as e:  # JSONDecodeError тоже ValueError
                code = str(e) if re.fullmatch(r"[a-z_]+", str(e)) else "bad_request"
                return self._json(400, {"error": code})
            except (KeyError, TypeError):
                return self._json(400, {"error": "bad_request"})
            self._json(200, cam.public())

        def _event(self, name: str, data: str) -> None:
            self.wfile.write(f"event: {name}\ndata: {data}\n\n".encode())
            self.wfile.flush()

        def _stream(self, cam: Camera) -> None:
            self.close_connection = True
            self.send_response(200)
            self.send_header("content-type", "text/event-stream")
            self.send_header("cache-control", "no-store")
            self.end_headers()
            if not hub.can_start(cam):
                return self._event("fail", "busy")
            cam.join()
            seen = cam.seq
            try:
                while True:
                    with cam.cond:
                        cam.cond.wait_for(lambda: cam.seq != seen or not cam.running, timeout=5)
                        fresh, seen, packet, running, err = cam.seq != seen, cam.seq, cam.packet, cam.running, cam.error
                    if fresh and packet:
                        self._event("frame", packet)
                    elif not running:
                        return self._event("fail", err or "ended")
                    else:
                        self._event("ping", "1")  # заодно замечаем, что вкладку закрыли
            except (BrokenPipeError, ConnectionResetError):
                pass
            finally:
                cam.leave()

    return Handler


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--port", type=int, default=8765)
    p.add_argument("--weights", default="yolo11s.pt")
    p.add_argument("--allow-lan", action="store_true", help="разрешить камеры в локальной сети (rtsp://192.168…)")
    a = p.parse_args()
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), make_handler(Hub(a.weights, a.allow_lan)))
    srv.daemon_threads = True
    print(f"камеры: http://127.0.0.1:{a.port}", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
