"""sheet.py layout_findings inside a transition that moves the pictures: what the move carries is not a layout finding.

A label that push / slide / match / morph carries (`carried`, set by engine.js) meets the frame's edge, the app strips and
the other picture's captions on purpose, and a match cut shows it small: those are dropped. Its own geometry (two labels
on each other) and everything not carried are still judged.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import sheet  # noqa: E402

ZONES = {"safe": {"x": 40, "y": 200, "w": 1000, "h": 1320}, "right": {"x": 960, "y": 1000}, "frame": {"x": 0, "y": 0, "w": 1080, "h": 1920}}
bad = 0


def check(ok, msg):
    global bad
    if not ok:
        bad += 1
        print("✗", msg)


def L(items, cut=0.5):
    return {"scene": 1, "local": 0.3, "safe": True, "zones": ZONES, "items": items, "cut": cut}


def keys(items, cut=0.5):
    return sorted(k[0] for k, _, _, _ in sheet.layout_findings(L(items, cut), 0.3))


half_out = {"kind": "text", "text": "scene two", "x": 900, "y": 800, "w": 300, "h": 60, "size": 48}
cap = {"kind": "caption", "text": "the words", "x": 300, "y": 1400, "w": 480, "h": 100}
fig = {"kind": "figure", "block": "figure", "x": 320, "y": 1380, "w": 300, "h": 200}

# the same frame, not carried: the label runs out of the frame and the captions cover the figure
check("frame" in keys([dict(half_out)]), "a label out of the frame is a finding when nothing carried it")
check("caption" in keys([dict(cap), dict(fig)]), "captions over a figure are a finding at rest")
# carried by a push: neither
check("frame" not in keys([dict(half_out, carried=True)]), "a label the push carries out of the frame is not a finding")
check("safe" not in keys([dict(half_out, carried=True)]), "…nor in the strips / margins")
check("caption" not in keys([dict(cap, carried=True), dict(fig)]), "the captions travelling with their picture over the other picture's figure: not a finding")
check("caption" not in keys([dict(cap), dict(fig, carried=True)]), "a carried figure under the captions: not a finding")
# a match cut scales the incoming picture down: small type there is the move
small = {"kind": "text", "text": "tiny", "x": 400, "y": 800, "w": 100, "h": 30, "size": 48, "sx": 0.4, "sy": 0.4}
check("small" in keys([dict(small)]), "type a transform shrinks is small at rest")
check("small" not in keys([dict(small, carried=True)]), "type a match cut shrinks on its way in is not")
# its own geometry is still judged: two carried labels on each other
a = {"kind": "text", "text": "one", "x": 400, "y": 800, "w": 200, "h": 60, "size": 48, "carried": True}
b = {"kind": "text", "text": "two", "x": 450, "y": 810, "w": 200, "h": 60, "size": 48, "carried": True}
check("labels" in keys([a, b]), "two carried labels on each other are still a finding")
sys.exit(1 if bad else 0)
