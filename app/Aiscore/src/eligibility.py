"""Reject insufficient free-story evidence before producing any scores."""
from .audio import Problem

MIN_CHARS = 30
MIN_SPEECH_MS = 5000
MIN_DISTINCT_CHARS = 10
MIN_DISTINCT_FOURGRAM_RATIO = 0.35


def check_story(tokens):
    text = "".join(t.text for t in tokens)
    # Count only the union of aligned intervals. Padding and gaps never add speech.
    speech_ms, last_end = 0, 0
    for token in tokens:
        speech_ms += max(0, token.end - max(last_end, token.begin))
        last_end = max(last_end, token.end)
    if len(text) < MIN_CHARS or speech_ms < MIN_SPEECH_MS:
        raise Problem("故事内容太短，请录制完整故事（至少识别到 30 个汉字，且有效语音不少于 5 秒）")

    # Repeated refrains are fine. Reject clips dominated by a loop even if the
    # speaker repeats a longer phrase with more than ten different characters.
    count = len(text) - 3
    unique = len({text[i:i + 4] for i in range(count)})
    if len(set(text)) < MIN_DISTINCT_CHARS or unique / count < MIN_DISTINCT_FOURGRAM_RATIO:
        raise Problem("录音内容重复过多，请讲述完整故事，避免反复试音或循环播放")
    return dict(RecognizedChars=len(text), AlignedSpeechMs=speech_ms,
                DistinctChars=len(set(text)), DistinctFourgramRatio=round(unique / count, 4))
