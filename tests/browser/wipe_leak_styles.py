"""The wipe leak in EVERY 2D style: tests/browser/wipe_leak.py's two-card fixture under each style's own transition — the
outgoing scene stays whole until the wipe begins, and the incoming one never shows and then hides again — and every
transition type (the engine's and the kit's) on the pixel style. Slow only because it is 27 builds:
`reely selftest --slow wipe_leak`."""
import importlib.util
from pathlib import Path

SLOW = True
GPU = {"realistic", "three3d", "space"}  # seconds per frame on a CPU


def run(h):
    spec = importlib.util.spec_from_file_location("wipe_leak_helpers", Path(__file__).with_name("wipe_leak.py"))
    w = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(w)
    for style in [s for s in h.builder.style_names() if s not in GPU]:
        w.check_cut(h, style)
    for kind in w.TYPES:
        w.check_cut(h, "pixel", kind)
