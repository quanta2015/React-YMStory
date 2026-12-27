import unittest

from src.audio import Problem
from src.recognition import Token
from src.scoring import score, validate, work_scores


def evaluate(text, ref="", coeff=2, pause=0, confidence=0.9):
    tokens = []
    for i, ch in enumerate(text):
        start = i * 250 + (pause if i > 1 else 0)
        tokens.append(Token(ch, start, start + 220, confidence))
    return score(tokens, validate(ref, coeff, ""), coeff, "test", {})


class Scoring(unittest.TestCase):
    def test_free_speech(self):
        result = evaluate("一只小兔")
        r = result["Response"]
        self.assertEqual(r["PronCompletion"], -1)
        self.assertEqual(r["SuggestedScore"], r["PronAccuracy"])
        self.assertEqual(result["Work"], dict(fyjzd=45, fylld=30, yydc=18, score=93))
        self.assertEqual(r["Words"][1]["MemBeginTime"], 250)
        self.assertEqual(r["Words"][0]["PhoneInfos"], [])

    def test_guided(self):
        r = evaluate("他来", "它，来了！")["Response"]
        self.assertAlmostEqual(r["PronCompletion"], 2 / 3, places=5)
        self.assertEqual(r["PronAccuracy"], 90)
        self.assertEqual(r["SuggestedScore"], 80)
        self.assertEqual([w["MatchTag"] for w in r["Words"]], [0, 0, 2])
        self.assertEqual(r["Words"][-1]["MemBeginTime"], -1)
        self.assertEqual(evaluate("小兔", "小鹿")["Response"]["Words"][1]["MatchTag"], 3)
        self.assertEqual(evaluate("小白兔", "小兔")["Response"]["Words"][1]["MatchTag"], 1)
        self.assertEqual(evaluate("山", "花")["Response"]["PronAccuracy"], -1)

    def test_pause(self):
        fast = evaluate("森林故事")["Response"]
        slow = evaluate("森林故事", pause=2200)["Response"]
        self.assertLess(slow["PronFluency"], fast["PronFluency"])
        self.assertEqual(len(slow["SentenceInfoSet"]), 2)
        self.assertEqual(slow["Words"][2]["MemBeginTime"], 2700)

    def test_no_random_floor(self):
        self.assertEqual(evaluate("故事", confidence=.2)["Work"]["score"], 44)
        self.assertLess(evaluate("故事", coeff=4)["Work"]["score"],
                        evaluate("故事", coeff=1)["Work"]["score"])
        with self.assertRaises(ValueError):
            work_scores({"Status": "Evaluating"})

    def test_php_rounding(self):
        w = work_scores(dict(Status="Finished", PronAccuracy=89.49, PronFluency=.858,
                             SuggestedScore=89.49))
        self.assertEqual(w, dict(fyjzd=44.75, fylld=25.74, yydc=17.9, score=88.39))

    def test_invalid(self):
        for ref, coeff in [("hello", 2), ("", 0), ("", 4.1), ("", float("nan")), ("...", 2)]:
            with self.assertRaises(Problem):
                validate(ref, coeff, "")
