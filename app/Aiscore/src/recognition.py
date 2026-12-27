import re
import threading
from dataclasses import dataclass, replace
from functools import lru_cache

import numpy as np
import parselmouth

from .audio import RATE, Problem, decode
from .models import ASR, ROOT, VAD, ready

lock = threading.Lock()


@dataclass(frozen=True)
class Token:
    text: str
    begin: int
    end: int
    confidence: float
    pitch: float | None = None  # semitones, relative differences only
    level: float | None = None  # dBFS


@lru_cache(maxsize=1)
def models():
    if not all(ready(name) for name in (VAD, ASR)):
        raise Problem("缺少本地模型，请先执行 python -m story_soe.models", 503)
    return _load_local(VAD), _load_local(ASR)


def _load_local(name):
    import torch
    from funasr import AutoModel

    # FunASR 1.2.7 deep-copies the checkpoint in its default loader.
    # Build the CPU module only, then bind the local file-backed tensors directly.
    folder = ROOT / name
    engine = AutoModel(model=str(folder), init_param=None, device="cpu",
                       disable_update=True, disable_pbar=True, ncpu=1)
    state = torch.load(folder / "model.pt", map_location="cpu", weights_only=True, mmap=True)
    engine.model.load_state_dict(state, strict=True, assign=True)
    engine.model.eval()
    return engine


def transcribe(asr, samples, offset):
    # SeacoParaformer 1.2.7 returns text/times but drops decoder posteriors.
    # Capture the greedy path before EOS removal, never associate a shifted token.
    path = []
    model = asr.model

    def collect(module, inputs, outputs):
        probs, ids = outputs[0][0].detach().softmax(-1).max(-1)
        special = {model.blank_id, model.sos, model.eos}
        path.extend((i, p) for i, p in zip(ids.tolist(), probs.tolist()) if i not in special)

    handle = model.decoder.register_forward_hook(collect)
    try:
        result = asr.generate(input=samples)
    finally:
        handle.remove()
    if not result or not path:
        return []
    times = result[0].get("timestamp", [])
    units = result[0]["text"].split()
    raw = asr.kwargs["tokenizer"].ids2tokens([i for i, _ in path])
    if len(times) != len(units):
        raise Problem("识别时间戳与文本无法对齐，请使用普通话录音")
    # English subwords can be merged in postprocessing. Use a segment average
    # only when an exact one-to-one correspondence is unavailable.
    scores = [p for _, p in path]
    if raw != units:
        scores = [sum(scores) / len(scores)] * len(units)
    end = len(samples) * 1000 // RATE
    return [Token(text, offset + max(0, start), offset + min(stop, end), score)
            for text, (start, stop), score in zip(units, times, scores)
            if start < min(stop, end) and re.search(r"[一-鿿]", text)]


def split_regions(block, regions):
    """Keep ASR context short, cutting at the quietest 100 ms near each boundary."""
    for start, end in regions:
        while end - start > 20000:
            base = start + 15000
            window = block[base * 16:(base + 4000) * 16]
            energy = (window.reshape(40, -1) ** 2).mean(1)
            cut = base + int(np.argmin(energy)) * 100 + 50
            yield start, cut
            start = cut
        yield start, end


def add_acoustics(segment, speech, pitch, offset):
    times = pitch.xs() * 1000
    hz = pitch.selected_array["frequency"]
    for token in segment:
        start, stop = token.begin - offset, token.end - offset
        left, right = times.searchsorted([start, stop])
        frames = hz[left:right]
        voiced = frames[frames > 0]
        samples = speech[start * 16:stop * 16]
        if len(voiced) < 3 or not len(samples):
            yield token
            continue
        yield replace(token, pitch=12 * np.log2(np.median(voiced)),
                      level=10 * np.log10(float(np.mean(samples ** 2)) + 1e-9))


def recognize(path):
    tokens, pitches = [], []
    samples_seen = 0
    # Both FSMN and the decoder hook are stateful. Share weights, serialize inference.
    with lock:
        for block in decode(path):
            offset = samples_seen * 1000 // RATE
            samples_seen += len(block)
            if len(block) < RATE // 5 or np.max(np.abs(block)) < 0.0001:
                continue
            vad, asr = models()
            regions = vad.generate(input=block, max_end_silence_time=1400)
            for start, end in split_regions(block, regions[0]["value"] if regions else []):
                speech = block[start * 16:end * 16].copy()
                if len(speech) < RATE // 5:
                    continue
                segment = transcribe(asr, speech, offset + start)
                if not segment:
                    continue
                pitch = parselmouth.Sound(speech, RATE).to_pitch(
                    time_step=0.02, pitch_floor=70, pitch_ceiling=600)
                tokens.extend(add_acoustics(segment, speech, pitch, offset + start))
                hz = pitch.selected_array["frequency"]
                pitches.extend(hz[hz > 0].tolist())
    if not tokens or len(pitches) < 5:
        raise Problem("未检测到可评测的中文语音，请检查录音音量和内容")
    low, high = np.percentile(pitches, [10, 90])
    return tokens, dict(DurationMs=samples_seen * 1000 // RATE,
                        PitchRangeSemitones=round(float(12 * np.log2(high / low)), 2))
