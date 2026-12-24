#!/usr/bin/env python3
"""Подсчёт потока: python services/cv/count.py --video demo.mp4 --zones lines_zones.json --measurement <id>
Живая веб-камера: --stream <страница камеры | YouTube | m3u8 | rtsp> [--minutes 30].
Без видео: --synthetic (профиль demo: true). Выход: только агрегаты по 15 мин (JSON и/или CSV)."""
from __future__ import annotations

import argparse
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from nuqta_cv.aggregate import Aggregator, Tables  # noqa: E402
from nuqta_cv.config import load_lines_zones  # noqa: E402
from nuqta_cv.output import write_csv, write_json  # noqa: E402
from nuqta_cv.sync import Sync  # noqa: E402


def _fmt(counts: dict[tuple[str, str, str], int]) -> str:
    if not counts:
        return "пока пусто"
    return ", ".join(f"{w}/{c}/{d}={n}" for (w, c, d), n in sorted(counts.items()))


def run(args: argparse.Namespace, on_window=None) -> tuple[Tables, dict]:
    lz = load_lines_zones(args.zones)
    agg = Aggregator(args.measurement, args.camera_id, lz)
    deadline = time.time() + args.minutes * 60 if args.minutes else None
    if args.stream:
        from nuqta_cv import detect, stream

        src = stream.resolve_source(args.stream)
        frames = detect.observations(src.url, start_ts=time.time(), weights=args.weights, live=True, imgsz=args.imgsz,
                                     live_fps=args.fps, headers=src.headers, view_guard=not args.no_view_guard,
                                     reopen=lambda: (lambda s: (s.url, s.headers))(stream.resolve_source(args.stream)))
        demo, source = False, f"stream:{src.provider}:{args.stream}"
        print(f"поток открыт ({src.provider}): {args.stream}", flush=True)
    elif args.synthetic:
        from nuqta_cv import synthetic

        start = datetime.fromisoformat(args.start) if args.start else datetime(2026, 12, 14, 7, 0, tzinfo=timezone.utc)
        frames = synthetic.stream(lz, start, args.synthetic_minutes, args.seed)
        demo, source = True, f"synthetic(seed={args.seed}, minutes={args.synthetic_minutes})"
    else:
        if not args.video:
            raise SystemExit("--video is required unless --synthetic is set")
        from nuqta_cv import detect

        start_ts = datetime.fromisoformat(args.start).timestamp() if args.start else os.path.getmtime(args.video)
        car = detect.yolo_classifier(args.car_weights) if args.car_weights else None
        aud = detect.yolo_classifier(args.audience_weights) if args.audience_weights else None
        frames = detect.observations(args.video, start_ts=start_ts, weights=args.weights, car_clf=car, audience_clf=aud, vid_stride=args.vid_stride, imgsz=args.imgsz,
                                     view_guard=not args.no_view_guard)
        demo, source = False, "video"
    meta = {"measurement_id": args.measurement, "camera_id": args.camera_id, "demo": demo, "source": source}
    n_frames, n_off, last_log, windows = 0, 0, time.time(), 0
    try:
        for ts, obs in frames:
            agg.record_frame(ts, obs is not None)  # None — кадр с чужим ракурсом, не обработан
            for o in obs or ():
                agg.observe(o)
            n_frames += 1
            n_off += obs is None
            if len(agg.tables.measurement_quality_15m) > windows:  # закрылось 15-мин окно — сохраняем сразу
                windows = len(agg.tables.measurement_quality_15m)
                if on_window:
                    on_window(agg.tables, meta)
            if args.stream and time.time() - last_log >= args.log_every:
                print(f"[{time.strftime('%H:%M:%S')}] кадров {n_frames}, не тот ракурс {n_off}, окно: {_fmt(agg.live_counts())}", flush=True)
                last_log = time.time()
            if deadline and time.time() >= deadline:
                break
    except KeyboardInterrupt:
        print("остановлено, сохраняю агрегаты", flush=True)
    tables = agg.finish()
    return tables, meta


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--video", help="путь к видео или RTSP (читается потоком, на диск не пишется)")
    p.add_argument("--zones", required=True, help="lines_zones.json")
    p.add_argument("--measurement", required=True, help="id замера")
    p.add_argument("--camera-id", default="cam-1")
    p.add_argument("--out-dir", default="services/cv/out")
    p.add_argument("--format", choices=["json", "csv", "both"], default="json")
    p.add_argument("--start", help="ISO-время начала видео (по умолчанию mtime файла)")
    p.add_argument("--weights", default="yolo11s.pt")
    p.add_argument("--car-weights", help="classify-веса марки/модели; без них все машины «другое»")
    p.add_argument("--audience-weights", help="classify-веса «возраст_пол»; без них аудитория «неизвестно»")
    p.add_argument("--stream", help="живая камера: страница с плеером, YouTube, m3u8 или rtsp")
    p.add_argument("--minutes", type=float, help="остановиться через N минут (по умолчанию — до Ctrl+C / конца видео)")
    p.add_argument("--fps", type=float, default=6.0, help="кадров в секунду с живого потока (--stream)")
    p.add_argument("--vid-stride", type=int, default=1, help="обрабатывать каждый N-й кадр")
    p.add_argument("--imgsz", type=int, default=960, help="размер входа YOLO (больше — лучше видит мелких людей, медленнее)")
    p.add_argument("--log-every", type=float, default=30, help="лог счётчиков в консоль каждые N секунд (для --stream)")
    p.add_argument("--sync", metavar="URL", help="адрес сайта Nuqta: окна уходят в замер по мере готовности (ключ — --token или NUQTA_CAMERA_TOKEN)")
    p.add_argument("--token", default=os.environ.get("NUQTA_CAMERA_TOKEN"), help="ключ камеры со страницы замера")
    p.add_argument("--no-view-guard", action="store_true", help="не проверять ракурс (по умолчанию кадры с другим ракурсом не считаются)")
    p.add_argument("--synthetic", action="store_true", help="демо-профиль без видео, demo: true")
    p.add_argument("--synthetic-minutes", type=int, default=60)
    p.add_argument("--seed", type=int, default=7)
    args = p.parse_args(argv)

    out = Path(args.out_dir)
    if args.sync and not args.token:
        p.error("--sync: нужен ключ камеры, --token или NUQTA_CAMERA_TOKEN")
    sync = Sync(args.sync, args.measurement, args.token, args.camera_id, out / "outbox") if args.sync else None

    def save(tables: Tables, meta: dict) -> list[Path]:
        written = []
        if args.format in ("json", "both"):
            written.append(write_json(out / f"{args.measurement}.json", tables, meta))
        if args.format in ("csv", "both"):
            written += write_csv(out / args.measurement, tables)
        if sync:
            sync.add(tables, demo=meta["demo"])
        return written

    tables, meta = run(args, on_window=save)
    written = save(tables, meta)
    if sync:
        left = sync.close()
        print(f"отправлено окон: {sync.sent}" + (f", ждут связи: {left} (уйдут при следующем запуске)" if left else ""), flush=True)
    print(f"demo={meta['demo']} windows={len(tables.measurement_quality_15m)} -> " + ", ".join(str(w) for w in written))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
