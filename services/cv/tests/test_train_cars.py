import random
from collections import Counter

import pytest

from train_cars import epoch_ids, group, like_camera, report, split, view


def test_split_keeps_an_author_or_a_camera_day_in_one_part():
    cars = {f"p{i}": {"label": "Spark" if i % 3 else "Damas", "files": [], "source": "commons", "day": "d", "credit": {"author": f"a{i % 17}"}} for i in range(120)}
    cars |= {f"c{i}": {"label": "Cobalt", "files": [], "source": f"камера {i % 6}", "day": f"d{i % 2}"} for i in range(60)}
    parts = split(cars, 3)
    assert sorted(i for p in parts for i in p) == sorted(cars)
    where = [{group(cars[i]) for i in p} for p in parts]
    assert not (where[0] & where[1] or where[1] & where[2] or where[0] & where[2])
    for p in parts:
        assert min(Counter(cars[i]["label"] for i in p)[m] for m in ("Spark", "Damas", "Cobalt")) >= 5


def test_report_counts_only_confident_answers_separately():
    r = report([("Cobalt", "Cobalt", 0.9), ("Cobalt", "Gentra", 0.4), ("Gentra", "Gentra", 0.85), ("Gentra", "Cobalt", 0.9)])
    assert (r["right"], r["sure_share"], r["sure_right"]) == (0.5, 0.75, 0.667)
    assert r["table"]["Cobalt"] == {"Cobalt": 1, "Gentra": 1}


def test_an_epoch_keeps_rare_models_visible():
    ids = Counter(i.split("-")[0] for i in epoch_ids({"Cobalt": [f"c-{k}" for k in range(900)], "Zeekr X": [f"z-{k}" for k in range(16)], "другое": [f"o-{k}" for k in range(900)]}, random.Random(1)))
    assert ids == {"c": 150, "z": 30, "o": 400}


def test_view_and_network_agree_on_shape(tmp_path):
    cv2, np = pytest.importorskip("cv2"), pytest.importorskip("numpy")
    torch = pytest.importorskip("torch")
    from nuqta_cv import car_net

    f = tmp_path / "a.jpg"
    cv2.imwrite(str(f), np.random.default_rng(1).integers(0, 255, (150, 224, 3), dtype=np.uint8))
    assert view([f], True, 3).shape == view([f], False, 4).shape == (3, 224, 224)
    net = car_net.CarNet(2)
    car_net.save(tmp_path / "m.pt", ["Cobalt", "Labo"], net.state_dict())
    name, conf = car_net.Classifier(tmp_path / "m.pt", "cpu")(cv2.imread(str(f)))
    assert name in ("Cobalt", "Labo") and 0.5 <= conf <= 1


def test_camera_like_copy_is_blurrier():
    np = pytest.importorskip("numpy")
    pytest.importorskip("cv2")
    img = np.random.default_rng(1).integers(0, 255, (150, 224, 3), dtype=np.uint8)
    copy = like_camera(img, 5)
    assert max(copy.shape[:2]) == 224 and np.abs(np.diff(copy.astype(int), axis=1)).mean() < np.abs(np.diff(img.astype(int), axis=1)).mean() / 3


def test_model_trained_on_coarse_crops_still_gets_coarse_ones(tmp_path):
    np, torch = pytest.importorskip("numpy"), pytest.importorskip("torch")
    from nuqta_cv import car_net
    from nuqta_cv.crops import anonymise

    img = np.random.default_rng(2).integers(0, 255, (150, 224, 3), dtype=np.uint8)
    torch.manual_seed(0)
    state = car_net.CarNet(2).state_dict()
    for sharp in (True, False):
        car_net.save(tmp_path / f"{sharp}.pt", ["Cobalt", "Labo"], state, sharp)
    new, old = (car_net.Classifier(tmp_path / f"{s}.pt", "cpu") for s in (True, False))
    assert np.allclose(old.probs([img]), new.probs([anonymise(img)]))
