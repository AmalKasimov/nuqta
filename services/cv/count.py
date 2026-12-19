#!/usr/bin/env python3
"""Подсчёт потока: python services/cv/count.py --video demo.mp4 --zones lines_zones.json --measurement <id>
Без видео: --synthetic (профиль demo: true). Выход: только агрегаты по 15 мин (JSON и/или CSV)."""
from __future__ import annotations

import argparse
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from nuqta_cv.aggregate import Aggregator, Tables  # noqa: E402
from nuqta_cv.config import load_lines_zones  # noqa: E402
from nuqta_cv.output import write_csv, write_json  # noqa: E402


def run(args: argparse.Namespace) -> tuple[Tables, dict]:
    lz = load_lines_zones(args.zones)
    agg = Aggregator(args.measurement, args.camera_id, lz)
    if args.synthetic:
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
        frames = detect.observations(args.video, start_ts=start_ts, weights=args.weights, car_clf=car, audience_clf=aud)
        demo, source = False, "video"
    for ts, obs in frames:
        agg.record_frame(ts, True)
        for o in obs:
            agg.observe(o)
    tables = agg.finish()
    return tables, {"measurement_id": args.measurement, "camera_id": args.camera_id, "demo": demo, "source": source}


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--video", help="путь к видео или RTSP (читается потоком, на диск не пишется)")
    p.add_argument("--zones", required=True, help="lines_zones.json")
    p.add_argument("--measurement", required=True, help="id замера")
    p.add_argument("--camera-id", default="cam-1")
    p.add_argument("--out-dir", default="services/cv/out")
    p.add_argument("--format", choices=["json", "csv", "both"], default="json")
    p.add_argument("--start", help="ISO-время начала видео (по умолчанию mtime файла)")
    p.add_argument("--weights", default="yolo11n.pt")
    p.add_argument("--car-weights", help="classify-веса марки/модели; без них все машины «другое»")
    p.add_argument("--audience-weights", help="classify-веса «возраст_пол»; без них аудитория «неизвестно»")
    p.add_argument("--synthetic", action="store_true", help="демо-профиль без видео, demo: true")
    p.add_argument("--synthetic-minutes", type=int, default=60)
    p.add_argument("--seed", type=int, default=7)
    args = p.parse_args(argv)

    tables, meta = run(args)
    out = Path(args.out_dir)
    written = []
    if args.format in ("json", "both"):
        written.append(write_json(out / f"{args.measurement}.json", tables, meta))
    if args.format in ("csv", "both"):
        written += write_csv(out / args.measurement, tables)
    print(f"demo={meta['demo']} windows={len(tables.measurement_quality_15m)} -> " + ", ".join(str(w) for w in written))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
