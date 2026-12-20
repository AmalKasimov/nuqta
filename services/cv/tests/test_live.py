"""Живое чтение: обрыв или зависание потока не вешает замер — идут пустые такты и переподключение."""
import itertools
import time

from nuqta_cv.live import paced


def test_stall_yields_heartbeats_then_reconnects():
    opened = []

    def open_reader():
        n = len(opened)
        opened.append(n)
        if n == 0:  # первый поток: 2 кадра и зависание
            def gen():
                yield "a"
                yield "b"
                time.sleep(10)
            return gen(), lambda: None
        return iter(["c", "d"]), lambda: None  # второй: 2 кадра и конец

    t0 = time.time()
    out = list(itertools.islice(paced(open_reader, fps=20, stall_s=0.3, grace_s=0.1, backoff_s=0.05), 40))
    assert time.time() - t0 < 3
    frames = [x for x in out if x is not None]
    assert frames[:4] == ["a", "b", "c", "d"]
    assert None in out  # во время зависания — пустые такты, а не тишина
    assert len(opened) >= 2  # переподключился


def test_open_failure_is_retried_not_raised():
    calls = []

    def open_reader():
        calls.append(1)
        if len(calls) < 3:
            raise RuntimeError("token expired")
        return iter(["x"]), lambda: None

    out = list(itertools.islice(paced(open_reader, fps=50, stall_s=0.2, grace_s=0.05, backoff_s=0.01), 30))
    assert "x" in out and len(calls) >= 3


def test_bursty_hls_within_grace_gives_no_heartbeats():
    def open_reader():
        def gen():
            for _ in range(3):  # пачки по 3 кадра с паузой 0,3 с — нормальный HLS
                yield from ("f", "f", "f")
                time.sleep(0.3)
        return gen(), lambda: None

    out = list(itertools.islice(paced(open_reader, fps=50, stall_s=5, grace_s=1.0), 9))
    assert out == ["f"] * 9
