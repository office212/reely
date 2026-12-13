"""
The tension curve (modules/tension.js) on real pixels and a real bounce: tests/tension.scene.js ('rise-break-release')
against the same file with `tension: 'steady'` (0.5 everywhere) and with no curve at all.

  neutral   'steady' draws what no curve draws (the drivers are exactly 1 at 0.5): the same frames
  camera    the push-in of the calm scene 1 travels less, the drift at the peak (scene 3) more than as authored
  cuts      the cut into the peak scene is shorter than authored, the cut into the calm release longer
  entrance  a block at the peak has landed sooner than as authored
  captions  the caption at the peak pops harder than as authored (the frames differ there, not in the calm)
  music     the score's level climbs into the peak further with the curve than without (bounce RMS, scene 3 against 1)
  S.tension the scene's getter reads the curve
  tool      `reely tension --no-judge` draws both curves, finds the calm it measures under the designed peak, runs on a
            video without a curve (the measured one alone); by default it shows the judge's own curves (the same r) and the tension
            component of the headline score (its points, the score without it, how far it moved it)
"""
import json
import subprocess
import sys

import numpy as np

SCENE = "tests/tension.scene.js"


def rms_db(x):
    v = float(np.sqrt(np.mean(np.square(x, dtype=np.float64))))
    return 20 * np.log10(v) if v > 0 else -200.0


def mad(a, b):
    return float(np.mean(np.abs(a[..., :3].astype(np.int16) - b[..., :3].astype(np.int16))))


