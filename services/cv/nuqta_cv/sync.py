"""Отправка 15-минутных окон в замер на сайте. Каждое окно сначала ложится файлом в очередь (только счётчики,
без кадров и треков) и удаляется после подтверждения: обрыв связи и перезапуск ничего не теряют.
Отправка идёт в своём потоке — подсчёт её не ждёт."""
from __future__ import annotations

import json
import os
import re
import threading
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from .aggregate import OTHER_MODEL, UNKNOWN, Tables

BATCH = 48  # окон в одном запросе: половина суток
RETRY_S = 60.0
TIMEOUT_S = 20.0


def windows(tables: Tables) -> list[dict]:
    """Таблицы docs/07 §B3 → окна контракта CameraWindow (docs/08 §Камера)."""
    out = {q["ts_15m"]: {
        "ts": q["ts_15m"], "cameraOk": q["camera_ok"], "coveredPct": q["covered_pct"], "framesPct": q["frames_processed_pct"], "fps": q["fps"],
        "counts": [], "people": [], "cars": [],
    } for q in tables.measurement_quality_15m}
    for r in tables.agg_15m:
        out[r["ts_15m"]]["counts"].append({"id": r["line_or_zone_id"], "class": r["class"], "direction": r["direction"], "count": r["count"], "dwellP50": r["dwell_p50"], "dwellP90": r["dwell_p90"]})
    for r in tables.agg_people_15m:
        out[r["ts_15m"]]["people"].append({"ageBand": "unknown" if r["age_band"] == UNKNOWN else r["age_band"], "gender": "unknown" if r["gender"] == UNKNOWN else r["gender"], "count": r["count"]})
    for r in tables.agg_cars_15m:
        out[r["ts_15m"]]["cars"].append({"model": "other" if r["make_model"] == OTHER_MODEL else r["make_model"], "state": r["parked_or_passing"], "count": r["count"]})
    return list(out.values())


class Sync:
    def __init__(self, site: str, measurement: str, token: str, camera_id: str, outbox: Path, *, retry_s: float = RETRY_S, log=lambda m: print(m, flush=True)):
        url = urllib.parse.urlsplit(site)
        # Ключ не должен идти по сети открытым текстом; http — только для сайта на этой же машине.
        if url.scheme != "https" and not (url.scheme == "http" and url.hostname in ("localhost", "127.0.0.1", "::1")):
            raise SystemExit("--sync: нужен адрес https://…")
        self.url = f"{site.rstrip('/')}/api/measurements/{urllib.parse.quote(measurement, safe='')}/camera/windows"
        self.token, self.camera_id, self.retry_s, self.log = token, camera_id, retry_s, log
        self.dir = outbox / re.sub(r"[^A-Za-z0-9_-]", "_", measurement) / re.sub(r"[^A-Za-z0-9_-]", "_", camera_id)
        self.dir.mkdir(parents=True, exist_ok=True)
        self.sent = 0
        self.rejected = False  # ключ или данные не приняты: повтор не поможет
        self._added = 0
        self._files = threading.Lock()  # очередь трогают два потока: подсчёт кладёт, отправка читает и удаляет
        self._wake, self._stop = threading.Event(), threading.Event()
        self._thread = threading.Thread(target=self._loop, name="nuqta-sync", daemon=True)
        self._thread.start()

    def add(self, tables: Tables, *, demo: bool) -> None:
        """Новые закрытые окна → в очередь. Уже добавленные в этом запуске повторно не пишем."""
        ready = windows(tables)
        for w in ready[self._added:]:
            path = self.dir / f"{w['ts'].replace(':', '')}.json"
            with self._files:
                # Перезапуск посреди окна: огрызок не затирает неотправленное полное окно.
                old = self._read(path)
                if old and old[1]["window"]["coveredPct"] > w["coveredPct"]:
                    continue
                tmp = path.with_suffix(".tmp")
                with tmp.open("w", encoding="utf-8") as f:
                    f.write(json.dumps({"demo": demo, "window": w}, ensure_ascii=False))
                    f.flush()
                    os.fsync(f.fileno())  # питание у камеры пропадает без предупреждения
                tmp.replace(path)
        self._added = len(ready)
        self._wake.set()

    def _read(self, path: Path) -> tuple[bytes, dict] | None:
        """Окно из очереди. Файла уже нет (доставлен) — None; повреждённый откладываем: он не должен держать остальные."""
        try:
            raw = path.read_bytes()
        except FileNotFoundError:
            return None
        try:
            item = json.loads(raw)
            item["demo"], item["window"]["coveredPct"]
        except (ValueError, KeyError, TypeError):
            path.replace(path.with_suffix(".bad"))
            self.log(f"файл окна повреждён, отложен: {path.with_suffix('.bad')}")
            return None
        return raw, item

    def pending(self) -> list[Path]:
        return sorted(self.dir.glob("*.json"))

    def close(self) -> int:
        """Последняя попытка отправить всё; возвращает, сколько окон осталось в очереди."""
        self._stop.set()
        self._wake.set()
        self._thread.join(timeout=TIMEOUT_S * 3)
        return len(self.pending())

    def _loop(self) -> None:
        while True:
            self._wake.wait(self.retry_s)
            self._wake.clear()
            stopping = self._stop.is_set()
            if not self.rejected:
                try:
                    self._drain()
                except Exception as e:  # noqa: BLE001 — отправка не должна останавливать подсчёт
                    self.log(f"отправка: {e}; повторю через {self.retry_s:.0f} с")
            if stopping:
                return

    def _drain(self) -> None:
        while files := self.pending()[:BATCH]:
            with self._files:
                items = [(f, *got) for f in files if (got := self._read(f))]
            if not items:
                continue
            parsed = [item for _, _, item in items]
            demo = parsed[0]["demo"]
            same = [i for i, p in enumerate(parsed) if p["demo"] == demo]
            body = json.dumps({"cameraId": self.camera_id, "demo": demo, "windows": [parsed[i]["window"] for i in same]}).encode()
            req = urllib.request.Request(self.url, data=body, method="POST", headers={"content-type": "application/json", "authorization": f"Bearer {self.token}", "user-agent": "nuqta-camera/1"})
            try:
                with urllib.request.urlopen(req, timeout=TIMEOUT_S) as res:
                    ack = json.loads(res.read())
            except urllib.error.HTTPError as e:
                if e.code in (400, 401, 404, 413):
                    self.rejected = True
                    self.log(f"сайт не принял данные ({e.code}): проверьте замер и ключ. Окна остались в {self.dir}")
                    return
                raise
            with self._files:
                for i in same:
                    f, sent, _ = items[i]
                    if f.exists() and f.read_bytes() == sent:  # пока слали, окно могли дописать — тогда оно уйдёт ещё раз
                        # Сайт что-то пропустил, но не говорит, что именно: пачку не удаляем, а откладываем.
                        f.replace(f.with_suffix(".skipped")) if ack["skipped"] else f.unlink()
            self.sent += ack["accepted"]
            if ack["skipped"]:
                self.log(f"сайт пропустил окон: {ack['skipped']} — вне дат замера или часы камеры спешат. Копии лежат в {self.dir} (*.skipped)")
