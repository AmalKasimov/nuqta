#!/usr/bin/env python3
"""Сбор и разметка машин для обучения модели марок: python services/cv/cars.py [--port 8776] [--allow-lan]
Запись или ссылка → YOLO → вырезки машин без читаемых номеров → страница, где человек выбирает модель.
Слушает только 127.0.0.1. Видео не сохраняется, вырезки и метки лежат в services/cv/dataset/cars (в git не попадают)."""
from __future__ import annotations

import argparse
import json
import re
import sys
import tempfile
import threading
import time
import uuid
from collections.abc import Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))

from nuqta_cv.car_models import NAMES  # noqa: E402
from nuqta_cv.crops import VIEWS, Collector, Seen  # noqa: E402
from serve import FIRST_FRAME_S, check_url  # noqa: E402

HERE = Path(__file__).resolve().parent
TOKENS = HERE.parents[1] / "apps/web/app/globals.css"
MODELS = NAMES  # порядок — порядок кнопок: сначала массовые
OTHER, BAD = "другое", "bad"
LABELS = {*MODELS, OTHER, BAD}
TARGET = 300  # фото на модель для первого обучения
FPS = 4.0
LONG_SIDE = 1920
MAX_FILE = 8 * 1024**3
MAX_MINUTES = 120


class Store:
    """Вырезки и метки. Метка одна на машину: с неё до трёх вырезок."""

    def __init__(self, root: Path):
        self.root, self.lock = root, threading.Lock()
        root.mkdir(parents=True, exist_ok=True)
        self.index = root / "cars.json"
        self.cars: dict[str, dict] = json.loads(self.index.read_text()) if self.index.exists() else {}

    def _save(self) -> None:
        tmp = self.index.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.cars, ensure_ascii=False, indent=1))
        tmp.replace(self.index)

    def add(self, images: list[Any], source: str, label: str | None = None, credit: dict | None = None) -> None:
        import cv2

        cid = uuid.uuid4().hex[:12]
        files = []
        for i, img in enumerate(images):
            name = f"{cid}-{i}.jpg"
            cv2.imwrite(str(self.root / name), img, [cv2.IMWRITE_JPEG_QUALITY, 90])
            files.append(name)
        with self.lock:
            self.cars[cid] = {"files": files, "source": source, "day": time.strftime("%Y-%m-%d"), "label": label}
            if credit:
                self.cars[cid]["credit"] = credit
            self._save()

    def label(self, cid: str, label: str | None) -> None:
        if label is not None and label not in LABELS:
            raise ValueError("bad_label")
        with self.lock:
            if cid not in self.cars:
                raise ValueError("not_found")
            self.cars[cid]["label"] = label
            self._save()

    def view(self) -> dict:
        with self.lock:
            counts = dict.fromkeys([*MODELS, OTHER, BAD], 0)
            queue = []
            for cid, c in self.cars.items():
                if c["label"] is None:
                    queue.append({"id": cid, "files": c["files"]})
                else:
                    counts[c["label"]] += len(c["files"])
            return {"models": MODELS, "target": TARGET, "counts": counts, "left": len(queue), "queue": queue[:12]}