def run(h):
    src = (h.root / SCENE).read_text(encoding="utf-8")
    p = h.open(SCENE)
    s = h.open(h.scene(src.replace("tension: 'rise-break-release'", "tension: 'steady'"), "steady"))
    n = h.open(h.scene(src.replace("    tension: 'rise-break-release',\n", ""), "none"))
    # ── neutral ──
    for t in (0.5, 2.0, 3.4, 7.0, 10.0):
        h.check(mad(s.pixels(t), n.pixels(t)) < 0.05, f"'steady' does not draw what no curve draws at {t} s (MAD {mad(s.pixels(t), n.pixels(t)):.3f})")
    # ── camera energy ──
    z = lambda pl, T: pl.eval("T => Reel.camera.at(T).zoom", T)  # noqa: E731
    x = lambda pl, T: pl.eval("T => Reel.camera.at(T).x", T)  # noqa: E731
    h.check(z(p, 2.9) - 1 < (z(s, 2.9) - 1) * 0.9, f"the calm push-in is not gentler: zoom {z(p, 2.9):.4f} against {z(s, 2.9):.4f}")
    tz = p.eval("() => [Reel.tension.at(2.4), Reel.tension.at(6.4)]")
    # the energy: 0.2 + 1.6 · tension under 0.5, 1 + 2.4 · (tension − 0.5) over it (2.4 s: clear of the cut into scene 2,
    # which the calm makes longer)
    energy = lambda v: 0.2 + 1.6 * v if v < 0.5 else 1 + 2.4 * (v - 0.5)  # noqa: E731
    sway = p.eval("T => Reel.tension.peak(T, 2).dx", 6.4)  # above 0.5 the peak sways too (Reel.tension.peak)
    # the sway is the hand on the content alone (hx; the ground holds still), never the camera's x
    h.near(p.eval("T => Reel.camera.at(T).hx || 0", 6.4), sway, 0.01, "the peak's sway is the content's hand (hx) at 6.4 s")
    h.check(abs(x(p, 6.4) - 540) > abs(x(s, 6.4) - 540) * 1.2, f"the drift into the peak is not wider: x {x(p, 6.4):.1f} against {x(s, 6.4):.1f}")
    h.near((x(p, 6.4) - 540) / (x(s, 6.4) - 540), energy(tz[1]), 0.02, "the drift's energy factor at 6.4 s")
    # the push-in runs over scene 1's time on screen, which ends with the cut into scene 2 — longer in the calm — so the
    # move has run less of its (ioSine) way at 2.4 s: the factor is the energy × that
    io = lambda k: (1 - np.cos(np.pi * k)) / 2  # noqa: E731
    on = lambda pl: 3 + pl.eval("() => Reel.internals.transitionFor(1).duration")  # noqa: E731
    h.near((z(p, 2.4) - 1) / (z(s, 2.4) - 1), energy(tz[0]) * io(2.4 / on(p)) / io(2.4 / on(s)), 0.02, "the push-in's energy factor at 2.4 s")
    # ── cuts ──
    cut = lambda pl, i: pl.eval("i => Reel.internals.transitionFor(i).duration", i)  # noqa: E731
    h.check(cut(p, 2) < cut(s, 2), f"the cut into the peak is {cut(p, 2):.3f} s, as authored {cut(s, 2):.3f} s")
    h.check(cut(p, 3) > cut(s, 3) or p.eval("() => Reel.tension.at(9)") >= 0.5, f"the cut into the release is {cut(p, 3):.3f} s, as authored {cut(s, 3):.3f} s")
    # the curve only times the cut: a typed cut keeps every key the scene wrote (a push's dir, a morph's from / to)
    typed = h.open(h.scene(src.replace("block: fig('bolt', 'now') }", "block: fig('bolt', 'now'), transition: { type: 'push', dir: 'up' } }")
                           .replace("block: fig('moon', 'quiet') }", "block: Object.assign(fig('moon', 'quiet'), { at: 0 }), transition: { type: 'morph', from: 'bolt', to: 'moon' } }"), "typed"))
    tp = typed.eval("i => Reel.internals.transitionFor(i)", 2)
    h.check(tp.get("type") == "push" and tp.get("dir") == "up" and tp["duration"] < 0.9, f"the push into the peak keeps its dir under the curve: {tp}")
    tm = typed.eval("i => Reel.internals.transitionFor(i)", 3)
    h.check(tm.get("from") == "bolt" and tm.get("to") == "moon", f"the morph into the release keeps from / to under the curve: {tm}")
    typed.pixels(9.05)  # the morph's geometry resolves (it threw 'shows no undefined' when the curve dropped `to`)
    # ── entrance: when scene 3's label has settled ──
    def landed(pl):
        for k in range(0, 30):
            t = 7.0 + k / 24
            if any(i.get("text") == "now" and i.get("settled") for i in pl.layout(t)["items"]):
                return t
        return None
    lp, ls = landed(p), landed(s)
    h.check(lp is not None and ls is not None and lp < ls, f"the label at the peak settles at {lp} s with the curve and {ls} s as authored")
    # ── captions: the same frame with the pop as authored differs in the caption band only; S.tension ──
    curved = p.pixels(6.38)
    p.eval("() => { const c = Reel._video.captionStyle; c.was = c.pop; c.pop = 1; }")
    p.pixels(0)
    flat = p.pixels(6.38)
    p.eval("() => { const c = Reel._video.captionStyle; c.pop = c.was; }")
    diff = np.abs(curved[..., :3].astype(np.int16) - flat[..., :3].astype(np.int16)).max(axis=2) > 8
    ys = np.nonzero(diff.any(axis=1))[0]
    h.check(len(ys) > 0 and ys.min() >= 1300, "the caption's pop at the peak: " + ("no difference" if not len(ys) else f"rows {ys.min()}–{ys.max()} differ (want the caption band only, below 1300)"))
    p.pixels(7.6)
    h.check(p.eval("() => Reel.internals.scene(2).tension") > 0.8, "S.tension in the peak scene")
    p.strip([0.6, 6.7, 7.0, 8.5], h.out("tension.png"))
    # ── music: the peak against the calm ──
    sr, a = p.audio()
    _, b = n.audio()
    lift = lambda x: rms_db(x[int(6.5 * sr):int(8.5 * sr)]) - rms_db(x[int(0.5 * sr):int(2.5 * sr)])  # noqa: E731
    h.check(lift(a) > lift(b) + 1.0, f"the score climbs {lift(a):.1f} dB into the peak with the curve and {lift(b):.1f} dB without")
    # ── reely tension: designed against measured ──
    for name, scene in (("curve", SCENE), ("none", None)):
        out = h.tmp / f"tension-{name}"
        target = SCENE if scene else str(h.tmp / "none.scene.js")
        r = subprocess.run([sys.executable, str(h.root / "reely.py"), "tension", target, "--out", str(out), "--step", "0.5", "--no-judge"],
                           cwd=h.root, capture_output=True, text=True, timeout=300)
        h.check(r.returncode == 0, f"reely tension ({name}) exited {r.returncode}: {(r.stderr or r.stdout)[-400:]}")
        if r.returncode:
            continue
        rep = json.loads((out / "tension.latest.json").read_text(encoding="utf-8"))
        h.check((out / "tension.latest.png").is_file(), f"reely tension ({name}) wrote no tension.latest.png")
        h.check(len(rep["measured"]) == len(rep["times"]) == 24, f"reely tension ({name}): {len(rep['measured'])} measured samples for {len(rep['times'])} times")
        if scene:
            h.check(rep["active"] and rep["designed"] and max(rep["designed"]) > 0.95, "reely tension: the designed curve is missing or never peaks")
            h.check(any(d["side"] == "under" and d["scene"] == 3 for d in rep["disagreements"]) and "scene 3" in r.stdout,
                    "reely tension: the still drift at the designed peak (scene 3) is not named: " + r.stdout[-400:])
        else:
            h.check(rep["designed"] is None and not rep["disagreements"] and "no tension curve" in r.stdout and rep["component"] is None,
                    "reely tension without a curve: " + r.stdout[-300:])
    # ── one score: by default `reely tension` shows the judge's own curves and the tension component of its score ──
    out = h.tmp / "tension-judged"
    r = subprocess.run([sys.executable, str(h.root / "reely.py"), "tension", SCENE, "--out", str(out)],
                       cwd=h.root, capture_output=True, text=True, timeout=900)
    h.check(r.returncode == 0, f"reely tension (judged) exited {r.returncode}: {(r.stderr or r.stdout)[-400:]}")
    if r.returncode == 0:
        rep = json.loads((out / "tension.latest.json").read_text(encoding="utf-8"))
        jr = json.loads((h.root / "out" / "tension" / "judge.latest.json").read_text(encoding="utf-8"))
        jt = next(m for m in jr["measures"] if m["id"] == "tension")
        tp = rep["component"]
        h.check(tp and rep["how"] == "as judged on the proxy" and abs(rep["r"] - jt["value"]) < 1e-3 and tp["r"] == jt["value"]
                and abs(tp["without"] + tp["moved"] - jr["score"]) < 0.11 and rep["score"] == jr["score"],
                f"one r, one score: tension {rep['r']} · judge {jt['value']} · component {tp} · score {jr['score']}")
        h.check("tension moved it" in r.stdout and f"headline: {jr['score']:.1f}/100" in r.stdout, "the component lines: " + r.stdout[-400:])
