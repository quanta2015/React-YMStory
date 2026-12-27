import unittest
from dataclasses import replace

from src.recognition import Token
from src.scoring import score


def sample(n=100):
    return [Token("字", i*250, i*250+220, 0.9, 90 + i%2 * 8, -30 + i%2 * 6)
            for i in range(n)]


def evaluate(tokens, coeff=2):
    return score(tokens, "", coeff, "test", {})


class Delivery(unittest.TestCase):
    def test_tail_is_visible_at_equal_mean(self):
        steady = evaluate(sample())
        mixed = evaluate([replace(t, confidence=.45 if i < 10 else .95)
                          for i, t in enumerate(sample())])
        self.assertEqual(steady["Analysis"]["Clarity"]["MeanConfidence"],
                         mixed["Analysis"]["Clarity"]["MeanConfidence"])
        self.assertEqual(mixed["Analysis"]["Clarity"]["LowestDecileMean"], 45)
        self.assertEqual(mixed["Response"]["PronAccuracy"], 67.5)
        self.assertEqual(mixed["Response"]["SuggestedScore"], steady["Response"]["SuggestedScore"])

    def test_contrast_is_relative_and_bounded(self):
        base = evaluate(sample())
        shifted = evaluate([replace(t, pitch=t.pitch+12, level=t.level-10) for t in sample()])
        self.assertEqual(base["Work"], shifted["Work"])
        self.assertEqual(base["Response"]["SuggestedScore"], 75)
        flat = evaluate([replace(t, pitch=89, level=-15) for t in sample()])
        self.assertEqual(flat["Response"]["SuggestedScore"], 0)
        self.assertEqual(flat["Work"]["fylld"], base["Work"]["fylld"])
        extreme = evaluate([replace(t, pitch=t.pitch*3, level=t.level*3) for t in sample()])
        self.assertEqual(extreme["Response"]["SuggestedScore"], 100)

    def test_missing_pitch_and_short_clip(self):
        for tokens in (sample(4), [replace(t, pitch=None) for t in sample()]):
            result = evaluate(tokens)
            self.assertEqual(result["Analysis"]["SuggestedMethod"], "confidence_fallback")
            self.assertEqual(result["Response"]["SuggestedScore"], 90)

    def test_breaks_at_equal_total_silence(self):
        def interrupted(indices, duration=800):
            return evaluate([replace(t, begin=t.begin+delay, end=t.end+delay)
                             for i,t in enumerate(sample())
                             for delay in [duration*sum(k<=i for k in indices)]])
        normal = interrupted([20, 40])
        choppy = interrupted([20, 22])
        self.assertEqual(choppy["Analysis"]["Flow"]["ShortRuns"], 1)
        self.assertLess(choppy["Response"]["PronFluency"], normal["Response"]["PronFluency"])
        self.assertLess(interrupted([20, 40], 2200)["Work"]["score"], normal["Work"]["score"])

    def test_determinism_and_strictness(self):
        a = evaluate(sample(), 1)
        evaluate(sample(204), 4)
        self.assertEqual(a["Work"], evaluate(sample(), 1)["Work"])
        self.assertGreater(a["Work"]["score"], evaluate(sample(), 4)["Work"]["score"])
        self.assertEqual(a["Analysis"]["ScoringVersion"], "story-v2")
