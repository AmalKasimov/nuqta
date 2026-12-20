"""Живой поток без зависаний: кадры читаются в фоне, наружу — ровно по такту.
Нет кадра вовремя → None (кадр «не обработан»); поток завис или кончился → переподключение со свежим URL."""
from __future__ import annotations

import queue
import threading
import time
from collections.abc import Callable, Iterator
from typing import Any

Reader = tuple[Iterator[Any], Callable[[], None]]  # (кадры, закрыть)
_EOF = object()


def paced(open_reader: Callable[[], Reader], *, fps: float, stall_s: float = 30.0, grace_s: float = 10.0,
          backoff_s: float = 2.0, max_backoff_s: float = 60.0) -> Iterator[Any]:
    """Бесконечный генератор кадров. HLS приходит пачками, поэтому пустые такты (None, раз в 1/fps) идут,
    только когда кадров нет дольше grace_s; дольше stall_s — переподключение."""
    tick = 1.0 / fps
    delay = backoff_s
    while True:
        try:
            frames, close = open_reader()
        except Exception:
            end = time.time() + delay
            while time.time() < end:  # пока ждём переподключения — пустые такты
                time.sleep(tick)
                yield None
            delay = min(delay * 2, max_backoff_s)
            continue
        q: queue.Queue = queue.Queue(maxsize=int(fps * 5) + 1)

        def pump(frames=frames, q=q) -> None:
            try:
                for f in frames:
                    q.put(f, timeout=stall_s)
                q.put(_EOF, timeout=stall_s)
            except Exception:  # очередь никто не читает (переподключились) — поток просто завершается
                pass

        threading.Thread(target=pump, daemon=True).start()
        last = time.time()
        try:
            while True:
                try:
                    item = q.get(timeout=tick)
                except queue.Empty:
                    gap = time.time() - last
                    if gap > stall_s:
                        break  # завис — переподключаемся
                    if gap > grace_s:
                        yield None
                    continue
                if item is _EOF:
                    break
                last = time.time()
                delay = backoff_s
                yield item
        finally:
            close()
        time.sleep(min(delay, tick))


def ffmpeg_reader(url: str, *, fps: float, headers: dict[str, str] | None = None, width: int = 1280, height: int = 720) -> Reader:
    """Кадры BGR через пайп ffmpeg, только в памяти, масштаб под разметку (1280×720)."""
    import subprocess

    import numpy as np

    from .stream import ffmpeg_header_args

    cmd = ["ffmpeg", "-loglevel", "error", *ffmpeg_header_args(headers or {}), "-reconnect", "1", "-reconnect_streamed", "1",
           "-rw_timeout", "15000000", "-i", url, "-vf", f"fps={fps},scale={width}:{height}", "-f", "rawvideo", "-pix_fmt", "bgr24", "pipe:1"]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE)
    size = width * height * 3

    def frames() -> Iterator[Any]:
        while True:
            buf = proc.stdout.read(size)
            if len(buf) < size:
                return
            yield np.frombuffer(buf, np.uint8).reshape(height, width, 3)

    return frames(), proc.kill
