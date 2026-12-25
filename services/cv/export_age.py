"""Модель возраста (train_age.py) → файл для браузера.

python export_age.py age.pt папка_TinyCLIP age-v1.onnx

Вход: одна вырезка [1, 3, 224, 224], RGB 0–1, человек целиком на серых полях 114. Выход: доли групп 0–14, 15–24, 25–44,
45–64, 65+ — среднее по вырезке и её отражению."""
from __future__ import annotations

import sys
from pathlib import Path

import onnx
import torch
from torch import nn

from nuqta_cv.onnx_pack import pack
from train_age import ENDS, MEAN, STD, Net


class Export(nn.Module):
    def __init__(self, net: nn.Module) -> None:
        super().__init__()
        self.net = net
        self.register_buffer("mean", torch.tensor(MEAN).view(1, 3, 1, 1))
        self.register_buffer("std", torch.tensor(STD).view(1, 3, 1, 1))

    def forward(self, x):
        x = (x - self.mean) / self.std
        p = self.net(torch.cat([x, x.flip(3)])).softmax(1).mean(0, keepdim=True)
        return torch.cat([p[:, a:b].sum(1, keepdim=True) for a, b in zip(ENDS, ENDS[1:])], 1)


def main(src: str, base: str, dst: str) -> None:
    net = Net(base)
    net.load_state_dict(torch.load(src, map_location="cpu", weights_only=True))
    torch.onnx.export(Export(net).eval(), (torch.zeros(1, 3, 224, 224),), dst, input_names=["image"], output_names=["share"], opset_version=17, dynamo=False)
    m = onnx.load(dst)
    pack(m)
    onnx.checker.check_model(m)
    onnx.save(m, dst)
    print(dst, Path(dst).stat().st_size)


if __name__ == "__main__":
    main(*sys.argv[1:])
