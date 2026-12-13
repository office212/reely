#!/usr/bin/env python3
"""
scene_gop_test.py — the whole-scene GOP of a style whose look is a still grain (record.SCENE_GOP_STYLES: woodcut).

  the settings   every other style keeps x264's -g at 4 s (the arguments every segment had: byte for byte the same
                 files); woodcut's segments are one GOP long (-g 60 s, the longest scene); _cost knows the same — one key
                 frame a woodcut scene, ceil(d / 4) for the rest — and its estimate of a grain-heavy scene drops with it
  the encode     a 9 s scene of still grain under a gliding shape, encoded with record.x264_args both ways: the 4 s GOP
                 makes 3 key frames, the scene GOP 1, and the file is at least a tenth smaller

Run: python3 tests/unit/scene_gop_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import math
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import record  # noqa: E402
from tools import _cost as C  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")


def keys_and_size(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "packet=flags,size", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True, check=True).stdout.split()
    rows = [r.split(",") for r in out if r]
    return sum(1 for size, flags in rows if "K" in flags), sum(int(size) for size, _ in rows)


def main():
    # ── the settings ──
    check(record.SCENE_GOP_STYLES == C.SCENE_GOP_STYLES == frozenset({"woodcut"}), f"the same styles in record.py and _cost: {record.SCENE_GOP_STYLES} / {C.SCENE_GOP_STYLES}")
    for style in (None, "flat", "neon", "noir", "riso", "genome:zuba"):
        check(record.gop_frames(24, style) == 96, f"{style}: the 4 s GOP — {record.gop_frames(24, style)}")
        check(C.gop_seconds({"style": style}) == 4.0, f"{style}: _cost's GOP is 4 s")
    check(record.gop_frames(24, "woodcut") == 24 * 60, f"woodcut: one GOP a scene (60 s) — {record.gop_frames(24, 'woodcut')}")
    check(math.isinf(C.gop_seconds({"style": "woodcut"})), "woodcut: _cost's GOP is the whole scene")
    a = record.x264_args(24, 18, "medium")
    check(a[a.index("-g") + 1] == "96" and a == record.x264_args(24, 18, "medium", 96), f"the default arguments are the ones every segment had: -g {a[a.index('-g') + 1]}")
    check(record.x264_args(24, 18, "medium", 1440)[a.index("-g") + 1] == "1440", "a GOP given is the -g")
    for d, n in ((3, 1), (9, 1), (60, 1)):
        check(C.key_frames(d, C.gop_seconds({"style": "woodcut"})) == n, f"woodcut: {d} s → {n} key frame")
    check(C.key_frames(9) == 3, "any other style: 9 s → 3 key frames")
    pairs, first, typical = [(30000, 600000)] * 6, 850000, 840000  # a grain-heavy scene: dear key frames, cheap motion
    k4, kscene = C.scene_kbps(pairs, first, typical, 9.0), C.scene_kbps(pairs, first, typical, 9.0, gop=math.inf)
    check(kscene < k4 * 0.9, f"_cost: the scene GOP saves the key frames it leaves out — {kscene:.0f} vs {k4:.0f} kbit/s")

    # ── the encode ──
    import numpy as np
    w, h = 270, 480
    grain = np.random.default_rng(3).normal(0, 22, (h, w, 1))
    ground = (np.array([214, 200, 170], np.float32) + grain).clip(0, 255)

    def frame(k):
        f = ground.copy()
        x = int(20 + 160 * k / 216)
        f[180:300, x:x + 90] = (40, 32, 26)
        return f.astype(np.uint8)

    with tempfile.TemporaryDirectory() as tmp:
        got = {}
        for gop in (None, record.gop_frames(24, "woodcut")):
            out = Path(tmp) / f"g{gop}.mp4"
            enc = subprocess.Popen(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}",
                                    "-framerate", "24", "-i", "-", *record.x264_args(24, 18, "medium", gop), str(out)], stdin=subprocess.PIPE)
            for k in range(216):
                enc.stdin.write(frame(k).tobytes())
            enc.stdin.close()
            check(enc.wait() == 0, f"ffmpeg could not encode the GOP {gop} clip")
            got[gop] = keys_and_size(out)
        (k4, s4), (ks, ss) = got[None], got[record.gop_frames(24, "woodcut")]
        check(k4 == 3 and ks == 1, f"key frames in 9 s: 4 s GOP {k4} (want 3), scene GOP {ks} (want 1)")
        check(ss < s4 * 0.9, f"the scene GOP is at least a tenth smaller on still grain — {ss} vs {s4} bytes")
    print(f"scene_gop_test: {'all passed' if not FAILS else f'{len(FAILS)} failed'}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
