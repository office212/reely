#!/usr/bin/env python3
"""
judge_file_test.py — which file `reely judge` measures, and that the bar reads a full-size file as it reads the proxy.

  choose_file    nothing of this build → render the proxy; a proxy of this build → the proxy; a full record of this build
                 (render.latest.json names its page and file) → the record, even beside a fresh proxy; a report written
                 before the record named its page → not this build; a delivery `reely encode` made from the current
                 master (encode.latest.json's masterSha1) → the delivery; the master recorded again → back to the record;
                 --source proxy | record | delivery keeps to that one, and says what is missing
  measured cost  a full-size file's packets stand in for the estimate: "measured" in the line, its kbit/s the value; a
                 boil the page found still fails; a delivery over its budget fails; a master over a size budget fails as
                 its projection would (the same verdict as on the proxy)
  the scale      the same moving picture recorded at 1080×1920 (crf 18, medium: the master) and at 540×960 (crf 26,
                 veryfast: the proxy) reads alike through file_motion — the motion the bar's thresholds were set on

Run: python3 tests/unit/judge_file_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import judge as J  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")


def sha1(p):
    return hashlib.sha1(Path(p).read_bytes()).hexdigest()


def write(p, obj):
    Path(p).write_text(json.dumps(obj), encoding="utf-8")


def files(tmp):
    d = Path(tmp) / "x"
    d.mkdir()
    html = d / "index.html"
    html.write_text("<!doctype html><title>x</title>", encoding="utf-8")
    proxy, full, dest = d / "x.proxy.mp4", d / "x.mp4", d / "x.whatsapp.mp4"
    for f, b in ((proxy, b"proxy"), (full, b"master one"), (dest, b"delivery")):
        f.write_bytes(b)
    return d, html, proxy, full, dest


def main():
    # ── which file ──
    with tempfile.TemporaryDirectory() as tmp:
        d, html, proxy, full, dest = files(tmp)
        page = sha1(html)
        mp4, kind, why = J.choose_file(html)
        check(kind is None and mp4 == proxy and "missing" not in why or kind is None, f"nothing of this build: the proxy is to be rendered ({kind}, {why})")
        write(d / "proxy.latest.json", {"proxy": True, "page": page, "file": str(proxy)})
        check(J.choose_file(html)[1] == "proxy", "a proxy of this build is judged")
        write(d / "render.latest.json", {"video": "x", "seconds": 1.0})  # what record.py wrote for a full record before it named its page
        check(J.choose_file(html)[1] == "proxy", "an old render report (no page) is not this build")
        write(d / "render.latest.json", {"proxy": False, "page": page, "file": str(full)})
        check(J.choose_file(html)[1] == "record", "a full record of this build wins over the proxy")
        write(d / "render.latest.json", {"proxy": False, "page": "0" * 40, "file": str(full)})
        check(J.choose_file(html)[1] == "proxy", "a full record of another build is not judged")
        write(d / "render.latest.json", {"proxy": False, "page": page, "file": str(full)})
        write(d / "encode.latest.json", {"master": str(full), "file": str(dest), "masterSha1": sha1(full)})
        got = J.choose_file(html)
        check(got[1] == "delivery" and got[0] == dest, f"the delivery of the current master is judged: {got}")
        check(J.choose_file(html, "record")[1] == "record" and J.choose_file(html, "proxy")[1] == "proxy", "--source record / proxy keep to that file")
        write(d / "encode.latest.json", {"master": str(full), "file": str(dest)})  # an encode report of before: no sha1 to hold the master to
        check(J.choose_file(html)[1] == "record", "a delivery without its master's sha1 is not trusted")
        write(d / "encode.latest.json", {"master": str(full), "file": str(dest), "masterSha1": sha1(full)})
        full.write_bytes(b"master two")  # recorded again: the delivery is of the old master
        check(J.choose_file(html)[1] == "record", "the master recorded again: the old delivery is not judged")
        try:
            J.choose_file(html, "delivery")
            check(False, "--source delivery without a delivery of this master must fail")
        except J.JudgeError as e:
            check("reely encode" in str(e), f"--source delivery says what to run: {e}")
        (d / "render.latest.json").unlink()
        try:
            J.choose_file(html, "record")
            check(False, "--source record without a record must fail")
        except J.JudgeError as e:
            check("reely render" in str(e), f"--source record says what to run: {e}")

    # ── the cost of a full-size file ──
    cfg = J.load_bar()["measures"]["cost"]
    starts = [0.0, 3.0, 6.0]
    est = {"sizeMB": 9.0, "squeeze": 0.56, "videoKbps": 9000.0, "budget": {"budgetMB": 16, "declared": False, "target": "shorts", "capKbps": 12000.0},
           "findings": [{"level": "warning", "kind": "motion", "scene": 2, "message": "the picture changes by 9.9 levels …"}]}
    filerep = {"sizeMB": 4.0, "videoKbps": 5100.0, "totalKbps": 5300.0, "squeeze": 0.25, "deliverable": False, "findings": [],
               "scenes": [{"scene": 1, "kbps": 4000.0}, {"scene": 2, "kbps": 6200.0}], "budget": est["budget"]}
    m = J.m_cost(est, starts, cfg, filerep)
    check(m["pass"] is True and m["value"] == 5100.0 and "measured 4.0 MB" in m["text"], f"cost: the file's packets stand in for the estimate — {m['value']} · {m['text']}")
    boil = dict(est, findings=[{"level": "warning", "kind": "texture", "scene": 2, "message": "texture boils: 6× the bitrate …"}])
    m = J.m_cost(boil, starts, cfg, filerep)
    check(m["pass"] is False and m["findings"][0].get("fix") == {"type": "texture", "scene": 2}, "cost: a boil the page found still fails on a measured file")
    wa = {"budgetMB": 16, "declared": True, "target": "whatsapp", "capKbps": None}
    over = dict(filerep, sizeMB=20.0, squeeze=1.25, deliverable=True, budget=wa,
                findings=[{"level": "error", "kind": "size", "scene": None, "t": None, "message": "the deliverable is 20.0 MB — over //@deliver whatsapp"}])
    check(J.m_cost(dict(est, budget=wa), starts, cfg, over)["pass"] is False, "cost: a delivery over its budget fails")
    master = dict(filerep, sizeMB=30.0, squeeze=1.9, budget=wa, findings=[{"level": "warning", "kind": "size", "scene": None, "t": None, "message": "1.9× …"}])
    check(J.m_cost(dict(est, budget=wa, squeeze=2.0, findings=[]), starts, cfg)["pass"] is False and J.m_cost(dict(est, budget=wa), starts, cfg, master)["pass"] is False,
          "cost: a master over a size budget fails measured as it fails projected")

    # ── the still-grain note speaks only of a texture that holds still, and never displaces a boil ──
    from tools import _cost as C

    def scene(share):
        return {"scene": 1, "seconds": 8.0, "pairs": 10, "mad": 1.0, "band": "cheap", "kbps": 8000.0, "high": [], "runs": [],
                "texture": {"mode": "live", "own": False, "stillKbps": 8000 * (1 - share), "kbps": 8000 * share, "share": share, "stillMad": 0.5,
                            "motionShare": 0.9 if share else 0.0}}
    for share, want in ((0.0, ("note", "holds still")), (0.9, ("warning", "texture boils"))):
        rep = C.summarise([scene(share)], {}, {"mode": "live", "from": "meta", "timed": True, "held": {"scene": 1, "kbps": 8000.0, "offKbps": 1000.0, "share": 0.8}})
        tex = [f for f in rep["findings"] if f["kind"] == "texture"]
        check(len(tex) == 1 and tex[0]["level"] == want[0] and want[1] in tex[0]["message"],
              f"texture share {share}: one {want[0]} ({want[1]}), not the held note over a boil — {[(f['level'], f['message'][:60]) for f in tex]}")
        lines = " ".join(C.report_lines(rep))
        check(("· held still," in lines) == (share == 0.0), f"texture share {share}: the report says 'held still' only of a still texture")

    # ── the scale: a full-size master reads like its proxy ──
    # what a video is made of: flat shapes that glide and a bar that drifts over a still ground with a little texture,
    # then a held second; recorded as record.py records (its x264 arguments): the master at 1080×1920, crf 18, medium, and
    # the proxy drawn at half size, crf 26, veryfast
    import numpy as np
    import record
    rng = np.random.default_rng(7)
    ground = (np.array([27, 42, 58], np.float32) + rng.normal(0, 3, (1920, 1080, 1))).clip(0, 255)

    def frame(k):
        f = ground.copy()
        t = min(k, 48) / 24.0
        x = int(120 + 180 * t)
        f[520:940, x:x + 420] = (241, 196, 15)
        y = int(1100 + 90 * t)
        f[y:y + 120, 160:920] = (236, 240, 241)
        f[300:480, int(700 - 120 * t):int(880 - 120 * t)] = (231, 76, 60)
        return f.astype(np.uint8)

    with tempfile.TemporaryDirectory() as tmp:
        clips = {}
        for name, (half, crf, preset) in {"full": (False, 18, "medium"), "proxy": (True, 26, "veryfast")}.items():
            out = Path(tmp) / f"{name}.mp4"
            w, h = (540, 960) if half else (1080, 1920)
            enc = subprocess.Popen(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-framerate", "24",
                                    "-i", "-", *record.x264_args(24, crf, preset), str(out)], stdin=subprocess.PIPE)
            for k in range(72):
                f = frame(k)
                if half:
                    f = f.reshape(960, 2, 540, 2, 3).mean(axis=(1, 3)).round().astype(np.uint8)
                enc.stdin.write(f.tobytes())
            enc.stdin.close()
            check(enc.wait() == 0, f"ffmpeg could not make the {name} clip")
            clips[name] = out
        if all(p.is_file() for p in clips.values()):
            a, _, na, sa, _ = J.file_motion(clips["full"])
            b, _, nb, sb, _ = J.file_motion(clips["proxy"])
            check(na == nb == 72 and sa == (1080, 1920) and sb == (540, 960), f"file_motion: {na}/{nb} frames, {sa} / {sb}")
            moving = sorted(k for k in set(a) & set(b) if 2 <= k <= 46)
            held = sorted(k for k in set(a) & set(b) if k >= 52)
            ma, mb = sum(a[k] for k in moving) / len(moving), sum(b[k] for k in moving) / len(moving)
            check(mb > 0.5 and abs(ma - mb) / mb < 0.1, f"file_motion: the master's motion reads like its proxy's — mean YDIF {ma:.3f} vs {mb:.3f}")
            check(max(a[k] for k in held) < J.DEFAULTS["motion"]["floor"] and max(b[k] for k in held) < J.DEFAULTS["motion"]["floor"],
                  f"file_motion: a held picture is still in both (under the motion floor) — {max(a[k] for k in held):.3f} / {max(b[k] for k in held):.3f}")
    print(f"judge_file_test: {'all passed' if not FAILS else f'{len(FAILS)} failed'}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
