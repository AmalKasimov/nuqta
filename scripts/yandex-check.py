# -*- coding: utf-8 -*-
"""Выборочная сверка точек Overture с поиском по организациям Яндекса.

Не выкачивает базу Яндекса: в отчёт идут только наши названия и вердикт
(подтверждено / далеко / не найдено). Ответы кэшируются вне репозитория, чтобы
повторный прогон не тратил лимит.

  set -a && . ./.env.local && set +a
  python3 scripts/yandex-check.py --n 1      # пробный запрос
  python3 scripts/yandex-check.py --n 90     # выборка (30 на страту уверенности)

Ключ: YANDEX_ORG_API_KEY; если в кабинете задан HTTP Referer — YANDEX_REFERER (например http://localhost). Отчёт: docs/data-check-yandex.md.
"""
import argparse, csv, difflib, json, math, os, random, re, sys, time, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "data" / "overture_places_tashkent_all.csv"
CACHE = Path(os.environ.get("YANDEX_CHECK_CACHE", Path.home() / ".cache" / "nuqta-yandex-check.json"))
REPORT = ROOT / "docs" / "data-check-yandex.md"
ENDPOINT = "https://search-maps.yandex.ru/v1/"

# Категории, по которым мы считаем оценку (конкуренты, якоря, общепит).
CATS = {
    "cafe", "coffee_shop", "fast_food_restaurant", "casual_eatery", "restaurant",
    "pharmacy_and_drug_store", "food_and_beverage_store", "convenience_store", "supermarket",
    "corporate_or_business_office", "college_university", "hospital", "shopping_mall", "bank_or_credit_union", "hotel",
}
STRATA = [("низкая (<0,4)", 0.0, 0.4), ("средняя (0,4–0,7)", 0.4, 0.7), ("высокая (≥0,7)", 0.7, 1.01)]
NEAR_M, FAR_M, NAME_OK = 200, 1000, 0.6

TR = dict(zip("абвгдеёжзийклмнопрстуфхцчшщъыьэюяў", ["a","b","v","g","d","e","e","zh","z","i","y","k","l","m","n","o","p","r","s","t","u","f","h","ts","ch","sh","sh","","y","","e","yu","ya","o"]))
STOP = {"ooo", "mchj", "llc", "chp", "xk", "ip", "the", "cafe", "kafe", "apteka", "dorixona", "magazin", "do'kon", "dokon", "market"}


def norm(s: str) -> str:
    s = "".join(TR.get(ch, ch) for ch in s.lower())
    s = re.sub(r"[‘’'`ʻʼ\"«»]", "", s)
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return " ".join(w for w in s.split() if w not in STOP)


def sim(a: str, b: str) -> float:
    a, b = norm(a), norm(b)
    if not a or not b:
        return 0.0
    if a in b or b in a:
        return 1.0
    return difflib.SequenceMatcher(None, a, b).ratio()


def dist_m(lat1, lon1, lat2, lon2) -> float:
    kx = 111_320 * math.cos(math.radians(lat1))
    return math.hypot((lon2 - lon1) * kx, (lat2 - lat1) * 111_320)


