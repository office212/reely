#!/usr/bin/env python3
"""
loopqa_test.py — the pure measurements of tools/loopqa.py on arrays made here: the mean difference, the frame pairs
(spread, never the wrap), the median step (a still stretch is not motion), the step rule (continuous wrap vs hard cut)
and the audio seam (a sine that closes; one cut mid-cycle clicks; a fade at the end is a level gap).

Run: python3 tests/unit/loopqa_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import loopqa  # noqa: E402

FAILS = []


def check(ok, what):
    if not ok:
        FAILS.append(what)
        print(f"✗ {what}")


# mad
a = np.zeros((4, 4, 4), np.uint8)
b = a.copy()
b[..., :3] = 10
b[..., 3] = 255  # alpha is not judged
check(loopqa.mad(a, a) == 0.0, "mad: a frame against itself is 0")
check(abs(loopqa.mad(a, b) - 10.0) < 1e-9, f"mad: 10 levels on every channel is 10, got {loopqa.mad(a, b)}")
check(abs(loopqa.mad(b, a) - 10.0) < 1e-9, "mad: no uint8 wrap-around the other way")

# pair_frames
p = loopqa.pair_frames(144, 48)
check(len(p) == 48 and p[0] == 0 and p[-1] == 142, f"pair_frames: 48 pairs from 0 to the last-but-one, got {len(p)} {p[:2]}…{p[-1:]}")
check(all(k + 1 < 144 for k in p), "pair_frames: never the wrap (143 → 0)")
check(loopqa.pair_frames(5, 48) == [0, 1, 2, 3], f"pair_frames: a short video gives every pair, got {loopqa.pair_frames(5, 48)}")
check(loopqa.pair_frames(1, 48) == [], "pair_frames: one frame, no pairs")

# median_step
check(loopqa.median_step([0, 0, 1, 2, 3]) == 2, "median_step: zeros (a still stretch) are left out")
check(loopqa.median_step([1, 2, 3, 4]) == 2.5, "median_step: an even count averages the middle two")
check(loopqa.median_step([0, 0]) == 0.0, "median_step: nothing moves → 0")

# judge_step
ok, limit, rule = loopqa.judge_step(1.4, 1.0, [], False)
check(ok and limit == 1.5 and "median" in rule, f"judge_step: 1.4 under 1.5 × 1.0 passes ({ok}, {limit}, {rule})")
check(not loopqa.judge_step(1.6, 1.0, [], False)[0], "judge_step: 1.6 over 1.5 × 1.0 fails")
ok, limit, rule = loopqa.judge_step(30, 1.0, [20, 35], True)
check(ok and limit == 35 and "cut" in rule, "judge_step: a hard-cut wrap is held to the largest other cut")
check(not loopqa.judge_step(40, 1.0, [20, 35], True)[0], "judge_step: a hard-cut wrap above every other cut fails")
check(loopqa.judge_step(0.3, 0.0, [], False)[0] and not loopqa.judge_step(0.6, 0.0, [], False)[0], "judge_step: a still video allows no visible step")
ok, limit, rule = loopqa.judge_step(1.2, 0.1, [2.0], False)
check(ok and limit == 2.0 and "cut" in rule, f"judge_step: a wrap that is a transition from the last scene may step like the other cuts ({ok}, {limit}, {rule})")
ok, limit, rule = loopqa.judge_step(1.2, 0.1, [], False, [0.2, 1.5])
check(ok and limit == 1.5 and "beat" in rule, f"judge_step: what jumps on the beat may jump at the wrap ({ok}, {limit}, {rule})")
check(not loopqa.judge_step(1.6, 0.1, [0.5], False, [1.5])[0], "judge_step: a wrap above the median, the cuts and the beats fails")

# audio_seam
sr, D = 48000, 2.0
t = np.arange(int(sr * D) + sr // 10) / sr
closes = np.sin(2 * np.pi * 220 * t)[:, None] * 0.3  # 440 whole cycles in 2 s
r = loopqa.audio_seam(closes, sr, D)
check(r["ok"] and r["level_gap"] < 0.5, f"audio_seam: a sine with whole cycles closes, got {r}")
clicks = np.sin(2 * np.pi * 223.3 * t)[:, None] * 0.3  # ends mid-cycle
check(not loopqa.audio_seam(clicks, sr, D)["ok"], "audio_seam: a sine cut mid-cycle clicks")
fade = closes.copy()
n = int(sr * D)
fade[n - sr // 5:n] *= np.linspace(1, 0.01, sr // 5)[:, None]
check(loopqa.audio_seam(fade, sr, D)["level_gap"] > loopqa.LEVEL_DB, "audio_seam: a fade at the end is a level gap above 6 dB")
check(loopqa.audio_seam(closes[:, 0], sr, D)["ok"], "audio_seam: mono samples work")
try:
    loopqa.audio_seam(closes[:1000], sr, D)
    check(False, "audio_seam: a bounce shorter than the video raises")
except ValueError as e:
    check("shorter than the video" in str(e), f"audio_seam: says the bounce is short, got {e}")

# judge_step: a nearly still video gets the floor; a designed seam (strict) is not let off by another cut's jump
ok, lim, _ = loopqa.judge_step(0.2, 0.04, [], False)
check(ok and lim == loopqa.STEP_FLOOR, f"judge_step: a nearly still video's limit is the floor, got {lim}")
ok, lim, _ = loopqa.judge_step(3.0, 1.0, [5.0], False)
check(ok and lim == 5.0, "judge_step: an undesigned seam may jump like another cut")
ok, lim, _ = loopqa.judge_step(3.0, 1.0, [5.0], False, strict=True)
check(not ok and abs(lim - 1.5) < 1e-9, f"judge_step: strict, the wrap is a normal frame step, got {ok} {lim}")

# ycc / colour_step / judge_colour
grey = np.full((2, 2, 4), 128, np.uint8)
y = loopqa.ycc(grey)
check(abs(y[0] - 128) < 1e-6 and abs(y[1] - 128) < 1e-6 and abs(y[2] - 128) < 1e-6, f"ycc: grey is (128, 128, 128), got {y}")
red = grey.copy()
red[..., 0] = 255
dl, dc = loopqa.colour_step(loopqa.ycc(grey), loopqa.ycc(red))
check(dl > 30 and dc > 50, f"colour_step: grey → red moves luma and chroma, got {dl:.1f} {dc:.1f}")
steps = [(0.2, 0.1)] * 20
ok, lims, _ = loopqa.judge_colour((0.5, 0.3), steps)
check(ok and lims[0] == loopqa.COLOUR_FLOOR, f"judge_colour: a small change passes under the floor, got {lims}")
check(not loopqa.judge_colour((dl, dc), steps)[0], "judge_colour: a jump to red at the wrap fails")
check(loopqa.judge_colour((dl, dc), steps, [(60, 90)])[0], "judge_colour: unless another cut jumps as far…")
check(not loopqa.judge_colour((dl, dc), steps, [(60, 90)], strict=True)[0], "judge_colour: …and the seam is not a designed one")

# beat_check: 8 s at 120 BPM is 16 beats, 4 bars; 8.2 s is off the grid
b = loopqa.beat_check(8.0, 0.5, 2.0)
check(b["beat_ok"] and b["bar_ok"] and b["bars"] == 4, f"beat_check: 8 s at 120 is 4 bars, got {b}")
b = loopqa.beat_check(9.0, 0.5, 2.0)
check(b["beat_ok"] and not b["bar_ok"], f"beat_check: 9 s is whole beats, not whole bars, got {b}")
b = loopqa.beat_check(8.2, 0.5, 2.0)
check(not b["beat_ok"] and abs(b["off"] - 0.2) < 1e-6, f"beat_check: 8.2 s is 0.2 s off the beat, got {b}")

# voice_room: the room after the last word and before the first
check(loopqa.voice_room([{"t0": 0.4, "t1": 2.0}, {"t0": 3.0, "t1": 9.5}], 10.0) == (0.5, 0.4), "voice_room: 0.5 s at the tail, 0.4 s at the head")
check(loopqa.voice_room([], 10.0) == (None, None), "voice_room: no words, nothing to judge")

# fix_fit / fix_seam / fixes_for
src = "//@title X\n//@music mood=calm key=C tempo=90\n//@loop on\n(function () {\n  Reel.video({\n    scenes: [{}],\n  });\n})();\n"
out, why = loopqa.fix_fit(src)
check(out and "//@music mood=calm key=C tempo=90 fit=on" in out, f"fix_fit: adds fit=on, got {why}")
check(loopqa.fix_fit(out)[0] is None, "fix_fit: twice is a no-op")
check(loopqa.fix_fit(src.replace("tempo=90", "file=a.mp3"))[0] is None, "fix_fit: a music file cannot be fitted")
out, why = loopqa.fix_seam(src)
check(out and "    loop: { seam: 'auto' },\n    scenes: [{}]" in out, f"fix_seam: loop: {{ seam: 'auto' }} beside scenes, got {why} {out!r}")
check(loopqa.fix_seam(out)[0] is None, "fix_seam: a video with a seam is left alone")
r = {"beat": {"beat_ok": True, "bar_ok": False}, "step": {"ok": False}, "designed": False, "warnings": ["the joint has dead air"], "errors": []}
check(loopqa.fixes_for(r) == ["fit", "seam", "narrate"], f"fixes_for: fit, seam, narrate, got {loopqa.fixes_for(r)}")
check(loopqa.fixes_for({"beat": {"beat_ok": True, "bar_ok": True}, "errors": [], "warnings": []}) == [], "fixes_for: a clean report needs nothing")

if FAILS:
    sys.exit(1)
print("✓ loopqa: mad, pair_frames, median_step, judge_step, audio_seam, colour, beat_check, voice_room, --fix")
