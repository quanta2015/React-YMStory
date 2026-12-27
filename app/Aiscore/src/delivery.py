"""Free-story rubric. All scales are fixed, independent of the submitted cohort."""
import math
from statistics import mean, median

import numpy as np


def clarity(words):
    values = sorted(w["PronAccuracy"] for w in words)
    overall = mean(values)
    tail = mean(values[:math.ceil(len(values) / 10)])
    # Shrink the lower-tail influence on short responses and single phrases.
    weight = 0.5 * min(1, len(values) / 100)
    return round(overall + weight * (tail - overall), 2), {
        "MeanConfidence": round(overall, 2), "LowestDecileMean": round(tail, 2),
        "Below70Pct": round(100 * sum(v < 70 for v in values) / len(values), 2),
    }


def flow(words, exponent):
    span = max(1, words[-1]["MemEndTime"] - words[0]["MemBeginTime"])
    gaps = [max(0, b["MemBeginTime"] - a["MemEndTime"]) for a, b in zip(words, words[1:])]
    excess = sum(max(0, gap - 500) for gap in gaps)
    very_long = sum(max(0, gap - 1500) for gap in gaps)
    breaks = [i for i, gap in enumerate(gaps) if gap >= 500]
    # Only count fragments bounded by two pauses; never penalize a short opening or ending.
    lengths = [b - a for a, b in zip(breaks, breaks[1:])]
    fragments = sum(max(0, 4 - size) / 3 for size in lengths)
    effective = max(1, span - excess)
    rate = 1000 * len(words) / effective
    pace = min(1, rate / 2.2, 6.5 / rate)
    # Normalize by speaking time, so adding silence cannot dilute an existing penalty.
    loss = 1.8 * (excess + very_long) / effective + 8 * fragments / len(words)
    value = (pace * math.exp(-loss)) ** exponent
    return round(value, 4), {
        "EffectiveCharsPerSec": round(rate, 3), "ExcessPauseMs": excess,
        "ExcessBeyond1500Ms": very_long, "ShortRuns": sum(n <= 3 for n in lengths),
        "WeightedFragmentsPer100": round(100 * fragments / len(words), 3),
    }


def modulation(tokens, exponent):
    """Within-phrase contrast in semitones and dB. Absolute pitch/gain cancel out."""
    windows, window = [], []
    for token in tokens:
        if window and (token.begin - window[-1].end >= 700 or len(window) >= 12):
            windows.append(window)
            window = []
        if token.pitch is not None and token.level is not None:
            window.append(token)
    windows.append(window)
    spans = []
    for group in windows:
        if len(group) >= 5:
            values = [(t.pitch, t.level) for t in group]
            low, high = np.percentile(values, [10, 90], axis=0)
            spans.append(high - low)
    if not spans or sum(len(g) for g in windows) < len(tokens) * 0.5:
        return None, {"Windows": len(spans)}
    pitch, level = (float(median(series)) for series in zip(*spans))
    # Cap both contributions. Shouting and isolated pitch jumps earn no extra credit.
    contrast = 0.75 * min(1, pitch / 10) + 0.25 * min(1, level / 10)
    return round(100 * contrast ** exponent, 2), {
        "Windows": len(spans), "MedianPitchSpanSt": round(pitch, 2),
        "MedianLevelSpanDb": round(level, 2),
    }


def free_scores(words, tokens, exponent):
    accuracy, clarity_info = clarity(words)
    fluency, flow_info = flow(words, exponent)
    expression, expression_info = modulation(tokens, exponent)
    suggested = accuracy if expression is None else expression
    scores = dict(PronAccuracy=accuracy, PronFluency=fluency, PronCompletion=-1,
                  SuggestedScore=suggested)
    diagnostics = dict(Clarity=clarity_info, Flow=flow_info, Modulation=expression_info,
                       SuggestedMethod="confidence_fallback" if expression is None else "modulation")
    return scores, diagnostics
