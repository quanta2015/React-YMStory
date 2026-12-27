"""Transparent local estimates. No random score floor or synthetic phone labels."""
import math
import re
from decimal import Decimal, ROUND_HALF_UP
from statistics import mean
from uuid import uuid4

from pypinyin import Style, lazy_pinyin
from rapidfuzz.distance import Levenshtein

from .audio import Problem
from .recognition import recognize
from .delivery import free_scores
from .eligibility import check_story

OPTIONAL = dict(RefTextId=None, KeyWordHits=None, UnKeyWordHits=None)


def work_scores(response):
    if response["Status"] != "Finished":
        raise ValueError("评测尚未成功结束")
    values = {}
    for field, source, weight in (("fyjzd", "PronAccuracy", "0.5"),
                                  ("fylld", "PronFluency", "30"),
                                  ("yydc", "SuggestedScore", "0.2")):
        value = Decimal(str(max(response[source], 0))) * Decimal(weight)
        values[field] = value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return {key: float(value) for key, value in dict(values, score=sum(values.values())).items()}


def validate(reference, coeff, session):
    if not 1 <= coeff <= 4:
        raise Problem("ScoreCoeff 须在 1.0 到 4.0 之间")
    if session and not re.fullmatch(r"[A-Za-z0-9_-]{1,128}", session):
        raise Problem("SessionId 仅允许 1 至 128 位字母、数字、下划线和连字符")
    if len(reference) > 30000:
        raise Problem("参考稿不能超过 30000 个字符")
    if re.search(r"[a-zA-Z0-9]", reference):
        raise Problem("参考稿请用中文，数字和英文请改写为中文读音")
    cleaned = "".join(re.findall(r"[一-鿿]", reference))
    if reference.strip() and not cleaned:
        raise Problem("参考稿应包含中文汉字")
    return cleaned


def alignment(tokens, reference):
    if not reference:
        for token in tokens:
            yield token, "", 0
        return
    actual = "".join(t.text for t in tokens)
    src, dst = [lazy_pinyin(text, style=Style.TONE3, neutral_tone_with_five=True)
                for text in (reference, actual)]
    tags = {"equal": 0, "insert": 1, "delete": 2, "replace": 3}
    for op, a, b, c, d in Levenshtein.opcodes(src, dst):
        for k in range(max(b - a, d - c)):
            ref = reference[a + k] if a + k < b else ""
            token = tokens[c + k] if c + k < d else None
            yield token, ref, tags[op]


def word_details(tokens, reference, exponent):
    last_end = None
    for token, ref, tag in alignment(tokens, reference):
        accuracy = fluency = -1
        if token:
            gap = max(0, token.begin - last_end - 500) if last_end is not None else 0
            last_end = token.end
            fluency = round(math.exp(-gap * exponent / 1500), 4)
            accuracy = round(100 * token.confidence ** exponent, 2) if tag == 0 else 0
        yield dict(Word=token.text if token else "", ReferenceWord=ref, MatchTag=tag,
                   MemBeginTime=token.begin if token else -1,
                   MemEndTime=token.end if token else -1,
                   PronAccuracy=accuracy, PronFluency=fluency, PhoneInfos=[],
                   KeywordTag=None, Tone=None)


def guided_metrics(words, exponent):
    spoken = [w for w in words if w["Word"]]
    matches = sum(w["MatchTag"] == 0 for w in spoken)
    accuracy = round(mean(w["PronAccuracy"] for w in spoken), 2) if matches else -1
    expected = sum(bool(w["ReferenceWord"]) for w in words)
    completion = round(matches / expected, 6) if expected else 0
    factor = completion * (2 - completion)
    suggested = round(max(0, accuracy) * factor, 2)
    span = max(1, spoken[-1]["MemEndTime"] - spoken[0]["MemBeginTime"])
    excess = sum(max(0, b["MemBeginTime"] - a["MemEndTime"] - 500)
                 for a, b in zip(spoken, spoken[1:]))
    # Exclude leading/trailing silence. Penalize only the portion beyond 0.5s.
    rate = 1000 * len(spoken) / max(1, span - excess)
    pace = min(1, rate / 2.2, 6.5 / rate)
    continuity = max(0, 1 - excess / span)
    fluency = round((pace * continuity) ** exponent, 4)
    return dict(PronAccuracy=accuracy, PronFluency=fluency, PronCompletion=completion,
                SuggestedScore=suggested, Words=words, **OPTIONAL)


def score(tokens, reference, coeff, session, diagnostics):
    exponent = 0.8 + (coeff - 1) * 0.2
    words = list(word_details(tokens, reference, exponent))
    guided = bool(reference)

    def metrics(group, start):
        if guided:
            return guided_metrics(group, exponent), {}
        values, info = free_scores(group, tokens[start:start + len(group)], exponent)
        return dict(**values, Words=group, **OPTIONAL), info

    result, delivery = metrics(words, 0)
    group_start = 0
    sentences, group = [], []
    previous = None
    pauses = []
    for word in words:
        if word["Word"]:
            if previous is not None:
                gap = word["MemBeginTime"] - previous
                if gap >= 500:
                    sentences.append(dict(SentenceId=len(sentences), **metrics(group, group_start)[0]))
                    group_start += len(group)
                    group = []
                if gap >= 1000:
                    pauses.append(dict(StartMs=previous, DurationMs=gap))
            previous = word["MemEndTime"]
        group.append(word)
    sentences.append(dict(SentenceId=len(sentences), **metrics(group, group_start)[0]))
    result.update(Status="Finished", SessionId=session, RequestId=str(uuid4()),
                  AudioUrl="", SentenceInfoSet=sentences)
    details = dict(diagnostics, **delivery, ScoringVersion="guided-v1" if guided else "story-v2",
                   Transcript="".join(t.text for t in tokens),
                   LongPauses=pauses, ScoreCoeff=coeff,
                   AccuracyMethod="asr_confidence+pinyin" if guided else "asr_mean_and_lower_decile")
    return {"Response": result, "Work": work_scores(result), "Analysis": details}


def evaluate(path, reference="", coeff=2.0, session=""):
    cleaned = validate(reference, coeff, session)
    tokens, diagnostics = recognize(path)
    if not cleaned:
        diagnostics["StoryEvidence"] = check_story(tokens)
    return score(tokens, cleaned, coeff, session or uuid4().hex, diagnostics)


def render(report, view):
    if view == "sdk":
        return report["Response"]
    if view == "http":
        return {"Response": report["Response"]}
    return report


def failure(message, code, session=""):
    return {"Response": dict(Status="Failed", SessionId=session, RequestId=str(uuid4()),
                             Error=dict(Code=code, Message=message))}
