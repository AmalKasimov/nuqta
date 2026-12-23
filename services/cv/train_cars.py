#!/usr/bin/env python3
"""Обучение модели марок на размеченных вырезках: python services/cv/train_cars.py [--folds 3] [--epochs 24]
Проверка честная: фото одного автора, одной камеры или одного дня целиком либо в обучении, либо в проверке.
Каждое фото проверяется ровно один раз моделью, которая его не видела. Итог — таблица «что с чем путает»."""
from __future__ import annotations

import argparse
import json
import math
import random
import sys
from collections import Counter, defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

HERE = Path(__file__).resolve().parent
MIN_PHOTOS = 15  # меньше — учить нечему
BATCH = 48
SURE = 0.5  # как CAR_CONF_MIN в nuqta_cv/aggregate.py: ниже в замере пишем «другое»


def group(car: dict) -> str:
    """Что нельзя делить между обучением и проверкой."""
    return "автор " + car["credit"]["author"] if "credit" in car else f"{car['source']} {car['day']}"


def split(cars: dict[str, dict], folds: int) -> list[list[str]]:
    """Группы целиком по частям, доли моделей в частях близкие: крупные группы раскладываем первыми."""
    groups: dict[str, list[str]] = defaultdict(list)
    for cid, c in cars.items():
        groups[group(c)].append(cid)
    total = Counter(c["label"] for c in cars.values())
    parts: list[list[str]] = [[] for _ in range(folds)]
    filled = [Counter() for _ in range(folds)]
    for ids in sorted(groups.values(), key=lambda g: (-len(g), g[0])):
        add = Counter(cars[i]["label"] for i in ids)
        best = min(range(folds), key=lambda k: (sum(n * (filled[k][m] + n / 2) / total[m] for m, n in add.items()), k))
        parts[best] += ids
        filled[best] += add
    return parts


def like_camera(img, seed: int):
    """Чёткое фото с земли → как кадр уличной камеры: машина в 40–110 точек, наклон, сумерки, туман, сжатие."""
    import cv2
    import numpy as np

    rng = np.random.default_rng(seed)
    h, w = img.shape[:2]
    dx, dy = rng.uniform(-0.15, 0.15) * w, rng.uniform(-0.12, 0.12) * h
    m = np.float32([[1, dx / h, max(0, -dx)], [dy / w, 1, max(0, -dy)]])
    img = cv2.warpAffine(img, m, (int(w + abs(dx)), int(h + abs(dy))), borderMode=cv2.BORDER_REPLICATE)
    k = rng.uniform(40, 110) / max(img.shape[:2])
    img = cv2.resize(img, None, fx=min(1, k), fy=min(1, k * rng.uniform(0.85, 1.05)), interpolation=cv2.INTER_AREA).astype(np.float32)
    haze = rng.uniform(0, 0.35)
    img = (img * (1 - haze) + 128 * haze) * rng.uniform(0.45, 1.15) * rng.uniform(0.9, 1.1, 3) + rng.normal(0, rng.uniform(0, 6), img.shape)
    img = cv2.imdecode(cv2.imencode(".jpg", np.clip(img, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, int(rng.integers(35, 85))])[1], 1)
    return cv2.resize(img, None, fx=224 / max(img.shape[:2]), fy=224 / max(img.shape[:2]), interpolation=cv2.INTER_CUBIC)