def sample(n: int, seed: int):
    rows = [r for r in csv.DictReader(open(SRC, encoding="utf-8")) if r["cat"] in CATS and r["name"].strip()]
    rnd = random.Random(seed)
    per = max(1, n // len(STRATA))
    out = []
    for label, lo, hi in STRATA:
        pool = [r for r in rows if lo <= float(r["conf"] or 0) < hi]
        rnd.shuffle(pool)
        out += [dict(r, stratum=label) for r in pool[:per]]
    return out[:n]


def query(row, key):
    p = {
        "apikey": key, "text": row["name"], "type": "biz", "lang": "ru_RU", "results": "10",
        "ll": f"{row['lon']},{row['lat']}", "spn": "0.02,0.02", "rspn": "1",
    }
    headers = {"User-Agent": "nuqta-data-check"}
    # Ключ с ограничением по HTTP Referer в кабинете Яндекса: передаём домен сами (скрипт его не шлёт).
    if os.environ.get("YANDEX_REFERER"):
        headers["Referer"] = os.environ["YANDEX_REFERER"]
    req = urllib.request.Request(ENDPOINT + "?" + urllib.parse.urlencode(p), headers=headers)
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


def verdict(row, resp):
    lat, lon = float(row["lat"]), float(row["lon"])
    best = None
    for f in resp.get("features", []):
        meta = f.get("properties", {}).get("CompanyMetaData", {})
        flon, flat = f["geometry"]["coordinates"]
        d, s = dist_m(lat, lon, flat, flon), sim(row["name"], meta.get("name", ""))
        if s >= NAME_OK and (best is None or d < best[0]):
            best = (d, s)
    if best is None:
        return "не найдено", None
    if best[0] <= NEAR_M:
        return "подтверждено", round(best[0])
    if best[0] <= FAR_M:
        return f"есть в {NEAR_M}–{FAR_M} м", round(best[0])
    return "не найдено", None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=90)
    ap.add_argument("--seed", type=int, default=20261220)
    ap.add_argument("--dry", action="store_true", help="только показать выборку")
    a = ap.parse_args()
    rows = sample(a.n, a.seed)
    if a.dry:
        for r in rows:
            print(r["stratum"], r["cat"], r["name"], r["conf"])
        return
    key = os.environ.get("YANDEX_ORG_API_KEY")
    if not key:
        sys.exit("нет YANDEX_ORG_API_KEY (set -a && . ./.env.local)")
    cache = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.exists() else {}
    spent = 0
    results = []
    for r in rows:
        if r["id"] not in cache:
            try:
                cache[r["id"]] = query(r, key)
            except urllib.error.HTTPError as e:
                print(f"HTTP {e.code} на «{r['name']}»: {e.read()[:200]!r}", file=sys.stderr)
                break
            spent += 1
            CACHE.parent.mkdir(parents=True, exist_ok=True)
            CACHE.write_text(json.dumps(cache, ensure_ascii=False), encoding="utf-8")
            time.sleep(0.3)
        v, d = verdict(r, cache[r["id"]])
        results.append({**r, "verdict": v, "dist": d})
    print(f"запросов потрачено: {spent}, в кэше: {len(cache)}", file=sys.stderr)
    write_report(results)


def write_report(results):
    from collections import Counter, defaultdict
    by = defaultdict(Counter)
    for r in results:
        by[r["stratum"]][r["verdict"]] += 1
        by["всего"][r["verdict"]] += 1
    cols = ["подтверждено", f"есть в {NEAR_M}–{FAR_M} м", "не найдено"]
    L = [
        "# Сверка точек Overture с Яндексом (выборка)", "",
        f"Дата: {time.strftime('%Y-%m-%d')}. Источник: `data/overture_places_tashkent_all.csv` (Overture, релиз 2026-12-16), "
        f"категории, которые участвуют в оценке. Выборка случайная (seed фиксирован), поровну по уверенности Overture (`conf`). "
        f"По каждой точке — поиск организаций Яндекса по названию в окрестности; «подтверждено» = организация с похожим "
        f"названием (≥ {NAME_OK}) в {NEAR_M} м. Данные Яндекса не сохраняются, только вердикт.", "",
        "| Уверенность Overture | Точек | " + " | ".join(cols) + " |",
        "|---|---|" + "---|" * len(cols),
    ]
    for label in [s[0] for s in STRATA] + ["всего"]:
        c = by[label]
        n = sum(c.values())
        if not n:
            continue
        L.append(f"| {label} | {n} | " + " | ".join(f"{c[k]} ({round(100 * c[k] / n)}%)" for k in cols) + " |")
    L += ["", "## По точкам", "", "| Уверенность | Категория | Название (Overture) | conf | Вердикт |", "|---|---|---|---|---|"]
    for r in results:
        d = f", {r['dist']} м" if r["dist"] is not None else ""
        L.append(f"| {r['stratum']} | {r['cat']} | {r['name'].replace('|', '/')} | {r['conf']} | {r['verdict']}{d} |")
    L += ["", "Ограничения: «не найдено» ≠ «закрыто» — название могло быть записано иначе (латиница/кириллица, бренд vs юрлицо). "
          "Сравнение по названию и расстоянию, без ручной проверки."]
    REPORT.write_text("\n".join(L) + "\n", encoding="utf-8")
    print(REPORT)


if __name__ == "__main__":
    main()
