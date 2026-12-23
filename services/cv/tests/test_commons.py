from types import SimpleNamespace

from commons import main_car


def boxes(*b):
    return SimpleNamespace(boxes=SimpleNamespace(xyxy=SimpleNamespace(tolist=lambda: [list(x) for x in b])))


def test_takes_only_one_whole_car():
    assert main_car(boxes((100, 100, 700, 500), (0, 0, 90, 90)), 960, 640) == [100, 100, 700, 500]
    assert main_car(boxes((0, 100, 700, 500)), 960, 640) is None  # крупный план, обрезан краем
    assert main_car(boxes((100, 100, 500, 400), (520, 100, 900, 400)), 960, 640) is None  # две машины
    assert main_car(boxes((100, 100, 200, 200)), 960, 640) is None and main_car(boxes(), 960, 640) is None
