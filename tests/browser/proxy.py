"""
proxy — `record.py --proxy` (540×960, a fast encode, its own scene cache) on tests/judge_dead.scene.js.

The proxy is the engine's own picture at half scale (the stage canvas's backing store resized after boot, the same path
sheet.py's thumbnails take), not a downscaled full record: a decoded proxy frame matches the page drawn at the proxy's
scale to the codec's noise. Its scene cache lives in .proxy/ beside the page and never in .record/ (the full record's);
proxy.latest.json names the page it was rendered from, which is how `reely judge` knows a proxy is current. The file's
own frame differences find the same dead stretch the page does (tests/browser/judge.py): scene 2, 3.5 → 7 s.
Never a full-size record here: one browser, 240 frames at a quarter of the pixels.
"""
import json
import subprocess
import sys


def run(h):
    import numpy as np
    import record
    from tools import judge as J

    html = h.build("tests/judge_dead.scene.js", name="judge_dead")
    d = html.parent  # build writes out/<name>/index.html: the proxy, its cache and its report go beside it
    mp4 = d / "judge_dead.proxy.mp4"
    r = subprocess.run([sys.executable, str(h.root / "record.py"), str(html), "--proxy", "--workers", "1"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(h.root), timeout=600)
    if not h.check(r.returncode == 0 and mp4.is_file(), f"record.py --proxy runs: {(r.stderr or r.stdout)[-600:]}"):
        return
    h.check("540×960 (proxy)" in r.stdout and "crf 26" in r.stdout, f"the proxy says its size and its encode: {r.stdout[:300]}")
    h.check((d / ".proxy").is_dir() and not (d / ".record").exists(), "its scene cache is .proxy/, the full record's .record/ is untouched")
    rep = json.loads((d / "proxy.latest.json").read_text(encoding="utf-8"))
    h.equal((rep.get("proxy"), rep.get("size"), rep.get("page")), (True, [540, 960], J.sha1(html)), "proxy.latest.json: a proxy, its size, the page it was drawn from")
    h.check(not (d / "render.latest.json").exists(), "a proxy writes no render.latest.json (that is the full record's report)")
    h.equal(J.proxy_status(html), (mp4, True), "reely judge finds the proxy current for this build")

    diffs, frame0, n, size, duration = J.file_motion(mp4)
    h.equal((size, n), ((540, 960), 240), "the file: 540×960, 10 s at 24 fps")
    bar = J.load_bar()
    m = J.m_motion(*J.samples(n, diffs), J.FPS, [0, 3, 7, 10], bar["measures"]["motion"])
    w = m["where"][0] if m["where"] else {}
    h.check(m["pass"] is False and len(m["where"]) == 1 and w.get("scene") == 2 and 3.2 <= w["t"] <= 4.0 and 6.8 <= w["to"] <= 7.6,
            f"the file's own frame differences find the dead stretch in scene 2: {m['where']}")

    # a decoded proxy frame is the page drawn at the proxy's scale (to the codec's noise)
    p = h.open(html)
    h.equal(tuple(p.eval(record.SCALE_JS, record.PROXY_SCALE)), (540, 960), "the stage at the proxy's scale")
    for t in (1.5, 5.0):
        k = round(t * J.FPS)  # frame k by its number (a seek can land a frame early)
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(mp4), "-vf", f"select=eq(n\\,{k})", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                             capture_output=True, timeout=60).stdout
        got = np.frombuffer(raw, dtype=np.uint8).reshape(960, 540, 3).astype(int)
        want = p.pixels(t)[..., :3].astype(int)
        # retro's paper grain is single-pixel noise that crf 26 smooths away: judged on 2×2 means, the codec's loss is ≈ 2.6
        q = lambda x: (x[:-1:2, :-1:2] + x[1::2, :-1:2] + x[:-1:2, 1::2] + x[1::2, 1::2]) / 4  # noqa: E731
        mad = float(np.abs(q(got) - q(want)).mean())
        h.check(mad < 3.5, f"the proxy's frame at {t} s is the page at half scale: mean difference of 2×2 means {mad:.2f} (under 3.5)")
        if t == 1.5:  # scene 1 moves: the frame drawn at 1.5 s is closer than its neighbours (the proxy is not a frame off)
            nb = [float(np.abs(q(got) - q(p.pixels(t + e)[..., :3].astype(int))).mean()) for e in (-1 / 24, 1 / 24)]
            h.check(mad < min(nb), f"…and not a frame off: {mad:.2f} against {nb[0]:.2f} / {nb[1]:.2f} for the frames beside it")
