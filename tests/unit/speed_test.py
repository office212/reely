#!/usr/bin/env python3
"""
speed_test.py — stage 12 of PROGRAM.md, the judge's side, without a browser.

  record_status  a full record of exactly this build (render.latest.json: not a proxy, the page's sha1, its file) is
                 used by `reely judge` instead of rendering a proxy; another build's record, a proxy's report or a
                 missing file is not
  file_motion    a full-size file is measured at the proxy's size: the same YDIF as its 540×960 copy, within the codec's
                 rounding, so a record and its proxy are judged alike
Plain script: exit code 0 = pass, one ✗ line per failure.
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))
from tools import judge  # noqa: E402

FAILED = []


def check(ok, what):
    if not ok:
        FAILED.append(what)
        print(f"✗ {what}")


tmp = Path(tempfile.mkdtemp(prefix="reely-speed-"))
out = tmp / "clip"
out.mkdir()
html = out / "index.html"
html.write_text("<html>build one</html>", encoding="utf-8")
mp4 = out / "clip.mp4"


def report(**over):
    rep = {"proxy": False, "page": judge.sha1(html), "file": str(mp4)}
    rep.update(over)
    (out / "render.latest.json").write_text(json.dumps(rep), encoding="utf-8")


# ── record_status ────────────────────────────────────────────────────────
report()
check(judge.record_status(html) == (mp4, False), "no file yet: the record is not used")
# a 2 s clip: 1 s of a moving ramp, 1 s still, 1080×1920 (and its 540×960 copy for the comparison below)
src = "geq=lum='mod(X+N*8\\,256)':cb=128:cr=128"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"nullsrc=s=1080x1920:r=24:d=1,{src},format=yuv420p",
                "-f", "lavfi", "-i", "color=c=gray:s=1080x1920:r=24:d=1", "-filter_complex", "[0:v][1:v]concat=n=2:v=1[v]", "-map", "[v]",
                "-c:v", "libx264", "-crf", "18", "-g", "240", str(mp4)], check=True)
check(judge.record_status(html) == (mp4, True), "a record of exactly this build is used")
report(proxy=True)
check(judge.record_status(html)[1] is False, "a proxy's report is not a record")
report(page="0" * 40)
check(judge.record_status(html)[1] is False, "a record of another build is not used")
report()
html.write_text("<html>build two</html>", encoding="utf-8")
check(judge.record_status(html)[1] is False, "after a rebuild the old record is stale")

# ── file_motion at the proxy's size ─────────────────────────────────────
small = out / "small.mp4"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(mp4), "-vf", "scale=540:960:flags=area", "-c:v", "libx264", "-crf", "18", "-g", "240", str(small)], check=True)
big_d, _, n_big, size_big, _ = judge.file_motion(mp4)
small_d, _, n_small, size_small, _ = judge.file_motion(small)
check(size_big == (1080, 1920) and size_small == (540, 960), f"the file's own size is reported: {size_big}, {size_small}")
check(n_big == n_small == 48, f"48 frames each: {n_big}, {n_small}")
moving = [k for k in range(2, 23)]
still = [k for k in range(26, 47)]
mean = lambda d, ks: sum(d[k] for k in ks if k in d) / max(1, sum(1 for k in ks if k in d))  # noqa: E731
check(abs(mean(big_d, moving) - mean(small_d, moving)) < 0.25 * max(1.0, mean(small_d, moving)),
      f"the moving second measures alike at full size and at the proxy's: {mean(big_d, moving):.2f} vs {mean(small_d, moving):.2f}")
check(mean(big_d, still) < 0.15 and mean(small_d, still) < 0.15, f"the still second is still in both: {mean(big_d, still):.3f}, {mean(small_d, still):.3f}")

print("✓ speed_test" if not FAILED else f"✗ speed_test: {len(FAILED)} failure(s)")
sys.exit(1 if FAILED else 0)
