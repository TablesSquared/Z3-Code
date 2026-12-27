"""Makes htdemucs-live.onnx, the model the mixer runs. Only needed again when the numbers below change.

    uv venv --python 3.12 && uv pip install torch torchaudio demucs onnx onnxruntime onnxconverter-common
    python export.py htdemucs-live.onnx        (Windows, graphics card)
    python export.py --cpu htdemucs-cpu.onnx   (Linux, processor: full precision, longer steps)

The network is Demucs' htdemucs without its spectrogram and scaling, which src/model.rs does.
The split follows stemflow's tools/export_htdemucs.py (MIT, rabbiveesh).
"""
import os
import sys
import tempfile
import types

for name in ("lameenc", "torchaudio"):
    sys.modules.setdefault(name, types.ModuleType(name))
import numpy
import onnx
import onnxruntime
import torch
from demucs.pretrained import get_model
from einops import rearrange
from onnx import helper, numpy_helper
from onnxconverter_common import float16

# [cheesecake] the same numbers as in src/model.rs
FRAMES, LOOK, STEP, FIRST, COUNT = 168, 22, 22, 121, 27
HOP = 1024


class Core(torch.nn.Module):
    def __init__(self, model):
        super().__init__()
        self.m = model

    def forward(self, mix, mag):
        m, x, xt = self.m, mag, mix
        saved, saved_t, lengths, lengths_t = [], [], [], []
        for at, encode in enumerate(m.encoder):
            lengths.append(x.shape[-1])
            inject = None
            if at < len(m.tencoder):
                lengths_t.append(xt.shape[-1])
                xt = m.tencoder[at](xt)
                if m.tencoder[at].empty:
                    inject = xt
                else:
                    saved_t.append(xt)
            x = encode(x, inject)
            if at == 0 and m.freq_emb is not None:
                emb = m.freq_emb(torch.arange(x.shape[-2])).t()[None, :, :, None].expand_as(x)
                x = x + m.freq_emb_scale * emb
            saved.append(x)
        f = x.shape[2]
        if m.bottom_channels:
            x = rearrange(m.channel_upsampler(rearrange(x, "b c f t-> b c (f t)")), "b c (f t)-> b c f t", f=f)
            xt = m.channel_upsampler_t(xt)
        x, xt = m.crosstransformer(x, xt)
        if m.bottom_channels:
            x = rearrange(m.channel_downsampler(rearrange(x, "b c f t-> b c (f t)")), "b c (f t)-> b c f t", f=f)
            xt = m.channel_downsampler_t(xt)
        offset = m.depth - len(m.tdecoder)
        for at, decode in enumerate(m.decoder):
            x, pre = decode(x, saved.pop(), lengths.pop())
            if at >= offset:
                tdecode = m.tdecoder[at - offset]
                length = lengths_t.pop()
                xt, _ = tdecode(pre[:, :, 0], None, length) if tdecode.empty else tdecode(xt, saved_t.pop(), length)
        return x, xt


def cut(graph, name, start, end, axis, shape):
    """Keeps only the part that is played: less to copy off the graphics card."""
    for node in graph.node:
        for at, out in enumerate(node.output):
            if out == name:
                node.output[at] = f"{name}_all"
    for key, value in (("start", start), ("end", end), ("axis", axis)):
        graph.initializer.append(numpy_helper.from_array(numpy.array([value], "int64"), f"{name}_{key}"))
    graph.node.append(helper.make_node("Slice", [f"{name}_{k}" for k in ("all", "start", "end", "axis")], [name]))
    for out in graph.output:
        if out.name == name:
            out.CopyFrom(helper.make_tensor_value_info(name, onnx.TensorProto.FLOAT, shape))


def main(target, step=STEP, first=FIRST, count=COUNT, half=True):
    length = FRAMES * HOP
    model = get_model("htdemucs").models[0].eval().requires_grad_(False)
    torch.backends.mha.set_fastpath_enabled(False)
    example = (torch.randn(1, 2, length), torch.randn(1, 4, 2048, FRAMES))
    with tempfile.TemporaryDirectory() as folder:
        whole, folded = os.path.join(folder, "whole.onnx"), os.path.join(folder, "folded.onnx")
        torch.onnx.export(Core(model).eval(), example, whole, input_names=["mix", "mag"],
                          output_names=["spec", "wave"], opset_version=17, dynamo=False)
        # [cheesecake] folds the Cast nodes away; half precision fails on them
        options = onnxruntime.SessionOptions()
        options.graph_optimization_level = onnxruntime.GraphOptimizationLevel.ORT_ENABLE_BASIC
        options.optimized_model_filepath = folded
        onnxruntime.InferenceSession(whole, options, providers=["CPUExecutionProvider"])
        made = onnx.load(folded)
    start, end = (FRAMES - LOOK - step - 1) * HOP, (FRAMES - LOOK) * HOP
    cut(made.graph, "spec", first, first + count, 3, [1, 16, 2048, count])
    cut(made.graph, "wave", start, end, 2, [1, 8, end - start])
    onnx.checker.check_model(made)
    onnx.save(float16.convert_float_to_float16(made, keep_io_types=True) if half else made, target)


if sys.argv[1] == "--cpu":
    main(sys.argv[2], step=88, first=FRAMES - LOOK - 88 - 3, count=88 + 5, half=False)
else:
    main(sys.argv[1])
