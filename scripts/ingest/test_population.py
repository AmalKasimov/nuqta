"""pytest: население в 500 м у EVOS Chilanzar — тысячи (~9 600), не ~600 (docs/03 §3, CLAUDE.md)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import population as pop  # noqa: E402

EVOS = (41.27941, 69.19804)
BUILDINGS = pop.ROOT / "data/layers/overture_buildings_card_evos_chilanzar.parquet"
LAYERS = pop.ROOT / "data/layers"


def _result():
    b = pop.load_buildings(BUILDINGS)
    p = float(pop.load_districts()["Chilonzor"]["population_k"]) * 1000
    a = pop.district_living_area_estimate(pop.load_grid(), "Chilonzor", b)
    return pop.population_in_radius(b, *EVOS, 500, p, a)


def test_evos_buildings_match_card():
    r = _result()
    assert r.buildings_in_radius == 274  # data/open-data-camera.md §6.2


def test_evos_population_is_thousands_not_600():
    r = _result()
    assert r.population > 5000, "старый баг: ~600"
    assert 8500 <= r.population <= 10700, f"ожидаем ~9 600, получили {r.population:.0f}"


def test_meta_and_kontur_shown_for_debug():
    m = pop.meta_in_radius(LAYERS, *EVOS, 500)
    assert 0.3 < m["share_women"] < 0.7
    k = pop.kontur_in_radius(LAYERS / "kontur_population_UZ_20261201.gpkg.gz", *EVOS, 500)
    print(f"debug: dasymetry={_result().population:.0f} meta_abs={m['meta_total']:.0f} kontur={k:.0f} shares={m}")
    assert k > 0


def test_floors_fallbacks():
    b = pop.Building(41.0, 69.0, 100, None, None, 9.0)
    assert pop.floors_for(b, []) == 3
    assert pop.floors_for(pop.Building(41.0, 69.0, 100, "apartments", None, None), []) == 4
    assert pop.floors_for(pop.Building(41.0, 69.0, 100, "house", None, None), []) == 1


def test_cell_population_counts_only_housing():
    """Аудит 20.12, п. 12: склад 49 × ~4 000 м² не получает людей; пятиэтажки без класса (~1 400 м²) и частный сектор — получают."""
    from cell_population import RES_FOOTPRINT_MAX_M2, living_estimate

    mean_fp, floors = 1000.0, 4
    warehouses = {"built_area_m2": "195000", "apartment_blocks": "0", "buildings": "49"}
    soviet_blocks = {"built_area_m2": "114000", "apartment_blocks": "5", "buildings": "83"}
    houses = {"built_area_m2": "80000", "apartment_blocks": "0", "buildings": "400"}
    assert RES_FOOTPRINT_MAX_M2 == 3000
    assert living_estimate(warehouses, mean_fp, floors) == 0
    assert living_estimate(soviet_blocks, mean_fp, floors) == (114000 - 5000 + 5 * 1000 * 4) * 0.8
    assert living_estimate(houses, mean_fp, floors) == 80000 * 0.8
    mixed = {"built_area_m2": "195000", "apartment_blocks": "3", "buildings": "49"}  # склады, но с тремя многоэтажками
    assert living_estimate(mixed, mean_fp, floors) == 3 * 1000 * 4 * 0.8
