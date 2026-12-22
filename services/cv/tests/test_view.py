"""Сторож ракурса: камеру повернули или задели — кадры не считаются, линии не врут."""
import numpy as np

from nuqta_cv.view import ViewGuard


def scene(seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    base = rng.integers(0, 255, (36, 64), dtype=np.uint8)
    return np.kron(base, np.ones((20, 20), dtype=np.uint8))[:, :, None].repeat(3, axis=2)  # 720×1280 BGR


def test_same_view_with_people_passes_other_view_fails():
    ref, other = scene(1), scene(2)
    g = ViewGuard(warmup=1)
    assert g.check(ref)  # первый кадр становится эталоном
    with_people = ref.copy()
    with_people[300:500, 400:480] = 30  # прохожий закрыл кусок кадра
    with_people[200:400, 900:950] = 220
    assert g.check(with_people)
    assert not g.check(other)  # другой ракурс
    assert g.check(ref)  # камера вернулась в пресет


def test_brightness_change_is_not_a_new_view():
    ref = scene(3)
    g = ViewGuard(warmup=1)
    g.check(ref)
    darker = (ref * 0.6).astype(np.uint8)  # вечер, облако
    assert g.check(darker)


def test_reference_is_median_of_warmup_so_a_passing_truck_does_not_poison_it():
    ref, truck = scene(5), scene(5).copy()
    truck[100:700, 200:1100] = 200  # фургон закрыл почти весь кадр в первый момент
    g = ViewGuard(warmup=5)
    for f in (truck, ref, ref, ref, ref):
        assert g.check(f)  # на прогреве всё «годно»
    assert g.check(ref) and g.last_same > 0.95
    assert not g.check(scene(6))


def test_slow_lighting_drift_is_followed_sudden_turn_is_not():
    base = scene(7).astype(np.float32)
    g = ViewGuard(warmup=1)
    g.check(base.astype(np.uint8))
    shade = np.linspace(0.4, 1.0, 1280, dtype=np.float32)[None, :, None]  # тень ползёт по кадру
    for k in range(1, 101):
        mix = k / 100
        frame = (base * (1 - mix) + base * shade * mix).clip(0, 255).astype(np.uint8)
        assert g.check(frame)
    assert not g.check(scene(8))


def test_turn_over_the_same_square_is_noticed():
    """Берлингтон, 23.12.2026: камера обходит одну площадь. Свет, мостовая и логотип те же, поэтому кадры в целом похожи."""
    light = np.linspace(40, 200, 1280, dtype=np.float32)[None, :, None]

    def view(seed: int) -> np.ndarray:
        img = (light + (scene(seed).astype(np.float32) - 127) * 0.2).clip(0, 255)
        img[600:700, 40:240] = scene(9)[600:700, 40:240]  # логотип поверх видео
        return img.astype(np.uint8)

    a, b = view(10), view(11)
    assert np.corrcoef(a.ravel(), b.ravel())[0, 1] > 0.6  # общая похожесть обманывает
    g = ViewGuard(warmup=1)
    assert g.check(a) and g.check(a)
    assert not g.check(b)