def file_frames(path: str) -> Iterator[tuple[float, float, Any]]:
    """Кадры файла FPS раз в секунду: (секунда ролика, доля пройденного, кадр)."""
    import cv2

    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        raise ValueError("bad_file")
    try:
        fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
        total = cap.get(cv2.CAP_PROP_FRAME_COUNT)
        step, i = max(1, round(fps / FPS)), 0
        while cap.grab():
            if i % step == 0:
                ok, frame = cap.retrieve()
                if ok:
                    k = LONG_SIDE / max(frame.shape[:2])
                    if k < 1:
                        frame = cv2.resize(frame, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
                    yield i / fps, min(1.0, i / total) if total > 0 else 0.0, frame
            i += 1
        if i == 0:
            raise ValueError("bad_file")
    finally:
        cap.release()


def recording(url: str) -> dict | None:
    """Готовый ролик YouTube. Берём только с открытой лицензией (Creative Commons). Прямой эфир и другие сайты — None."""
    from nuqta_cv.stream import youtube_id

    vid = youtube_id(url)
    if not vid:
        return None
    import yt_dlp

    page = f"https://www.youtube.com/watch?v={vid}"
    opts = {"quiet": True, "no_warnings": True, "format": "bv*[height<=1080][vcodec^=avc1]/bv*[height<=1080]/b"}
    try:
        with yt_dlp.YoutubeDL(opts) as y:
            e = y.extract_info(page, download=False)
    except yt_dlp.utils.DownloadError as err:
        raise ValueError("no_stream") from err
    if e.get("is_live") or not e.get("duration") or not e.get("width"):
        return None
    if "creative commons" not in (e.get("license") or "").lower():
        raise ValueError("not_free")
    k = min(1.0, LONG_SIDE / max(e["width"], e["height"]))
    return {"url": e["url"], "headers": e.get("http_headers") or {}, "seconds": float(e["duration"]),
            "size": {"width": int(e["width"] * k) // 2 * 2, "height": int(e["height"] * k) // 2 * 2},
            "credit": {"page": page, "author": e.get("channel") or "", "license": "CC BY (YouTube)"}}


def recording_frames(rec: dict, minutes: float) -> Iterator[tuple[float, float, Any]]:
    """Ролик один раз с начала, не дольше minutes. Кадры только в памяти. Отказ сайта — ошибка, обходов нет."""
    from nuqta_cv.live import ffmpeg_reader

    limit, n = min(rec["seconds"], minutes * 60), 0
    frames, close = ffmpeg_reader(rec["url"], fps=FPS, headers=rec["headers"], **rec["size"])
    try:
        for frame in frames:
            n += 1
            yield n / FPS, min(1.0, n / FPS / limit), frame
            if n / FPS >= limit:
                return
    finally:
        close()
    if n == 0:
        raise ValueError("no_stream")


def link_frames(url: str, minutes: float) -> Iterator[tuple[float, float, Any]]:
    """Кадры камеры. Пока новых нет, отдаёт None: так «Остановить» срабатывает сразу. Обрыв — переподключение."""
    from nuqta_cv.live import ffmpeg_reader, paced
    from nuqta_cv.stream import resolve_source

    def resolve():
        try:
            return resolve_source(url)
        except (SystemExit, Exception) as e:  # resolve_source бросает SystemExit
            raise ValueError("no_stream") from e

    first = [resolve()]

    def open_reader():
        src = first.pop() if first else resolve()  # токены истекают: дальше — свежая ссылка
        return ffmpeg_reader(src.url, fps=FPS, headers=src.headers)

    began, n = time.time(), 0
    frames = paced(open_reader, fps=FPS, grace_s=0.5)
    try:
        for frame in frames:
            n += frame is not None
            spent = time.time() - began
            if n == 0 and spent > FIRST_FRAME_S:
                raise ValueError("no_stream")
            yield n / FPS, min(1.0, spent / 60 / minutes), frame
            if spent >= minutes * 60:
                return
    finally:
        frames.close()


def open_link(url: str, minutes: float) -> tuple[Iterator[tuple[float, float, Any]], dict | None]:
    """Ссылка → кадры и автор: открытый ролик читаем целиком, остальное считаем живой камерой."""
    rec = recording(url)
    return (recording_frames(rec, minutes), rec["credit"]) if rec else (link_frames(url, minutes), None)


class Job:
    """Один сбор за раз: модель одна, видеокарта одна."""

    def __init__(self, store: Store, weights: str):
        self.store, self.weights = store, weights
        self.lock = threading.Lock()
        self.running = False
        self.stopping = False
        self.name, self.error = "", None
        self.done, self.saved = 0.0, 0
        self.credit: dict | None = None

    def view(self) -> dict:
        return {"running": self.running, "stopping": self.stopping, "name": self.name, "done": round(self.done, 3), "saved": self.saved, "error": self.error}

    def start(self, name: str, frames: Iterator[tuple[float, float, Any]], cleanup=lambda: None, credit: dict | None = None) -> None:
        with self.lock:
            if self.running:
                cleanup()
                raise ValueError("busy")
            self.running, self.stopping, self.name, self.error, self.done, self.saved, self.credit = True, False, name, None, 0.0, 0, credit
        threading.Thread(target=self._run, args=(frames, cleanup), daemon=True).start()

    def _run(self, frames: Iterator[tuple[float, float, Any]], cleanup) -> None:
        try:
            self._loop(frames)
        except ValueError as e:
            self.error = str(e) if re.fullmatch(r"[a-z_]+", str(e)) else "other"
        except Exception as e:
            print(f"[сбор] {type(e).__name__}: {e}", flush=True)
            self.error = "other"
        finally:
            cleanup()
            self.running = False

    def _loop(self, frames: Iterator[tuple[float, float, Any]]) -> None:
        from ultralytics import YOLO

        from nuqta_cv.detect import COCO_CLASSES, _device

        model, device, pick = YOLO(self.weights), _device(), Collector(1 if self.credit else VIEWS)  # ролик снят на ходу: номер трека прыгает на соседнюю машину
        try:
            for ts, done, frame in frames:
                if self.stopping:
                    break
                if frame is None:
                    continue
                r = model.track(frame, persist=True, tracker=str(HERE / "nuqta_cv/tracker.yaml"), conf=0.1, imgsz=960,
                                classes=list(COCO_CLASSES), verbose=False, save=False, device=device)[0]
                b = r.boxes
                ids = b.id.int().tolist() if b.id is not None else [None] * len(b)
                seen = [Seen(COCO_CLASSES[c], p, tuple(xy), i) for xy, c, p, i in zip(b.xyxy.tolist(), b.cls.int().tolist(), b.conf.tolist(), ids)]
                self._keep(pick.update(frame, seen, ts))
                self.done = done
        finally:
            frames.close()
        self._keep(pick.finish())

    def _keep(self, cars: list[list[Any]]) -> None:
        for images in cars:
            self.store.add(images, self.name, credit=self.credit)
            self.saved += 1


def page() -> bytes:
    """Цвета — из токенов сайта, чтобы не разошлись."""
    tokens = "".join(re.findall(r"--color-[\w-]+:[^;]+;", TOKENS.read_text()))
    return (HERE / "cars.html").read_text().replace("/*tokens*/", f":root{{{tokens}}}").encode()


def make_handler(store: Store, job: Job, allow_lan: bool):
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *args) -> None:
            pass

        def _send(self, code: int, raw: bytes, kind: str) -> None:
            self.send_response(code)
            self.send_header("content-type", kind)
            self.send_header("content-length", str(len(raw)))
            self.send_header("cache-control", "no-store")
            self.send_header("x-content-type-options", "nosniff")
            self.end_headers()
            self.wfile.write(raw)

        def _json(self, code: int, body: dict) -> None:
            self._send(code, json.dumps(body, ensure_ascii=False).encode(), "application/json; charset=utf-8")

        def _allowed(self) -> bool:
            # Только со своей страницы: чужой сайт не подделает ни имя хоста, ни этот заголовок без разрешения CORS.
            local = (self.headers.get("host") or "").rsplit(":", 1)[0] in ("127.0.0.1", "localhost")
            if local and (self.command == "GET" or self.headers.get("x-nuqta") == "1"):
                return True
            self.close_connection = True
            self._json(403, {"error": "forbidden"})
            return False

        def do_GET(self) -> None:
            if not self._allowed():
                return
            path = urlsplit(self.path).path
            if path == "/":
                return self._send(200, page(), "text/html; charset=utf-8")
            if path == "/state":
                return self._json(200, {**store.view(), "job": job.view()})
            m = re.fullmatch(r"/crops/([0-9a-f]{12}-\d\.jpg)", path)
            if m and (store.root / m.group(1)).is_file():
                return self._send(200, (store.root / m.group(1)).read_bytes(), "image/jpeg")
            self._json(404, {"error": "not_found"})

        def do_POST(self) -> None:
            if not self._allowed():
                return
            n = int(self.headers.get("content-length") or 0)
            path = urlsplit(self.path).path
            try:
                if path == "/collect/file":
                    self._file(n)
                else:
                    if n > 4000:
                        self.close_connection = True
                        raise ValueError("bad_request")
                    self._command(path, json.loads(self.rfile.read(n) or b"{}"))
            except (KeyError, TypeError):
                return self._json(400, {"error": "bad_request"})
            except ValueError as e:
                return self._json(400, {"error": str(e) if re.fullmatch(r"[a-z_]+", str(e)) else "bad_request"})
            self._json(200, {**store.view(), "job": job.view()})

        def _command(self, path: str, body: dict) -> None:
            if path == "/label":
                store.label(str(body["id"]), body["label"])
            elif path == "/stop":
                job.stopping = True
            elif path == "/collect/link":
                url = check_url(str(body["url"]), allow_lan)
                minutes = min(MAX_MINUTES, max(1.0, float(body.get("minutes") or 10)))
                frames, credit = open_link(url, minutes)
                job.start(urlsplit(url).hostname or "камера", frames, credit=credit)
            else:
                raise ValueError("not_found")

        def _file(self, n: int) -> None:
            """Копия нужна, пока ролик читается (у MP4 оглавление бывает в конце); потом сразу удаляется."""
            if job.running or not 0 < n <= MAX_FILE:
                self.close_connection = True
                raise ValueError("busy" if job.running else "bad_file")
            tmp = tempfile.NamedTemporaryFile(prefix="nuqta-", suffix=".video", delete=False)
            drop = lambda: Path(tmp.name).unlink(missing_ok=True)  # noqa: E731
            try:
                left = n
                while left:
                    chunk = self.rfile.read(min(left, 1 << 20))
                    if not chunk:
                        raise ValueError("bad_file")
                    tmp.write(chunk)
                    left -= len(chunk)
                tmp.close()
            except Exception:
                self.close_connection = True
                tmp.close()
                drop()
                raise
            name = Path(unquote(self.headers.get("x-name") or "запись")).name[:80]
            job.start(name, file_frames(tmp.name), drop)

    return Handler


def collect(store: Store, weights: str, urls: list[str], minutes: float) -> int:
    """Сбор без страницы: камеры по очереди. Неработающая камера не мешает остальным."""
    failed = 0
    for url in urls:
        job = Job(store, weights)
        job.running, job.name = True, url
        try:
            frames, job.credit = open_link(url, minutes)
        except ValueError as e:
            job.error = str(e)
        else:
            job._run(frames, lambda: None)
        failed += job.error is not None
        print(f"{url}: машин {job.saved}" + (f", ошибка {job.error}" if job.error else ""), flush=True)
    return 1 if failed == len(urls) else 0


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--port", type=int, default=8776)
    p.add_argument("--weights", default="yolo11s.pt")
    p.add_argument("--allow-lan", action="store_true", help="разрешить камеры в локальной сети (rtsp://192.168…)")
    p.add_argument("--data", type=Path, default=HERE / "dataset/cars")
    p.add_argument("--collect", nargs="+", metavar="ССЫЛКА", help="собрать машины с этих камер по очереди и выйти; страница в это время должна быть выключена")
    p.add_argument("--minutes", type=float, default=20, help="сколько минут смотреть каждую камеру")
    a = p.parse_args()
    if a.collect:
        return collect(Store(a.data), a.weights, a.collect, a.minutes)
    for old in Path(tempfile.gettempdir()).glob("nuqta-*.video"):  # остались, если прошлый запуск оборвали
        old.unlink(missing_ok=True)
    store = Store(a.data)
    srv = ThreadingHTTPServer(("127.0.0.1", a.port), make_handler(store, Job(store, a.weights), a.allow_lan))
    srv.daemon_threads = True
    print(f"разметка машин: http://127.0.0.1:{a.port}", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
