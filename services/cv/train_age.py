"""Возраст по фигуре целиком: дообучение TinyCLIP (Microsoft, MIT) на LAGENDA (LayerTeam, CC BY 2.0).

python train_age.py данные папка_TinyCLIP age.pt [эпох]

В папке данных people.json [{f, img, age, face: [x0, y0, x1, y1]}] и crops/ с вырезками людей. Экзамен — фото из
exam.json (нет файла — случайные 20 %), в обучении их нет. Модель отвечает пятилетками, группы складывает export_age.py."""
from __future__ import annotations

import json
import random
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import numpy as np
import torch
from torch import nn

SIDE = 224
MEAN, STD = [.48145466, .4578275, .40821073], [.26862954, .26130258, .27577711]
BINS = np.arange(20) * 5 + 2.5
ENDS = [0, 3, 5, 9, 13, 20]


class Net(nn.Module):
    def __init__(self, base: str) -> None:
        super().__init__()
        from transformers import CLIPVisionModelWithProjection

        self.v = CLIPVisionModelWithProjection.from_pretrained(base, dtype=torch.float32, attn_implementation="eager")
        self.d = nn.Dropout(.2)
        self.h = nn.Linear(self.v.config.projection_dim, 20)

    def forward(self, x):
        e = self.v(pixel_values=x).image_embeds
        return self.h(self.d(e / e.norm(dim=-1, keepdim=True) * 8))


def prepare(f, face, h=None, hide=False, aug=False):
    """Вырезка → 224×224 на серых полях. aug — условия уличной камеры: мелко, темно, сжато, ноги закрыты, лица не видно."""
    x0, y0, x1, y1 = face
    big = f.shape[0]
    if aug:
        h, hide, w = int(np.exp(np.random.uniform(np.log(70), np.log(400)))), np.random.rand() < .35, f.shape[1]
        cut = np.random.uniform(0, .3) if np.random.rand() < .3 else 0
        a, b, c, d = int(np.random.uniform(0, .06) * w), int(np.random.uniform(0, .03) * big), int(w * (1 - np.random.uniform(0, .06))), int(big * (1 - cut))
        f = f[b:d, a:c]
        x0, x1, y0, y1, big = x0 - a, x1 - a, y0 - b, y1 - b, f.shape[0]
    z = min(1, h / big) if h else 1
    f = cv2.resize(f, None, fx=z, fy=z, interpolation=cv2.INTER_AREA) if z < 1 else f.copy()
    if hide:
        a, b, c, d = (max(0, int(v * z)) for v in (x0, y0, x1, y1))
        if f[b:d, a:c].size:
            f[b:d, a:c] = f[b:d, a:c].mean((0, 1))
    if aug:
        if np.random.rand() < .5:
            f = f[:, ::-1]
        f = np.clip(f * np.random.uniform(.6, 1.35) + np.random.uniform(-15, 15), 0, 255).astype(np.uint8)
        if np.random.rand() < .4:
            f = cv2.imdecode(cv2.imencode(".jpg", f, [1, int(np.random.uniform(30, 80))])[1], 1)
        if np.random.rand() < .15:
            f = cv2.cvtColor(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), cv2.COLOR_GRAY2BGR)
    k = SIDE / max(f.shape[:2])
    w, hh = max(1, round(f.shape[1] * k)), max(1, round(f.shape[0] * k))
    f = cv2.resize(f, (w, hh), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_LINEAR)
    out = np.full((SIDE, SIDE, 3), 114, np.uint8)
    y, x = (SIDE - hh) // 2, (SIDE - w) // 2
    out[y:y + hh, x:x + w] = f
    return out[:, :, ::-1].copy()


def main(data: str, base: str, dst: str, epochs: str = "12") -> None:
    dev = "mps" if torch.backends.mps.is_available() else "cuda" if torch.cuda.is_available() else "cpu"
    people = json.load(open(f"{data}/people.json"))
    random.seed(3), np.random.seed(3), torch.manual_seed(3)
    photos = sorted({p["img"] for p in people})
    random.shuffle(photos)
    fixed = Path(data, "exam.json")
    held = set(json.loads(fixed.read_text()) if fixed.exists() else photos[: len(photos) // 5])
    pool = ThreadPoolExecutor(6)
    one = lambda i, kw: prepare(cv2.imread(f"{data}/crops/{people[i]['f']}"), people[i]["face"], **kw)  # noqa: E731
    train = [i for i, p in enumerate(people) if p["img"] not in held]
    exam = [i for i, p in enumerate(people) if p["img"] in held]
    group = np.digitize([p["age"] for p in people], [15, 25, 45, 65])
    soft = np.stack([np.exp(-.5 * ((BINS - p["age"] - .5) / 4) ** 2) for p in people])
    soft = torch.tensor(soft / soft.sum(1, keepdims=True), dtype=torch.float32)
    weight = 1 / np.bincount(group[train], minlength=5)[group[train]]
    mean, std = (torch.tensor(v, device=dev).view(1, 3, 1, 1) for v in (MEAN, STD))
    batch = lambda ix, **kw: (torch.from_numpy(np.stack(list(pool.map(lambda i: one(i, kw), ix)))).to(dev).permute(0, 3, 1, 2).float() / 255 - mean) / std  # noqa: E731

    net, size = Net(base).to(dev), 48
    steps = int(epochs) * len(train) // size
    opt = torch.optim.AdamW([{"params": net.v.parameters(), "lr": 3e-5}, {"params": net.h.parameters(), "lr": 1e-3}], weight_decay=.05)
    plan = torch.optim.lr_scheduler.OneCycleLR(opt, [3e-5, 1e-3], total_steps=steps, pct_start=.1)
    net.train()
    for step in range(steps):
        if step % 200 == 0:
            print(step, "из", steps, flush=True)
        ix = np.random.choice(train, size, p=weight / weight.sum())
        loss = -(soft[ix].to(dev) * net(batch(ix, aug=True)).log_softmax(-1)).sum(1).mean()
        opt.zero_grad()
        loss.backward()
        nn.utils.clip_grad_norm_(net.parameters(), 1.)
        opt.step()
        plan.step()
    net.eval()
    for name, kw in (("200 px", {"h": 200}), ("120 px", {"h": 120}), ("200 px, лицо закрыто", {"h": 200, "hide": True})):
        with torch.no_grad():
            p = torch.cat([net(batch(exam[k:k + 64], **kw)).softmax(-1).cpu() for k in range(0, len(exam), 64)]).numpy()
        got = np.stack([p[:, a:b].sum(1) for a, b in zip(ENDS, ENDS[1:])], 1).argmax(1)
        want = group[exam]
        print(name, "по группам", [round(float((got[want == k] == k).mean()), 2) for k in range(5)], "своя или соседняя", round(float((abs(got - want) <= 1).mean()), 2))
    torch.save(net.state_dict(), dst)


if __name__ == "__main__":
    main(*sys.argv[1:])
