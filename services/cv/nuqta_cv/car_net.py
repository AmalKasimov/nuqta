"""Модель марок: DINOv2 small (Meta, Apache 2.0) с новым последним слоем. Сеть переписана здесь на чистом torch,
чтобы при работе ничего не докачивалось. Основа для обучения: dataset/weights/dinov2_vits14_pretrain.pth."""
from __future__ import annotations

from pathlib import Path
from typing import Any

import cv2
import numpy as np
import torch
import torch.nn.functional as F
from torch import nn

from .crops import anonymise

SIDE = 224
MEAN, STD = np.array([0.485, 0.456, 0.406], np.float32), np.array([0.229, 0.224, 0.225], np.float32)


class Block(nn.Module):
    def __init__(self, dim: int, heads: int) -> None:
        super().__init__()
        self.heads = heads
        self.norm1, self.norm2 = nn.LayerNorm(dim, eps=1e-6), nn.LayerNorm(dim, eps=1e-6)
        self.attn = nn.ModuleDict({"qkv": nn.Linear(dim, 3 * dim), "proj": nn.Linear(dim, dim)})
        self.mlp = nn.ModuleDict({"fc1": nn.Linear(dim, 4 * dim), "fc2": nn.Linear(4 * dim, dim)})
        self.ls1, self.ls2 = (nn.ParameterDict({"gamma": nn.Parameter(torch.ones(dim))}) for _ in range(2))

    def forward(self, x):
        b, n, d = x.shape
        q, k, v = self.attn["qkv"](self.norm1(x)).reshape(b, n, 3, self.heads, d // self.heads).permute(2, 0, 3, 1, 4)
        x = x + self.ls1["gamma"] * self.attn["proj"](F.scaled_dot_product_attention(q, k, v).transpose(1, 2).reshape(b, n, d))
        return x + self.ls2["gamma"] * self.mlp["fc2"](F.gelu(self.mlp["fc1"](self.norm2(x))))


class Dino(nn.Module):
    def __init__(self, dim: int = 384, depth: int = 12, heads: int = 6) -> None:
        super().__init__()
        self.grid = SIDE // 14
        self.cls_token = nn.Parameter(torch.zeros(1, 1, dim))
        self.pos_embed = nn.Parameter(torch.zeros(1, 1 + self.grid**2, dim))
        self.patch_embed = nn.ModuleDict({"proj": nn.Conv2d(3, dim, 14, 14)})
        self.blocks = nn.ModuleList(Block(dim, heads) for _ in range(depth))
        self.norm = nn.LayerNorm(dim, eps=1e-6)

    def forward(self, x):
        x = self.patch_embed["proj"](x).flatten(2).transpose(1, 2)
        x = torch.cat([self.cls_token.expand(len(x), -1, -1), x], 1) + self.pos_embed
        for b in self.blocks:
            x = b(x)
        x = self.norm(x)
        return torch.cat([x[:, 0], x[:, 1:].mean(1)], 1)


class CarNet(nn.Module):
    def __init__(self, models: int) -> None:
        super().__init__()
        self.b, self.d, self.h = Dino(), nn.Dropout(0.2), nn.Linear(768, models)

    def forward(self, x):
        return self.h(self.d(self.b(x)))


def with_base(models: int, weights: str | Path) -> CarNet:
    """Новая сеть на готовой основе; сетка положений ужимается с 37×37 до нашей."""
    net, d = CarNet(models), torch.load(weights, map_location="cpu", weights_only=True)
    d.pop("mask_token", None)
    e = d["pos_embed"]
    side = round((e.shape[1] - 1) ** 0.5)
    g = F.interpolate(e[:, 1:].reshape(1, side, side, -1).permute(0, 3, 1, 2), size=(net.b.grid, net.b.grid), mode="bicubic", antialias=True)
    d["pos_embed"] = torch.cat([e[:, :1], g.permute(0, 2, 3, 1).flatten(1, 2)], 1)
    net.b.load_state_dict(d)
    return net


def prepare(img: Any) -> np.ndarray:
    """Вырезка BGR → вход сети: машина целиком, пропорции сохранены, поля серые."""
    h, w = img.shape[:2]
    k = SIDE / max(h, w)
    img = cv2.resize(img, (max(1, round(w * k)), max(1, round(h * k))), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_LINEAR)
    out = np.full((SIDE, SIDE, 3), 114, np.uint8)
    y, x = (SIDE - img.shape[0]) // 2, (SIDE - img.shape[1]) // 2
    out[y:y + img.shape[0], x:x + img.shape[1]] = img
    return ((out[:, :, ::-1].astype(np.float32) / 255 - MEAN) / STD).transpose(2, 0, 1)


def save(path: Path, names: list[str], state: dict, sharp: bool = True) -> None:
    torch.save({"names": names, "sharp": sharp, "model": {k: v.half().cpu() for k, v in state.items()}}, path)


class Classifier:
    """Вырезки → доли по моделям. Ответ — среднее по картинке и её отражению."""

    def __init__(self, weights: str | Path, device: str) -> None:
        d = torch.load(weights, map_location="cpu", weights_only=True)
        self.names: list[str] = d["names"]
        self.sharp: bool = d.get("sharp", False)  # старые модели учились на огрублённых вырезках
        self.device = "cuda" if device == "0" else device
        self.net = CarNet(len(self.names))
        self.net.load_state_dict({k: v.float() for k, v in d["model"].items()})
        self.net.to(self.device).eval()

    def probs(self, crops: list[Any]) -> np.ndarray:
        if not self.sharp:
            crops = [anonymise(c) for c in crops]
        out = []
        for q in range(0, len(crops), 64):
            x = torch.from_numpy(np.stack([prepare(c) for c in crops[q:q + 64]])).to(self.device)
            with torch.no_grad():
                out.append(((self.net(x).softmax(1) + self.net(x.flip(3)).softmax(1)) / 2).cpu().numpy())
        return np.concatenate(out)

    def __call__(self, crop: Any) -> tuple[str, float]:
        p = self.probs([crop])[0]
        return self.names[int(p.argmax())], float(p.max())
