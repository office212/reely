#!/usr/bin/env python3
"""tools/encode.py — the delivery encode: the shares of a budget, the retarget after an overshoot, the targets, and one
small master (2 s of noise at 1080×1920, a script tag) encoded to 1 MB: it fits, keeps its script, and a cover replaces it."""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import encode as E  # noqa: E402

bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print(f"✗ {what}")


# the shares of a budget
p = E.plan(16, 80)
check(p["audioKbps"] == 96 and abs(p["totalKbps"] - 16e6 * 8 / 1000 * E.MARGIN / 80) < 0.2 and p["videoKbps"] == round(p["totalKbps"] - 96, 1)
      and p["videoKbps"] > E.SOFT_KBPS, f"WhatsApp, 80 s: 96 kbit/s of sound, the rest (≈ 1.45 Mbit/s, not soft) to the picture: {p}")
check(E.plan(16, 30)["audioKbps"] == 128, f"a 30 s video gets 128 kbit/s of sound: {E.plan(16, 30)}")
check(E.plan(16, 300)["audioKbps"] == 64, f"a 5 min one 64: {E.plan(16, 300)}")
check(E.plan(500, 10)["videoKbps"] == E.MAX_KBPS, f"a generous budget is capped at {E.MAX_KBPS}: {E.plan(500, 10)}")
check(E.retarget(2000, 17e6, 16) < 2000 * 16 * E.MARGIN / 17, "an overshoot lowers the picture's bitrate by more than the overshoot")
check(E.target_of("WhatsApp") == {"target": "whatsapp", "budgetMB": 16.0} and E.target_of("25 mb")["target"] == "25MB"
      and E.target_of("tiktok")["budgetMB"] is None, "targets: whatsapp, <N>MB, platforms")
try:
    E.target_of("email")
    check(False, "--to email is refused")
except E.Cannot as e:
    check("--to must be" in str(e) and "'email'" in str(e), f"--to email names what to write: {e}")

if not (shutil.which("ffmpeg") and shutil.which("ffprobe")):
    print("✓ encode: pure parts only (no ffmpeg)")
    sys.exit(1 if bad else 0)

with tempfile.TemporaryDirectory() as d:
    d = Path(d)
    meta = d / "meta.txt"
    meta.write_text(";FFMETADATA1\nreely_script=reely-script/1:test\n", encoding="utf-8")
    master = d / "clip.mp4"
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=1080x1920:r=30:d=2,noise=alls=50:allf=t",
                    "-f", "lavfi", "-i", "sine=f=440:d=2", "-i", str(meta), "-map", "0:v", "-map", "1:a", "-map_metadata", "2", "-c:v", "libx264",
                    "-crf", "16", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart+use_metadata_tags", str(master)], check=True)
    check(master.stat().st_size > 1e6, f"the master is over the 1 MB budget ({master.stat().st_size / 1e6:.1f} MB)")
    code, rep = E.run(str(master), "1MB", preset="veryfast", say=lambda s: None)
    out = Path(rep["file"])
    check(code == 0 and rep["fits"] and out.name == "clip.1MB.mp4" and out.stat().st_size <= 1e6, f"two-pass fits 1 MB: {rep}")
    check(rep["mode"] == "two-pass" and rep["script"] and not rep["cover"], f"the script is carried over: {rep}")
    info = json.loads(subprocess.run(["ffprobe", "-v", "error", "-of", "json", "-show_streams", str(out)], capture_output=True, text=True).stdout)
    v = info["streams"][0]
    check((v["codec_name"], v["width"], v["height"], v["pix_fmt"], v.get("profile")) == ("h264", 1080, 1920, "yuv420p", "High"), f"H.264 High 1080×1920 yuv420p: {v}")
    check((d / "encode.latest.json").is_file(), "encode.latest.json beside it")
    code, rep2 = E.run(str(out), "5MB", out=str(d / "again.mp4"), say=lambda s: None)
    check(code == 0 and rep2["mode"].startswith("remux"), f"a file that fits is remuxed, not encoded again: {rep2['mode']}")
    png = d / "cover.png"
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=red:s=540x960", "-frames:v", "1", str(png)], check=True)
    code, rep3 = E.run(str(master), "1MB", out=str(d / "cover.mp4"), preset="veryfast", poster=str(png), say=lambda s: None)
    check(code == 0 and rep3["cover"] and not rep3["script"] and any("cannot hold both" in n for n in rep3["notes"]), f"--poster: a cover instead of the script, said so: {rep3}")
    try:
        E.run(str(master), "1MB", out=str(d / "x.mp4"), poster=str(d / "none.png"), say=lambda s: None)
        check(False, "a missing poster is refused")
    except E.Cannot as e:
        check("no image at" in str(e), f"a missing poster is named: {e}")

print(f"{'✓' if not bad else '✗'} encode: {bad} failures")
sys.exit(1 if bad else 0)
