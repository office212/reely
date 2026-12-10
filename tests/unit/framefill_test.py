"""tools/framefill.py: the frame fill on synthetic layouts and pictures (no browser), and the judge's `fill` measure."""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from tools import framefill as F  # noqa: E402
from tools import judge  # noqa: E402

ZONES = {"title": {"x": 90, "y": 215, "w": 900, "h": 285}, "captions": {"x": 90, "y": 1340, "w": 900, "h": 175},
         "safe": {"x": 40, "y": 200, "w": 1000, "h": 1320}}
BAND = F.band_of(ZONES)


def fig(size, cx=540, cy=900):
    return {"kind": "figure", "block": "figure", "x": cx - size / 2, "y": cy - size / 2, "w": size, "h": size}


def label(cx=540, y=1250, w=480):
    return {"kind": "text", "block": "figure", "x": cx - w / 2, "y": y, "w": w, "h": 80}


class Band(unittest.TestCase):
    def test_band_is_between_the_title_and_the_chip(self):
        self.assertEqual(BAND, (40, 500, 1040, 1515 - F.CHIP))


class Fill(unittest.TestCase):
    def test_a_large_centred_hero_fills(self):
        f = F.frame_fill([fig(560), label()], BAND)
        self.assertGreater(f["span"], 0.7)
        self.assertAlmostEqual(f["hcentre"], 0.5, delta=0.02)
        self.assertGreater(f["fill"], 0.85)

    def test_a_small_hero_fills_less(self):
        self.assertLess(F.frame_fill([fig(220)], BAND)["fill"], F.frame_fill([fig(560), label()], BAND)["fill"] - 0.2)

    def test_hugging_the_left_costs_balance(self):
        left = F.frame_fill([fig(480, cx=290), label(cx=290, w=440)], BAND)
        mid = F.frame_fill([fig(480), label(w=440)], BAND)
        self.assertLess(left["hcentre"], 0.3)
        self.assertLess(left["fill"], mid["fill"])
        self.assertIn("side", F.weakest(left))

    def test_the_title_captions_and_hud_are_not_content(self):
        items = [{"kind": "title", "x": 90, "y": 215, "w": 900, "h": 280}, {"kind": "caption", "x": 200, "y": 1400, "w": 680, "h": 110},
                 dict(fig(500), layer="hud", track="moon"), dict(fig(500), block="particles")]
        f = F.frame_fill(items, BAND)
        self.assertEqual((f["span"], f["cover"], f["centre"]), (0.0, 0.0, None))

    def test_ink_reads_the_pictures_lower_half(self):
        luma = np.full((480, 270), 20.0)
        rng = np.random.default_rng(1)
        luma[125:230] += rng.uniform(0, 80, (105, 270))  # a busy upper half of the band (y 500 … 920)
        top = F.frame_fill([fig(400)], BAND, luma, 4)
        self.assertGreater(top["ink"], 0.3)
        self.assertLess(top["low"], 0.05)
        luma[230:360] += rng.uniform(0, 80, (130, 270))  # and its lower half
        both = F.frame_fill([fig(400)], BAND, luma, 4)
        self.assertGreater(both["low"], 0.8)
        self.assertGreater(both["fill"], top["fill"])

    def test_summary_is_the_mean_of_measured_scenes(self):
        a, b = F.frame_fill([fig(560), label()], BAND), F.frame_fill([fig(200)], BAND)
        s = F.summary([a, None, b])
        self.assertAlmostEqual(s["fill"], round((a["fill"] + b["fill"]) / 2, 3), places=3)
        self.assertIsNone(F.summary([None])["fill"])


class JudgeMeasure(unittest.TestCase):
    CFG = dict(judge.DEFAULTS["fill"])

    def rep(self, *scenes):
        return {"scenes": list(scenes), "video": F.summary(list(scenes))}

    def test_graded_between_zero_and_full(self):
        good = F.frame_fill([fig(560), label()], BAND)
        good["t"] = 1.0
        m = judge.m_fill(self.rep(good), self.CFG, [0.0, 5.0])
        self.assertTrue(m["pass"])
        self.assertFalse(m["required"])
        self.assertGreater(m["credit"], 0.8)
        poor = dict(F.frame_fill([fig(160, cx=200)], BAND), t=2.0)
        m2 = judge.m_fill(self.rep(poor), self.CFG, [0.0, 5.0])
        self.assertFalse(m2["pass"])
        self.assertLess(m2["credit"], m["credit"])
        self.assertEqual(m2["where"][0]["scene"], 1)

    def test_not_measured_is_not_judged(self):
        self.assertIsNone(judge.m_fill(None, self.CFG, [0, 1])["pass"])
        self.assertIsNone(judge.m_fill({"skip": "n/a — realistic"}, self.CFG, [0, 1])["pass"])
        self.assertIsNone(judge.m_fill(self.rep(None), self.CFG, [0, 1])["pass"])

    def test_the_bar_names_it(self):
        bar = judge.load_bar()
        self.assertIn("fill", bar["measures"])
        self.assertFalse(bar["measures"]["fill"]["required"])


if __name__ == "__main__":
    unittest.main()
