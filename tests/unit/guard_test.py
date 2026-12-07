#!/usr/bin/env python3
"""
guard_test.py — record.py's frame guard (stage 11 of PROGRAM.md), without a browser.

  GUARD_FN        the page-side measure, run by node on made-up frames: mean, lowest and highest luma on every 4th pixel
                  each way, and the NaN marks (exact magenta) counted only when the style is a GPU one
  frame_problems  black and flat frames outside the video's first and last GUARD_EDGE seconds, a NaN mark anywhere
  guard_report    one line per run of frames of one kind, with the scene and the time
  sheet           `reely check`'s sampled frames count the mark as well
  duration_problems  the file's frames, its length, its sound and the bounced soundtrack against the build's length
Plain script: exit code 0 = pass, one ✗ line per failure.
"""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))
import record  # noqa: E402

FAILED = []


def check(ok, what):
    if not ok:
        FAILED.append(what)
        print(f"✗ {what}")


# ── GUARD_FN in node ─────────────────────────────────────────────────────
NODE = """const guard = %s;
const W = 64, H = 48, frame = (f) => { const px = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, c = f(x, y); px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255; } return px; };
const out = {
  black: guard(frame(() => [0, 0, 0]), W, H, false),
  grey: guard(frame(() => [128, 128, 128]), W, H, false),
  ramp: guard(frame((x) => [x * 4, x * 4, x * 4]), W, H, false),
  marked3d: guard(frame((x, y) => (x === 9 && y === 9) || (x === 30 && y === 7) ? [255, 0, 255] : [90, 60, 50]), W, H, true),
  marked2d: guard(frame((x, y) => (x === 9 && y === 9) ? [255, 0, 255] : [90, 60, 50]), W, H, false),
  nearly: guard(frame(() => [254, 0, 255]), W, H, true),
};
console.log(JSON.stringify(out));"""
r = subprocess.run(["node", "-e", NODE % record.GUARD_FN], capture_output=True, text=True)
check(r.returncode == 0, f"GUARD_FN runs in node: {r.stderr.strip()[:300]}")
g = json.loads(r.stdout) if r.returncode == 0 else {}
if g:
    check(g["black"] == [0, 0, 0, 0], f"a black frame measures 0 / 0 / 0 and no mark: {g['black']}")
    check(abs(g["grey"][0] - 128) < 0.01 and g["grey"][1] == g["grey"][2], f"a grey frame is flat at 128: {g['grey']}")
    check(g["ramp"][1] == 0 and g["ramp"][2] == 240, f"a ramp's lowest and highest come from every 4th pixel (0 … 240): {g['ramp']}")
    check(g["marked3d"][3] == 2, f"two magenta pixels are two NaN marks in a GPU style: {g['marked3d']}")
    check(g["marked2d"][3] == 0, f"a 2D style's magenta is a colour, not a mark: {g['marked2d']}")
    check(g["nearly"][3] == 0, f"only exact magenta is the mark (254, 0, 255 is not): {g['nearly']}")

# ── frame_problems ───────────────────────────────────────────────────────
ok = [60.0, 10.0, 200.0, 0]
black, flat, nan = [2.0, 0.0, 9.0, 0], [77.0, 76.0, 79.0, 0], [60.0, 10.0, 255.0, 340]
P = record.frame_problems
check(P([ok] * 10, 100, 24, 20, True) == [], "lit, drawn frames are not broken")
check([p[:2] for p in P([ok, black, ok], 100, 24, 20, False)] == [(101, "black")], "a black frame in the middle is broken")
check([p[:2] for p in P([ok, flat], 200, 24, 20, False)] == [(201, "flat")], "a frame of one flat colour is broken")
check(P([black, flat], 0, 24, 20, False) == [] and P([black, flat], 24 * 20 - 2, 24, 20, False) == [], "black and flat are expected in the first and last 0.6 s")
check([p[:2] for p in P([nan], 0, 24, 20, True)] == [(0, "nan")], "a NaN mark is broken even at the start")
check(P([nan], 100, 24, 20, False) == [], "a 2D style's frame is not judged for marks")
check("340 pixel" in P([nan], 100, 24, 20, True)[0][2], "the line says how many pixels are marked")

# ── guard_report ─────────────────────────────────────────────────────────
bounds = [0, 96, 192, 288]
lines = record.guard_report([(100, "black", "the frame is black"), (101, "black", "the frame is black"), (102, "black", "the frame is black"), (200, "nan", "3 pixel(s)…"), (40, "flat", "flat")], 24, bounds)
check(lines == ["scene 1 · t=1.67s · frame 40: flat", "scene 2 · t=4.17s · frames 100–102: the frame is black", "scene 3 · t=8.33s · frame 200: 3 pixel(s)…"], f"one line per run, in time order, with its scene: {lines}")

# ── sheet.py (reely check) counts the mark on its sampled frames too ─────
import sheet  # noqa: E402
from PIL import Image  # noqa: E402
im = Image.new("RGB", (108, 192), (90, 60, 50))
for x in range(108):
    im.putpixel((x, 100), (200, 180, 170))
check(sheet.frame_finding(im, 5, 20, True) is None, "reely check: a drawn frame of a GPU style passes")
im.putpixel((7, 7), (255, 0, 255))
check("1 pixel(s) whose light is not a number" in (sheet.frame_finding(im, 5, 20, True) or ""), "reely check: one NaN mark is a broken frame")
check(sheet.frame_finding(im, 5, 20, False) is None, "reely check: in a 2D style magenta is a colour")

# ── duration_problems ────────────────────────────────────────────────────
D = record.duration_problems
check(D(288, 24, 288, 12.0, 12.01, 12.0) == [], "a file of the build's length")
check(any("287 frames" in x for x in D(288, 24, 287, 11.96, 11.96, 12.0)), "a frame short: the count says so")
check(any("lasts 12.500" in x for x in D(288, 24, 288, 12.5, 12.0, 12.0)), "a container half a second long: its length says so")
check(any("sound lasts 11.500" in x for x in D(288, 24, 288, 12.0, 11.5, 12.0)), "a sound half a second short")
check(any("bounced soundtrack" in x for x in D(288, 24, 288, 12.0, 12.0, 13.0)), "a soundtrack bounced a second longer than the picture")
check(D(288, 24, 288, 12.03, None, None) == [], "no audio, no bounce: only the picture is judged (within 1.5 frames)")

print("✓ guard_test" if not FAILED else f"✗ guard_test: {len(FAILED)} failure(s)")
sys.exit(1 if FAILED else 0)
