from nuqta_cv.detect import doubles


def test_car_boxed_twice_is_one_but_car_before_bus_and_people_stay():
    assert doubles([([100, 100, 200, 160], "car", 0.5), ([100, 98, 280, 160], "car", 0.8)]) == {0}
    assert doubles([([0, 0, 400, 300], "bus", 0.9), ([100, 200, 200, 260], "car", 0.8)]) == set()
    assert doubles([([0, 0, 50, 100], "person", 0.9), ([20, 0, 45, 100], "person", 0.6)]) == set()
