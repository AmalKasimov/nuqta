"""Сжатие весов ONNX для браузера: 8 бит с множителем на каждую строку, при запуске обратно в 32."""
from __future__ import annotations

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

BIG = 4096  # меньшие веса не сжимаем: выигрыша нет


def pack(model: onnx.ModelProto) -> None:
    g = model.graph
    kept, extra = [], []
    for t in g.initializer:
        a = numpy_helper.to_array(t)
        if a.dtype != np.float32 or a.size < BIG or a.ndim < 2:
            kept.append(t)
            continue
        # Множитель на каждую выходную величину: у матриц MatMul это столбцы, у свёртки и Gemm — первая ось.
        users = [n.op_type for n in g.node if t.name in n.input]
        axis = a.ndim - 1 if "MatMul" in users else 0
        scale = np.abs(a).max(axis=tuple(i for i in range(a.ndim) if i != axis), keepdims=True) / 127
        scale[scale == 0] = 1
        kept += [numpy_helper.from_array(np.round(a / scale).astype(np.int8), t.name + "_q"), numpy_helper.from_array(scale.astype(np.float32), t.name + "_s")]
        extra += [helper.make_node("Cast", [t.name + "_q"], [t.name + "_f"], to=TensorProto.FLOAT), helper.make_node("Mul", [t.name + "_f", t.name + "_s"], [t.name])]
    del g.initializer[:]
    g.initializer.extend(kept)
    nodes = [*extra, *g.node]
    del g.node[:]
    g.node.extend(nodes)
