import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from src.api import app
from src.recognition import models


class Runtime(unittest.TestCase):
    def test_cold_service_does_not_claim_readiness(self):
        with patch.dict(os.environ, STORY_WARMUP="0"), TestClient(app) as client:
            self.assertEqual(client.get("/readyz").status_code, 503)

    def test_failed_inference_prevents_startup(self):
        with patch.dict(os.environ, STORY_WARMUP="1"), patch(
                "src.api.evaluate", return_value={"Response": {"Status": "Failed"}}):
            with self.assertRaises(RuntimeError), TestClient(app):
                pass

    @unittest.skipUnless(os.getenv("STORY_INTEGRATION"), "requires local weights")
    def test_real_warmup_reuses_mapped_weights(self):
        import torch
        pointers = set()
        original = torch.load

        def observe(*args, **kwargs):
            state = original(*args, **kwargs)
            if kwargs.get("mmap"):
                pointers.update(v.data_ptr() for v in state.values())
            return state

        models.cache_clear()
        with patch.object(torch, "load", observe), patch.dict(os.environ, STORY_WARMUP="1"):
            with TestClient(app) as client:
                self.assertEqual(client.get("/readyz").status_code, 200)
                for engine in models():
                    largest = max(engine.model.parameters(), key=lambda p: p.numel())
                    self.assertIn(largest.data_ptr(), pointers)
                self.assertEqual(models.cache_info().misses, 1)
