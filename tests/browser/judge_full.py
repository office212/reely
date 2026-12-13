"""
judge_full — `reely judge` on the full record and on the delivery file, against the proxy of the same build
(tools/judge.choose_file). SLOW: a full record, a proxy, an encode and three judges of tests/judge_file.scene.js (≈ 2 min).

The full record names its page (render.latest.json), so the judge takes it over a fresh proxy by default and says which
file it judged; `reely encode` records the master's sha1, so the delivery of the current master is taken over both.
Measured at the proxy's scale, the record must read like the proxy: every verdict the same, the longest still stretch
within 1 s (half the bar's 2 s; the record reads the stricter), the hook's checks the same, the mean motion within 15 %, the predicted retention within 3 points. The
record's cost comes from its packets, the proxy's from the estimate.
"""
import json
import re
import subprocess
import sys

SLOW = True
SCENE = "tests/judge_file.scene.js"


def run(h):
    import build as builder
    from tools import judge as J

    html = builder.build(h.root / SCENE, quiet=True)
    d = html.parent
    for f in ("render.latest.json", "proxy.latest.json", "encode.latest.json", "judge.latest.json"):
        (d / f).unlink(missing_ok=True)
    rec = lambda *a: subprocess.run([sys.executable, str(h.root / "record.py"), str(html), "--workers", "2", *a],  # noqa: E731
                                    capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(h.root), timeout=900)
    r = rec()
    if not h.check(r.returncode == 0, f"record.py (full): {(r.stderr or r.stdout)[-600:]}"):
        return
    rep = json.loads((d / "render.latest.json").read_text(encoding="utf-8"))
    h.equal((rep.get("proxy"), rep.get("page"), rep.get("size")), (False, J.sha1(html), [1080, 1920]), "render.latest.json names the page and the size of the full record")
    r = rec("--proxy")
    if not h.check(r.returncode == 0, f"record.py --proxy: {(r.stderr or r.stdout)[-600:]}"):
        return
    h.equal(J.choose_file(html)[1], "record", "the full record of this build is judged over its fresh proxy")
    def judge(*args):  # in its own process: the harness's page already runs Playwright's loop in this one
        r = subprocess.run([sys.executable, str(h.root / "reely.py"), "judge", str(h.root / SCENE), "--out", str(d / "judged"), *args],
                           capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(h.root), timeout=900)
        h.check(r.returncode in (0, 1), f"reely judge {' '.join(args)}: {(r.stderr or r.stdout)[-600:]}")
        return json.loads((d / "judged" / "judge.latest.json").read_text(encoding="utf-8"))

    full = judge("--fresh")
    proxy = judge("--source", "proxy")
    h.equal((full["judged"]["kind"], full["judged"]["size"], full["judged"]["measuredAt"]), ("record", [1080, 1920], [540, 960]), "the report says what was judged, and at what scale")
    h.equal(proxy["judged"]["kind"], "proxy", "--source proxy judges the proxy")
    fm, pm = ({m["id"]: m for m in x["measures"]} for x in (full, proxy))
    h.equal({k: fm[k]["pass"] for k in fm}, {k: pm[k]["pass"] for k in pm}, "every verdict the same on the record and on the proxy")
    # the stated tolerance: half the bar's 2 s. Measured: the proxy's crf 26 veryfast makes a still grain shimmer, so near the
    # floor it reads ≈ 0.08 a frame more motion (0.235 against 0.157 in the slowest window of this fixture) and its still
    # stretches come out shorter (0.0 s against 0.71 s) — the full record is the stricter reading, never the laxer
    h.check(abs(fm["motion"]["value"] - pm["motion"]["value"]) <= 1.0 and fm["motion"]["value"] >= pm["motion"]["value"], f"the longest still stretch: {fm['motion']['value']} s on the record, {pm['motion']['value']} s on the proxy")
    mean = lambda m: float(re.search(r"mean motion ([\d.]+)", m["text"]).group(1))  # noqa: E731
    h.check(abs(mean(fm["motion"]) - mean(pm["motion"])) <= 0.15 * max(mean(pm["motion"]), 0.5), f"mean motion: {mean(fm['motion'])} / {mean(pm['motion'])}")
    h.equal(fm["hook"]["value"], pm["hook"]["value"], "the hook's checks")
    if full.get("retention") and proxy.get("retention"):
        h.check(abs(full["retention"]["avg"] - proxy["retention"]["avg"]) <= 0.03, f"predicted retention: {full['retention']['avg']} / {proxy['retention']['avg']}")
    h.check("measured" in fm["cost"]["text"] and "projected" in pm["cost"]["text"], f"the record's cost from its packets, the proxy's estimated: {fm['cost']['text']} | {pm['cost']['text']}")
    # the delivery: encode records its master's sha1; the judge takes the delivery of the current master
    r = subprocess.run([sys.executable, str(h.root / "reely.py"), "encode", str(h.root / SCENE), "--no-poster"],
                       capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(h.root), timeout=900)
    if not h.check(r.returncode == 0, f"reely encode: {(r.stderr or r.stdout)[-600:]}"):
        return
    enc = json.loads((d / "encode.latest.json").read_text(encoding="utf-8"))
    h.equal(enc.get("masterSha1"), J.file_sha1(d / "judge_file.mp4"), "encode.latest.json holds the master's sha1")
    mp4, kind, _ = J.choose_file(html)
    h.equal((kind, mp4.name), ("delivery", "judge_file.whatsapp.mp4"), "the delivery of the current master is judged by default")
    dl = judge()
    dm = {m["id"]: m for m in dl["measures"]}
    h.equal(dl["judged"]["kind"], "delivery", "the report names the delivery file")
    h.check(dm["cost"]["pass"] is True and "measured" in dm["cost"]["text"], f"the delivery's own size against //@deliver whatsapp: {dm['cost']['text']}")
    h.check(abs(dm["motion"]["value"] - fm["motion"]["value"]) <= 1.0, f"the delivery's motion reads like the master's: {dm['motion']['value']} / {fm['motion']['value']}")
