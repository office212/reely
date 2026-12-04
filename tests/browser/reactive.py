"""
Audio-reactive visuals (modules/reactive.js) and `reely analyze` (tools/analyze.py), on real bounces and real pixels.

  analyze  `reely analyze` on tests/reactive.scene.js into a temp file: the signature is the build's, the mix and the music
           stem are live, fx / voice / bed silent; the mute 2:1.1–2:2.1 reads as silence in the file; the level the page
           reads (S.audio.db) agrees with the bounce's own RMS where the music plays.
  camera   the shake follows the bass: Reel.camera.at(T) moves the world where the bass is up, and holds it still in the
           silence; the same video without `react` has no camera at all.
  block    scene 1's figure is larger on the strongest onset than on the weakest frame; scene 2 (react.block amount 0)
           keeps its figure at one size.
  freeze   every frame inside the silence is the frame of the instant it fell silent; after it the picture moves again.
  errors   no //@analysis with S.audio in draw() → the analyze command; a stale file (the mute moved) → refused, with the
           command; a `react` part that is misspelt → named.
"""
import json
import re
import subprocess
import sys

import numpy as np

SCENE = "tests/reactive.scene.js"


def run(h):
    src = (h.root / SCENE).read_text(encoding="utf-8")
    # ── analyze: the tool on the fixture, into a temp folder ──
    out = h.tmp / "reactive.audio.json"
    r = subprocess.run([sys.executable, str(h.root / "reely.py"), "analyze", SCENE, "--out", str(out), "--build-dir", str(h.tmp / "b")],
                       cwd=h.root, capture_output=True, text=True, timeout=300)
    if not h.check(r.returncode == 0, f"reely analyze failed: {r.stderr.strip()[-400:]}"):
        return
    m = json.loads(out.read_text(encoding="utf-8"))
    shipped = json.loads((h.root / "tests/reactive.audio.json").read_text(encoding="utf-8"))
    h.equal(m["audioSignature"], shipped["audioSignature"], "the signature of a fresh analysis against the shipped one")
    h.equal(sorted(k for k, v in m["streams"].items() if not v.get("silent")), ["mix", "music"], "the live streams")
    h.equal(m["frames"], 253, "frames of 10.5 s at 24 fps (0 … 252)")
    h.check(out.stat().st_size < 40_000, f"the analysis is {out.stat().st_size} bytes — more than 40 kB for 10.5 s")

    p = h.open(SCENE)
    at = lambda T: p.eval("T => Reel.reactive.at(T)", T)  # noqa: E731
    silence = [at(t)["silent"] for t in (4.8, 5.1, 5.4)]
    h.check(all(silence), f"the mute 2:1.1–2:2.1 is not silence in the analysis: {silence}")
    h.check(not at(2.0)["silent"] and not at(7.5)["silent"], "the music around the mute reads as silence")
    # the page's dBFS against the bounce's own RMS over the same window
    sr, x = p.audio()
    for T in (1.0, 2.5, 8.0):
        a, b = int((T * sr) - 1024), int((T * sr) + 1024)
        rms = float(np.sqrt(np.mean(np.square(x[a:b].mean(axis=1), dtype=np.float64))))
        h.near(at(T)["db"], 20 * np.log10(rms), 1.0, f"S.audio.db at {T} s against the bounce's RMS")
    runs = p.eval("() => Reel.reactive.runs()")
    if h.check(len(runs) == 1, f"one freeze expected (the mute), got {runs}"):
        a, b = runs[0]["a"], runs[0]["b"]
        h.check(4.55 <= a <= 4.75 and 5.55 <= b <= 5.8, f"the freeze {a:.3f}–{b:.3f} s is not the mute 4.6–5.6 s")

    # ── camera: the shake follows the bass ──
    cam = lambda T: p.eval("T => { const c = Reel.camera.at(T); return Math.hypot(c.sx, c.sy); }", T)  # noqa: E731
    loud = [cam(t / 24) for t in range(24, 96)]
    h.check(max(loud) > 3, f"the camera hardly shakes on the bass: at most {max(loud):.2f} px")
    still = cam(5.1)
    h.check(still < 0.5, f"the camera shakes {still:.2f} px in the silence")
    bass = [at(t / 24)["bass"] for t in range(24, 96)]
    corr = float(np.corrcoef(bass, loud)[0, 1]) if np.std(loud) > 0 else 0.0
    h.check(corr > 0.2, f"the shake does not follow the bass (correlation {corr:.2f})")

    # ── block: scene 1 grows on onsets, scene 2 does not ──
    p.eval("() => Reel.camera.modify('reactive', null)")  # the shake turns the figure's box: measure the scale alone

    def fig_w(t):
        items = [i for i in p.layout(t)["items"] if i["kind"] == "figure" and i["w"] < 700]
        return items[0]["w"] if items else None
    ts = [t / 24 for t in range(20, 80)]
    ons = [at(t)["onset"] for t in ts]
    hi, lo = ts[int(np.argmax(ons))], ts[int(np.argmin(ons))]
    wh, wl = fig_w(hi), fig_w(lo)
    want = 1 + 0.08 * (max(ons) - min(ons)) * 0.9
    h.check(wh and wl and wh > wl * want, f"(want × {want:.3f}) scene 1's figure is {wh} px wide on the strongest onset ({hi:.2f} s) and {wl} px on the weakest ({lo:.2f} s)")
    w2 = {round(fig_w(t), 1) for t in (3.9, 4.2, 6.2, 6.6)}
    h.check(len(w2) == 1, f"scene 2 says react.block amount 0, and its figure changes size: {sorted(w2)}")

    # ── freeze: the frames inside the silence are the frame it fell silent on ──
    if runs:
        a = runs[0]["a"]
        f0 = p.hash(a)
        same = [p.hash(t) == f0 for t in (a + 0.1, a + 0.45, runs[0]["b"] - 0.05)]
        h.check(all(same), f"inside the silence the frame is not held: {same}")
        h.check(p.hash(runs[0]["b"] + 0.3) != f0, "after the silence the picture does not move again")
        p.strip([a - 0.2, a, a + 0.4, runs[0]["b"] + 0.2], h.out("freeze.png"))

    # ── errors ──
    no_file = h.scene(src.replace("//@analysis reactive.audio.json\n", ""), "reactive_noaudio")
    probs = h.problems(no_file)
    h.check(any("S.audio.wave" in x and "reely analyze" in x for x in probs), f"no //@analysis: {probs[:3]}")
    (h.tmp / "reactive.audio.json").write_text(json.dumps(shipped), encoding="utf-8")
    stale = h.scene(src.replace("'2:1.1', '2:2.1'", "'2:1.2', '2:2.1'"), "reactive")
    probs = h.problems(stale)
    h.check(any("measured on another soundtrack" in x and "reely analyze" in x for x in probs), f"a stale analysis was not refused: {probs[:3]}")
    h.equal(h.problems(h.scene(src, "reactive")), [], "the fixture copied beside its own analysis")
    bad = h.scene(src.replace("block: { scale: 'onset', amount: 0.08 }", "blok: { scale: 'onset' }"), "reactive")
    probs = h.problems(bad)
    h.check(any("react.blok" in x for x in probs), f"a misspelt react part: {probs[:3]}")
    plain = h.scene(re.sub(r"react: \{ block: \{[^}]*\} \}, ", "", re.sub(r"    react: \{.*\n", "", src)).replace("//@analysis reactive.audio.json\n", "")
                    .replace("draw: scope", "draw: null").replace("S.audio.wave(96, 'music', 1)", "new Float32Array(192)"), "reactive_plain")
    h.equal(h.problems(plain), [], "the fixture without react and without //@analysis")
    q = h.open(plain)
    h.check(q.eval("() => Reel.camera.at(1) == null || Reel.camera.at(1).sx === 0"), "without react the camera moves")
