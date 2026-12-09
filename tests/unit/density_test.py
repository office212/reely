"""tools/density.py: sparse and dead scenes, on synthetic layouts (no browser)."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from tools import density  # noqa: E402

STAGE = {"kind": "block", "block": "figure", "x": 120, "y": 540, "w": 840, "h": 790}


def fig(size, cx=540, cy=885):
    return {"kind": "figure", "block": "figure", "x": cx - size / 2, "y": cy - size / 2, "w": size, "h": size}


LABEL = {"kind": "text", "block": "figure", "x": 300, "y": 1180, "w": 480, "h": 80, "text": "a label"}


class Density(unittest.TestCase):
    def test_small_hero_is_sparse(self):
        d = density.frame_density([STAGE, fig(300), LABEL])
        self.assertLess(d["cover"], density.SPARSE)
        self.assertEqual((d["figures"], d["labels"]), (1, 1))

    def test_default_hero_is_not(self):
        self.assertGreater(density.frame_density([STAGE, fig(560), LABEL])["cover"], 0.45)

    def test_no_block_is_not_judged(self):
        self.assertIsNone(density.frame_density([fig(100)]))
        self.assertIsNone(density.frame_density([{"kind": "block", "block": "particles", "x": 0, "y": 0, "w": 100, "h": 100}]))
        self.assertEqual(density.findings({0: [[fig(100)]]}), [])

    def test_title_captions_tracks_do_not_count(self):
        extra = [{"kind": "title", "x": 120, "y": 540, "w": 840, "h": 300}, {"kind": "caption", "x": 120, "y": 900, "w": 840, "h": 300},
                 {"kind": "figure", "track": "moon", "x": 120, "y": 540, "w": 840, "h": 790}]
        self.assertEqual(density.frame_density([STAGE, fig(300)] + extra)["cover"], density.frame_density([STAGE, fig(300)])["cover"])

    def test_fullest_frame_counts(self):
        d = density.scene_density([[STAGE], [STAGE, fig(560)], [STAGE, fig(560), LABEL]])
        self.assertEqual(d["labels"], 1)

    def test_finding_names_scene_and_fix(self):
        f = density.findings({3: [[STAGE, fig(300)]], 4: [[STAGE, fig(560), LABEL]]})
        self.assertEqual(len(f), 1)
        self.assertEqual((f[0]["scene"], f[0]["kind"], f[0]["level"]), (4, "sparse", "warning"))
        self.assertIn("scene 4", f[0]["message"])
        self.assertIn("`size`", f[0]["message"])
        self.assertNotIn("\n", f[0]["message"])

    def test_dead_spans(self):
        slices = [(0, 1), (1, 2), (2, 3), (3, 4.5), (4.5, 6)]
        self.assertEqual(density.dead_spans([2, 0.01, 0.02, 0.05, 3], slices), [(1, 4.5)])
        self.assertEqual(density.dead_spans([2, 0.01, 0.02, 1, 0.01], slices), [])  # two seconds exactly is not "more than"
        self.assertEqual(density.dead_spans([0, 0, 0, 0, 0], slices), [(0, 6)])

    def test_dead_finding_only_in_block_scenes(self):
        runs = [{"from": 0, "to": 3, "mad": 0.01}, {"from": 3, "to": 6, "mad": 0.02}]
        cost = {"scenes": [{"scene": 1, "runs": runs}, {"scene": 2, "runs": runs}]}
        f = density.findings({0: [[STAGE, fig(560), LABEL]], 1: [[fig(100)]]}, cost)
        self.assertEqual([(x["scene"], x["kind"]) for x in f], [(1, "dead")])
        self.assertIn("ambient", f[0]["message"])
        self.assertEqual(density.findings({0: [[STAGE, fig(560), LABEL]]}, {"skipped": "x"}), [])


if __name__ == "__main__":
    unittest.main()
