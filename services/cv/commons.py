#!/usr/bin/env python3
"""Стартовый набор для модели марок: фото с Викисклада, разложенные там по моделям.
python services/cv/commons.py [--weights yolo11s.pt]. Фото открытые, поэтому вырезка машины хранится чёткой (съёмка с камер — никогда),
рядом автор, лицензия и страница фото. Повторный запуск пропускает уже взятые. Запросы идут по одному: сайт просит не частить."""
from __future__ import annotations

import argparse
import itertools
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from cars import HERE, Store  # noqa: E402
from nuqta_cv.car_models import CATALOG  # noqa: E402
from nuqta_cv.crops import clear  # noqa: E402

TAKE = {"A": 80, "B": 25, "C": 18, "D": 20}  # фото на модель за один проход: сначала массовые
SKIP = re.compile(r"competition|racing|police|taxi|interior|engine|badge|logo|TN APAT|stamps|motorsport|wreck|crash|rally|concept|development|toys|scale model|"
                  r"military|ambulance|fire|convertible|limousine|armou?red|tuned|dashboard|wheel|damaged|museum|by (country|colou?r|year)", re.I)
API = "https://commons.wikimedia.org/w/api.php?"
PAUSE = {"api": 3.0, "photo": 1.0}  # запросы строго по одному; если сайт просит не частить, пауза удваивается до конца прогона


def fetch(url: str) -> bytes:
    kind = "api" if url.startswith(API) else "photo"
    for attempt in range(5):
        time.sleep(PAUSE[kind])
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "car-photo-dataset-script/1.0"}), timeout=30) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code != 429:
                raise
            if attempt == 4:  # просит перестать — перестаём; взятое сохранено, продолжить можно позже
                raise SystemExit("Викисклад просит не частить. Запустите ещё раз через час: взятые фото пропустятся.") from e
            PAUSE[kind] = min(8.0, PAUSE[kind] * 2)
            wait = max(int(e.headers.get("retry-after") or 0), 20 * (attempt + 1))
            print(f"  сайт просит подождать {wait} с, дальше пауза {PAUSE[kind]:g} с", flush=True)
            time.sleep(wait)
    raise RuntimeError("unreachable")


def photos(category: str, enough: int = 150, deep: bool = True) -> list[dict]:
    """Фото категории; если их мало — ещё и подкатегорий (кузова, года), кроме гонок, салонов и подобного."""
    out, more = [], {}
    while True:
        q = {"format": "json", "action": "query", "generator": "categorymembers", "gcmtitle": f"Category:{category}", "gcmtype": "file", "gcmlimit": 50,
             "prop": "imageinfo", "iiprop": "url|mime|extmetadata", "iiurlwidth": 960, "iiextmetadatafilter": "LicenseShortName|Artist", **more}
        d = json.loads(fetch(API + urllib.parse.urlencode(q)))
        for p in d.get("query", {}).get("pages", {}).values():
            i = p.get("imageinfo", [{}])[0]
            if i.get("mime") != "image/jpeg":
                continue
            meta = {k: re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", v["value"])).strip() for k, v in i.get("extmetadata", {}).items()}
            out.append({"title": p["title"], "thumb": i["thumburl"], "page": i["descriptionurl"], "author": meta.get("Artist", "")[:120], "license": meta.get("LicenseShortName", "")})
        if "continue" not in d or len(out) >= enough:
            break
        more = d["continue"]
    if deep and len(out) < enough:
        q = {"format": "json", "action": "query", "list": "categorymembers", "cmtitle": f"Category:{category}", "cmtype": "subcat", "cmlimit": 50}
        for c in json.loads(fetch(API + urllib.parse.urlencode(q)))["query"]["categorymembers"]:
            if len(out) >= enough:
                break
            if not SKIP.search(c["title"]):
                out += photos(c["title"].split(":", 1)[1], enough - len(out), False)
    return out


def main_car(result, w: int, h: int):
    """Одна главная машина в кадре; салон, мотор и стоянки, где непонятно, о какой машине речь, пропускаем."""
    b = sorted(((x2 - x1) * (y2 - y1), (x1, y1, x2, y2)) for x1, y1, x2, y2 in result.boxes.xyxy.tolist())[::-1]
    if not b or b[0][0] < 0.12 * w * h or (len(b) > 1 and b[1][0] > 0.75 * b[0][0]):
        return None
    x1, y1, x2, y2 = b[0][1]
    if x1 < 2 or y1 < 2 or x2 > w - 2 or y2 > h - 2:  # крупный план: номер занял бы больше точек и мог читаться
        return None
    return [int(v) for v in b[0][1]]


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--weights", default="yolo11s.pt")
    p.add_argument("--data", type=Path, default=HERE / "dataset/cars")
    p.add_argument("--only", nargs="*", help="только эти модели")
    p.add_argument("--priority", default="ABCD", help="какие группы брать, например AB")
    p.add_argument("--take", type=int, default=0, help="фото на модель (0 — по группе: " + ", ".join(f"{k} {v}" for k, v in TAKE.items()) + ")")
    p.add_argument("--known", type=Path, nargs="*", default=[], help="другие папки с вырезками: их фото не брать второй раз")
    a = p.parse_args()
    import cv2
    import numpy as np
    from ultralytics import YOLO

    from nuqta_cv.detect import _device

    model, store = YOLO(a.weights), Store(a.data)
    known = [*store.cars.values(), *(c for d in a.known for c in json.loads((d / "cars.json").read_text()).values())]
    have = {c["credit"]["page"] for c in known if "credit" in c}
    count = Counter(c["label"] for c in known if "credit" in c)
    for m in sorted(CATALOG, key=lambda m: m["priority"]):
        label, need = m["name"], (a.take or TAKE[m["priority"]]) - count[m["name"]]
        if need <= 0 or m["priority"] not in a.priority or (a.only and label not in a.only):
            continue
        taken = skipped = 0
        for ph in itertools.chain.from_iterable(itertools.zip_longest(*(photos(c, 2 * need) for c in m["commons"]))):  # по одному из каждой категории
            if taken >= need:
                break
            if ph is None or ph["page"] in have:
                continue
            have.add(ph["page"])
            try:
                img = cv2.imdecode(np.frombuffer(fetch(ph["thumb"]), np.uint8), cv2.IMREAD_COLOR)
            except (urllib.error.URLError, TimeoutError) as e:
                print(f"  пропуск {ph['title']}: {e}", flush=True)
                img = None
            box = None if img is None else main_car(model.predict(img, conf=0.5, classes=[2, 7, 5], verbose=False, device=_device())[0], img.shape[1], img.shape[0])
            if not box:
                skipped += 1
                continue
            x1, y1, x2, y2 = box
            store.add([clear(img[y1:y2, x1:x2])], "commons", label, {k: ph[k] for k in ("page", "author", "license")})
            taken += 1
        print(f"{label}: взято {taken} из {need}, без понятной машины {skipped}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
