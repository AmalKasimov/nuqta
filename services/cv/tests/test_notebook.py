"""Ноутбук Kaggle целиком, на крошечном наборе: проверка не попадает в обучение, обрыв не меняет результат."""
import json
import shutil
from pathlib import Path

import numpy as np
import pytest

torch = pytest.importorskip("torch")
cv2 = pytest.importorskip("cv2")

CV = Path(__file__).resolve().parents[1]
CELLS = ["".join(c["source"]) for c in json.loads((CV / "notebooks/car_model_kaggle.ipynb").read_text())["cells"] if c["cell_type"] == "code"]


@pytest.fixture()
def data(tmp_path, monkeypatch):
    from nuqta_cv.car_net import Dino

    box, rng, cars = tmp_path / "in", np.random.default_rng(1), {}
    (box / "photos00").mkdir(parents=True)
    shutil.copy(CV / "train_cars.py", box / "train_cars.py")
    (box / "nuqta_cv").symlink_to(CV / "nuqta_cv")
    for source, n in (("commons", 16), ("camera0", 3), ("camera4", 2), ("camera20", 2)):
        for label, color in (("Matiz", (40, 40, 200)), ("Cobalt", (200, 40, 40))):
            for k in range(n):
                i = f"{source}-{label}-{k}"
                img = np.clip(np.full((60, 90, 3), color) + rng.normal(0, 25, (60, 90, 3)), 0, 255).astype(np.uint8)
                cv2.imwrite(str(box / f"photos00/{i}.png"), img)
                cars[i] = {"label": label, "files": [f"{i}.png"], "source": source, "day": "2026-12-22"}
    (box / "photos00/cars.json").write_text(json.dumps(cars))
    torch.manual_seed(0)
    base = Dino().state_dict()
    base["pos_embed"] = torch.zeros(1, 1 + 37 * 37, 384)
    torch.save(base, box / "dinov2_vits14_pretrain.pth")
    monkeypatch.setenv("CARS_IN", str(box))
    monkeypatch.setenv("CARS_EPOCHS", "2")
    monkeypatch.setenv("CARS_BATCH", "16")
    monkeypatch.setattr(torch.cuda, "is_available", lambda: False)
    monkeypatch.syspath_prepend(str(CV))
    return box


def run(out: Path, monkeypatch, hours: str = "11") -> dict:
    out.mkdir(exist_ok=True)
    monkeypatch.setenv("CARS_OUT", str(out))
    monkeypatch.setenv("CARS_HOURS", hours)
    space: dict = {"__name__": "notebook"}
    for cell in CELLS:
        exec(compile(cell, "notebook", "exec"), space)  # noqa: S102 — свой ноутбук из репозитория
    return space


def test_unseen_place_and_resume(data, tmp_path, monkeypatch):
    whole = run(tmp_path / "whole", monkeypatch)
    assert {c["source"] for c in whole["train"].values()} == {"commons"}
    assert sorted(p["cars"] for p in whole["report"]["places"].values()) == [6, 8]
    assert whole["report"]["finished"]

    part = run(tmp_path / "part", monkeypatch, hours="0")  # сеанс кончился после первой эпохи
    assert part["report"]["epochs"] == 1 and not part["report"]["finished"]
    shutil.copytree(tmp_path / "part", data / "previous-output")  # как Output прошлой версии в Add Input
    rest = run(tmp_path / "rest", monkeypatch)
    assert rest["first"] == 1 and rest["report"]["finished"]
    for k, v in whole["net"].state_dict().items():
        assert torch.allclose(v, rest["net"].state_dict()[k], atol=1e-5), k


def test_final_uses_everything_and_ignores_foreign_checkpoint(data, tmp_path, monkeypatch):
    run(tmp_path / "part", monkeypatch, hours="0")
    shutil.copytree(tmp_path / "part", data / "previous-output")
    monkeypatch.setenv("CARS_FINAL", "1")
    final = run(tmp_path / "final", monkeypatch, hours="0")
    assert final["first"] == 0 and not final["test"] and len(final["train"]) == 46


def test_same_photo_in_both_parts_is_refused(data, tmp_path, monkeypatch):
    photos = data / "photos00"
    shutil.copy(photos / "commons-Matiz-0.png", photos / "camera0-Matiz-0.png")
    with pytest.raises(AssertionError, match="лежат и в обучении"):
        run(tmp_path / "x", monkeypatch)