def view(files: list[Path], photo: bool, seed: int):
    """Случайный вид машины для одного шага обучения. Половина фото с Викисклада — копии «как с камеры»."""
    import cv2
    import numpy as np

    from nuqta_cv.car_net import prepare
    from nuqta_cv.crops import anonymise

    r = random.Random(seed)
    img = cv2.imread(str(r.choice(files)))
    h, w = img.shape[:2]
    top, left, bottom, right = (r.uniform(0, 0.1) for _ in range(4))
    img = img[int(h * top):h - int(h * bottom), int(w * left):w - int(w * right)]
    if photo and r.random() < 0.5:
        img = like_camera(img, seed)
    if photo and r.random() < 0.3:  # вырезки с камер в наборе огрублены: размытость не должна подсказывать марку
        img = anonymise(img)
    if r.random() < 0.5:
        img = img[:, ::-1]
    if r.random() < 0.15:
        img = cv2.cvtColor(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), cv2.COLOR_GRAY2BGR)
    tint = np.array([r.uniform(0.9, 1.1) for _ in range(3)], np.float32) * r.uniform(0.7, 1.3)
    out = prepare(np.clip(img.astype(np.float32) * tint + r.uniform(-15, 15), 0, 255).astype(np.uint8))
    if r.random() < 0.25:  # закрытый кусок: сеть не должна держаться за одну деталь
        a, b = r.randint(20, 70), r.randint(20, 70)
        y, x = r.randint(0, 223 - a), r.randint(0, 223 - b)
        out[:, y:y + a, x:x + b] = 0
    return out


def epoch_ids(groups: dict[str, list[str]], rnd: random.Random) -> list[str]:
    """Состав одной эпохи: от 30 до 150 машин каждой модели, чтобы частые не давили редкие; «другое» — до 400."""
    out: list[str] = []
    for label, ids in sorted(groups.items()):
        n = min(400, len(ids)) if label == "другое" else min(150, max(30, len(ids)))
        out += rnd.sample(ids, n) if n <= len(ids) else ids + rnd.choices(ids, k=n - len(ids))
    rnd.shuffle(out)
    return out


