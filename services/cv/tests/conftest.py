from pathlib import Path

import pytest

from nuqta_cv.config import load_lines_zones

SAMPLE = Path(__file__).resolve().parents[1] / "lines_zones.sample.json"


@pytest.fixture()
def lz():
    return load_lines_zones(SAMPLE)
