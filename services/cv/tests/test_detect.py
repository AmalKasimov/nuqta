import pytest

from nuqta_cv.crops import Seen
from nuqta_cv.detect import car_crop, doubles


def test_car_boxed_twice_is_one_but_car_before_bus_and_people_stay():
    assert doubles([([100, 100, 200, 160], "car", 0.5), ([100, 98, 280, 160], "car", 0.8)]) == {0}
    assert doubles([([0, 0, 400, 300], "bus", 0.9), ([100, 200, 200, 260], "car", 0.8)]) == set()
    assert doubles([([0, 0, 50, 100], "person", 0.9), ([20, 0, 45, 100], "person", 0.6)]) == set()


def test_classifier_sees_a_clear_crop_and_skips_cut_or_covered_cars():
    np = pytest.importorskip("numpy")
    pytest.importorskip("cv2")
    frame = np.random.default_rng(1).integers(0, 255, (400, 600, 3), dtype=np.uint8)
    car = Seen("car", 0.9, (100, 100, 300, 220))
    assert (car_crop(frame, car, []) == frame[100:220, 100:300]).all()
    assert car_crop(frame, Seen("car", 0.9, (0, 100, 200, 220)), []) is None  # обрезана краем кадра
    assert car_crop(frame, Seen("car", 0.9, (100, 100, 150, 130)), []) is None  # мелкая
    assert car_crop(frame, car, [Seen("person", 0.8, (150, 90, 230, 230))]) is None  # закрыта прохожим
