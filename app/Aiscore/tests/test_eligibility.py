import base64
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from src.api import app
from src.audio import Problem
from src.eligibility import check_story
from src.recognition import Token
from src.scoring import evaluate

STORY = "从前森林里住着一只小兔子一天早上小兔子提着篮子去采蘑菇忽然听见小鸟在树上唱歌"


def tokens(text, width=200, step=230):
    return [Token(ch, i*step, i*step+width, .98) for i, ch in enumerate(text)]


class Eligibility(unittest.TestCase):
    def test_short_or_padded(self):
        for sample in (tokens("哈喽哈喽大家好"), tokens(STORY[:29], 300, 400),
                       tokens(STORY, 100, 5000), tokens(STORY, 200, 50)):
            with self.assertRaisesRegex(Problem, "内容太短"):
                check_story(sample)

    def test_exact_threshold_and_refrain(self):
        sample = tokens(STORY[:30], 166)
        sample[-1] = Token(sample[-1].text, sample[-1].begin, sample[-1].end+20, .98)
        self.assertEqual(check_story(sample)["AlignedSpeechMs"], 5000)
        self.assertGreater(check_story(tokens("哈喽哈喽" + STORY + "哈喽哈喽"))["DistinctChars"], 10)

    def test_long_repeated_phrases(self):
        for text in ("哈喽" * 80, "喂你好现在能听到我的声音吗" * 6):
            with self.assertRaisesRegex(Problem, "重复过多"):
                check_story(tokens(text))

    def test_guided_clip_is_not_a_free_story(self):
        with patch("src.scoring.recognize", return_value=(tokens("小兔"), {})):
            self.assertEqual(evaluate(Path("test.wav"), "小兔")["Response"]["Status"], "Finished")

    def test_rejected_recording_has_no_score_in_either_transport(self):
        with TestClient(app) as client, patch("src.scoring.recognize",
                                              return_value=(tokens("哈喽" * 60), {})):
            for response in (
                client.post("/v1/evaluate?view=story", files={"file": ("test.wav", b"data")}),
                client.post("/v1/chunks?view=story", json=dict(SessionId="hello", SeqId=1,
                            IsEnd=1, UserVoiceData=base64.b64encode(b"data").decode()))
            ):
                self.assertEqual(response.status_code, 422)
                body = response.json()
                self.assertNotIn("Work", body)
                self.assertNotIn("SuggestedScore", body["Response"])
                self.assertEqual(body["Response"]["Status"], "Failed")
                self.assertIn("重复过多", body["Response"]["Error"]["Message"])
