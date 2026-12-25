"""Модель марок (cars.pt) → файл для браузера. Код сети лежит в ветке feat/platform-ui (nuqta_cv/car_net.py).

python export_cars.py cars.pt cars-v1.onnx

Вход: одна вырезка [1, 3, 224, 224], RGB 0–1, машина целиком на серых полях. Выход: доли по моделям, среднее по вырезке
и её отражению. Веса хранятся в 8 битах с множителем на каждую строку, при запуске разворачиваются обратно в 32:
файл вчетверо меньше исходного float32, а считать может любой движок."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import onnx
import torch
from torch import nn

from nuqta_cv.car_net import MEAN, SIDE, STD, Classifier
from nuqta_cv.onnx_pack import pack


class Export(nn.Module):
    def __init__(self, net: nn.Module) -> None:
        super().__init__()
        self.net = net
        self.register_buffer("mean", torch.tensor(MEAN).view(1, 3, 1, 1))
        self.register_buffer("std", torch.tensor(STD).view(1, 3, 1, 1))

    def forward(self, x):
        x = (x - self.mean) / self.std
        return self.net(torch.cat([x, x.flip(3)])).softmax(1).mean(0, keepdim=True)


def main(src: str, dst: str) -> None:
    c = Classifier(src, "cpu")
    torch.onnx.export(Export(c.net).eval(), (torch.zeros(1, 3, SIDE, SIDE),), dst, input_names=["image"], output_names=["share"], opset_version=17, dynamo=False)
    m = onnx.load(dst)
    pack(m)
    onnx.checker.check_model(m)
    onnx.save(m, dst)
    Path(dst).with_suffix(".json").write_text(json.dumps(c.names, ensure_ascii=False), encoding="utf-8")
    print(dst, Path(dst).stat().st_size, len(c.names))


if __name__ == "__main__":
    main(*sys.argv[1:])