def fit(cars: dict[str, dict], train: list[str], base: Path, epochs: int, out: Path):
    """Дообучает всю сеть: нижние слои медленнее, верхний быстрее; сохраняет усреднённые веса после каждой эпохи."""
    import cv2
    import numpy as np
    import torch
    import torch.nn.functional as F

    from nuqta_cv import car_net
    from nuqta_cv.detect import _device

    cv2.setNumThreads(1)
    torch.manual_seed(1)
    rnd, dev = random.Random(1), "cuda" if _device() == "0" else _device()
    names = sorted({cars[i]["label"] for i in train})
    number = {m: k for k, m in enumerate(names)}
    groups: dict[str, list[str]] = defaultdict(list)
    for i in train:
        groups[cars[i]["label"]].append(i)
    net = car_net.with_base(len(names), base).to(dev)
    params = []
    for name, p in net.named_parameters():
        depth = int(name.split(".")[2]) + 1 if "blocks." in name else (13 if name.startswith("b.norm") else 0)
        lr = 1e-3 if name.startswith("h.") else 1e-4 * 0.75 ** (13 - depth)
        params.append({"params": [p], "lr": lr, "base": lr, "weight_decay": 0.05 if p.ndim > 1 else 0})
    opt = torch.optim.AdamW(params)
    mean = {k: v.detach().clone() for k, v in net.state_dict().items()}
    steps, step = epochs * (len(epoch_ids(groups, random.Random(0))) // BATCH), 0
    out.parent.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(6) as pool:
        for e in range(epochs):
            net.train()
            ids = epoch_ids(groups, rnd)
            todo = iter([ids[q:q + BATCH] for q in range(0, len(ids) - BATCH + 1, BATCH)])
            ready: deque = deque()

            def push() -> None:
                if part := next(todo, None):
                    ready.append((part, [pool.submit(view, cars[i]["paths"], cars[i]["source"] == "commons", rnd.randrange(1 << 30)) for i in part]))

            for _ in range(4):
                push()
            losses = []
            while ready:
                part, jobs = ready.popleft()
                push()
                x = torch.from_numpy(np.stack([j.result() for j in jobs])).to(dev)
                y = torch.tensor([number[cars[i]["label"]] for i in part], device=dev)
                pace = min(1, step / 300) * (0.5 + 0.5 * math.cos(math.pi * step / max(1, steps)))
                step += 1
                for g in opt.param_groups:
                    g["lr"] = g["base"] * pace
                if rnd.random() < 0.5:  # две машины внахлёст: меньше заучивания
                    a, p = rnd.betavariate(0.4, 0.4), torch.randperm(len(y), device=dev)
                    r = net(a * x + (1 - a) * x[p])
                    loss = a * F.cross_entropy(r, y, label_smoothing=0.1) + (1 - a) * F.cross_entropy(r, y[p], label_smoothing=0.1)
                else:
                    loss = F.cross_entropy(net(x), y, label_smoothing=0.1)
                opt.zero_grad()
                loss.backward()
                torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
                opt.step()
                if step % 10 == 0:
                    keep = min(0.98, step / (step + 100))
                    with torch.no_grad():
                        for k, v in net.state_dict().items():
                            mean[k].mul_(keep).add_(v, alpha=1 - keep)
                    losses.append(loss.item())
            car_net.save(out, names, mean)
            print(f"эпоха {e + 1} из {epochs}, ошибка {sum(losses) / max(1, len(losses)):.2f}", flush=True)
    return car_net.Classifier(out, _device())


def report(pairs: list[tuple[str, str, float]]) -> dict:
    models = sorted({t for t, _, _ in pairs})
    sure = [(t, g) for t, g, p in pairs if p >= SURE]
    return {
        "photos": len(pairs), "right": round(sum(t == g for t, g, _ in pairs) / len(pairs), 3),
        "sure_share": round(len(sure) / len(pairs), 3), "sure_right": round(sum(t == g for t, g in sure) / max(1, len(sure)), 3),
        "guess_most_common": round(max(Counter(t for t, _, _ in pairs).values()) / len(pairs), 3),
        "table": {t: dict(Counter(g for x, g, _ in pairs if x == t).most_common()) for t in models},
    }


def load(folders: list[Path]) -> dict[str, dict]:
    """Размеченные машины из всех папок; модели, где меньше MIN_PHOTOS, пропускаем."""
    cars = {}
    for d in folders:
        for i, c in json.loads((d / "cars.json").read_text()).items():
            if c["label"] not in (None, "bad"):
                cars[f"{d.name}/{i}"] = c | {"paths": [d / f for f in c["files"]]}
    n = Counter(c["label"] for c in cars.values())
    return {i: c for i, c in cars.items() if n[c["label"]] >= MIN_PHOTOS}


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data", type=Path, nargs="+", default=[HERE / "dataset/cars", HERE / "dataset/top20"])
    p.add_argument("--base", type=Path, default=HERE / "dataset/weights/dinov2_vits14_pretrain.pth")
    p.add_argument("--folds", type=int, default=3)
    p.add_argument("--epochs", type=int, default=24)
    p.add_argument("--out", type=Path, default=HERE / "dataset/model")
    p.add_argument("--final", action="store_true", help="обучить рабочую модель на всех фото: dataset/model/cars.pt")
    a = p.parse_args()
    cars = load([d for d in a.data if (d / "cars.json").exists()])
    if len({c["label"] for c in cars.values()}) < 2:
        raise SystemExit(f"Нужны хотя бы две модели по {MIN_PHOTOS} машин.")
    if a.final:  # рабочая модель: учится на всём, поэтому своей оценки у неё нет, оценка — из проверки по частям
        fit(cars, list(cars), a.base, a.epochs, a.out / "new.pt")
        (a.out / "new.pt").replace(a.out / "cars.pt")  # старая модель работает, пока новая не готова целиком
        print(f"готово: {a.out / 'cars.pt'}")
        return 0
    import cv2

    parts, pairs = split(cars, a.folds), []
    for k, val in enumerate(parts):
        model = fit(cars, [i for j, part in enumerate(parts) if j != k for i in part], a.base, a.epochs, a.out / f"fold{k}.pt")
        for i, r in zip(val, model.probs([cv2.imread(str(cars[i]["paths"][0])) for i in val])):
            pairs.append((cars[i]["label"], model.names[int(r.argmax())], float(r.max())))
        print(f"часть {k + 1} из {a.folds}:", json.dumps({x: v for x, v in report(pairs).items() if x != "table"}), flush=True)
    res = report(pairs)
    (a.out / "report.json").write_text(json.dumps(res, ensure_ascii=False, indent=1))
    print(json.dumps(res, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
