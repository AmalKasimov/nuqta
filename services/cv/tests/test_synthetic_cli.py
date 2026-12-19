import json
from pathlib import Path

import count as cli
from nuqta_cv import synthetic
from nuqta_cv.aggregate import Aggregator
from nuqta_cv.derived import passers, zone_share
from datetime import datetime, timezone

SAMPLE = Path(__file__).resolve().parents[1] / "lines_zones.sample.json"


def test_synthetic_is_deterministic_and_counts_both_directions(lz):
    start = datetime(2026, 12, 14, 7, 0, tzinfo=timezone.utc)
    runs = []
    for _ in range(2):
        agg = Aggregator("m", "c", lz)
        for ts, obs in synthetic.stream(lz, start, 30, seed=3):
            agg.record_frame(ts)
            for o in obs:
                agg.observe(o)
        runs.append(agg.finish())
    assert runs[0].as_dict() == runs[1].as_dict()
    t = runs[0]
    assert passers(t, "sidewalk") > 100
    dirs = {r["direction"] for r in t.agg_15m if r["line_or_zone_id"] == "sidewalk"}
    assert dirs == {"L2R", "R2L"}
    share = zone_share(t, "food_cluster", "sidewalk")
    assert share is not None and 0.05 < share < 0.3
    assert all(r["camera_ok"] for r in t.measurement_quality_15m)


def test_cli_synthetic_writes_aggregates_only_and_flags_demo(tmp_path):
    rc = cli.main(["--synthetic", "--synthetic-minutes", "20", "--zones", str(SAMPLE), "--measurement", "ms-x", "--out-dir", str(tmp_path), "--format", "both"])
    assert rc == 0
    data = json.loads((tmp_path / "ms-x.json").read_text(encoding="utf-8"))
    assert data["meta"]["demo"] is True
    assert set(data) == {"meta", "agg_15m", "agg_people_15m", "agg_cars_15m", "measurement_quality_15m"}
    assert (tmp_path / "ms-x" / "agg_15m.csv").exists()
    assert not list(tmp_path.rglob("*.mp4")) and not list(tmp_path.rglob("*.jpg")) and not list(tmp_path.rglob("*.png"))
    assert all(set(r) >= {"measurement_id", "ts_15m", "count"} for r in data["agg_cars_15m"])
