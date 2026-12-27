import base64
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from src.api import Chunk, Sessions, app
from src.audio import LIMIT, Problem, check_size, decode
from src.scoring import evaluate

SAMPLE = Path(__file__).resolve().parents[1] / "examples/story.mp3"


class Api(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()

    def test_invalid_upload(self):
        for name, data, status in [("a.mp3", b"", 422), ("x.txt", b"x", 415),
                                   ("fake.m4a", SAMPLE.read_bytes(), 415),
                                   ("broken.mp3", b"bad", 415),
                                   ("a.wav", bytes(LIMIT + 1), 413)]:
            response = self.client.post("/v1/evaluate", files={"file": (name, data)})
            self.assertEqual(response.status_code, status, name)
            self.assertEqual(response.json()["Response"]["Status"], "Failed")

    def test_boundary(self):
        check_size(LIMIT)
        with self.assertRaises(Problem):
            check_size(LIMIT + 1)
        with patch("src.api.process", return_value={}) as call:
            response = self.client.post("/v1/evaluate", files={"file": ("a.WAV", bytes(LIMIT))})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(len(call.call_args.args[0]), LIMIT)

    def test_multiple_files(self):
        response = self.client.post("/v1/evaluate", files=[("file", ("x.mp3", b"x"))] * 2)
        self.assertEqual(response.status_code, 422)

    def test_ordered_chunks(self):
        params = dict(SessionId="session", SeqId=1, IsEnd=0, UserVoiceData="YQ==")
        url = "/v1/chunks?view=sdk"
        first = self.client.post(url, json=params).json()
        self.assertEqual(first["Status"], "Evaluating")
        self.assertNotIn("SuggestedScore", first)
        self.assertEqual(self.client.post(url, json=params).status_code, 409)
        params.update(SeqId=2, IsEnd=1, UserVoiceData="Yg==")
        with patch("src.api.process", return_value={"Status": "Finished"}) as call:
            self.assertEqual(self.client.post(url, json=params).json()["Status"], "Finished")
            self.assertEqual(call.call_args.args[0], b"ab")
        self.assertEqual(self.client.post(url, json=params).status_code, 409)
        params.update(SeqId=1, UserVoiceData="!!")
        self.assertEqual(self.client.post(url, json=params).status_code, 422)

    def test_cumulative_limit_and_expiry(self):
        sessions = Sessions()
        c = Chunk(SessionId="s", SeqId=1, IsEnd=0, UserVoiceData="YQ==")
        with patch("src.api.LIMIT", 3):
            sessions.append(c, b"ab")
            c.SeqId = 2
            with self.assertRaises(Problem) as raised:
                sessions.append(c, b"cd")
            self.assertEqual(raised.exception.code, 413)
            self.assertFalse(sessions.items)
        c.SeqId = 1
        sessions.append(c, b"a")
        sessions.items["s"].touched -= 301
        c.SeqId = 2
        with self.assertRaises(Problem):
            sessions.append(c, b"b")

    def test_decode_formats_and_silence(self):
        with tempfile.TemporaryDirectory() as tmp:
            for ext in ("wav", "m4a", "mp3"):
                p = Path(tmp) / ("silent." + ext)
                subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
                                "anullsrc=r=44100:cl=stereo:d=2", str(p)], check=True)
                self.assertGreater(sum(len(b) for b in decode(p)), 30000)
                with self.assertRaisesRegex(Problem, "未检测到"):
                    evaluate(p)

    @unittest.skipUnless(os.getenv("STORY_INTEGRATION"), "set STORY_INTEGRATION=1 for local models")
    def test_real_model_file_vs_php_chunks(self):
        data = SAMPLE.read_bytes()
        file = self.client.post("/v1/evaluate?view=story", files={"file": ("story.MP3", data)})
        self.assertEqual(file.status_code, 200, file.text[:180])
        report = file.json()
        self.assertIn("小兔子", report["Analysis"]["Transcript"])
        self.assertTrue(0 < report["Work"]["score"] <= 100)
        raw = base64.b64encode(data).decode()
        for i, part in enumerate([raw[:40000], raw[40000:]], 1):
            body = dict(SeqId=i, IsEnd=i-1, VoiceFileType=3, VoiceEncodeType=1,
                        UserVoiceData=part, SessionId="php-test", RefText="", WorkMode=0,
                        EvalMode=3, ServerType=1, ScoreCoeff=2.0)
            result = self.client.post("/v1/chunks", json=body).json()["Response"]
            self.assertEqual(result["Status"], "Evaluating" if i == 1 else "Finished")
        for tag in ("PronAccuracy", "PronFluency", "SuggestedScore", "Words"):
            self.assertEqual(result[tag], report["Response"][tag])
