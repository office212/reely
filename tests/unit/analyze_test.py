#!/usr/bin/env python3
"""
analyze_test.py — tools/analyze.py's measurements on signals synthesised here, the file it writes, and build.py's side of
the contract (the signature of the soundtrack, the refusals).

  bands      a 80 Hz sine is bass, a 1 kHz sine mid, a 6 kHz sine high
  level      the RMS of a −6 dBFS sine, times its stored scale, is −9 dBFS; a gap in it reads 0
  onset      clicks every 0.5 s: the onset peaks on the frames of the clicks
  wave       the min / max columns of a square wave are ±1 of its peak
  silent     a stream under four 16-bit steps is { silent: true }
  encode     decode(encode(f)) is f to a byte; the shipped tests/reactive.audio.json reads; dumps is stable
  signature  the same scene → the same signature; a moved mute, an extra cue, a new tempo → another one; a visual change
             (a title) → the same one
  build      a malformed or stale file is refused with `reely analyze <file>`; S.audio in draw() without //@analysis too

Run: python3 tests/unit/analyze_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import json
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
import build  # noqa: E402
from tools import analyze as A  # noqa: E402

SR = 48000
FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")


def sine(f, secs, amp=0.5):
    t = np.arange(int(secs * SR)) / SR
    return amp * np.sin(2 * np.pi * f * t)


def main():
    D = 2.0
    # ── bands ──
    for f, want in ((80, "bass"), (1000, "mid"), (6000, "high")):
        r = A.features(sine(f, D), SR, D)
        k = 24
        raw = {b: r[b][k] * r["scale"][b] for b in ("bass", "mid", "high")}
        check(max(raw, key=raw.get) == want, f"a {f} Hz sine reads as {max(raw, key=raw.get)}, not {want}: {raw}")
    # ── level ──
    x = sine(440, D)
    x[int(1.0 * SR):int(1.3 * SR)] = 0
    r = A.features(x, SR, D)
    lv = r["level"] * r["scale"]["level"]
    check(abs(20 * np.log10(lv[12]) - 20 * np.log10(0.5 / np.sqrt(2))) < 0.2, f"level at 0.5 s: {20 * np.log10(lv[12]):.2f} dBFS, want −9.03")
    check(r["level"][28] < 0.01, f"the gap 1.0–1.3 s reads {r['level'][28]:.3f}")
    check(len(r["level"]) == A.frame_count(D) == 49, f"frames: {len(r['level'])}, want 49 (0 … 48)")
    # ── onset ──
    x = np.zeros(int(D * SR))
    for t in np.arange(0.25, D, 0.5):
        i = int(t * SR)
        x[i:i + 400] = np.hanning(800)[400:] * np.random.default_rng(1).standard_normal(400) * 0.8
    r = A.features(x, SR, D)
    peaks = [k for k in range(1, len(r["onset"]) - 1) if r["onset"][k] > 0.5]
    want = [round(t * 24) for t in np.arange(0.25, D, 0.5)]
    check(all(any(abs(p - w) <= 1 for p in peaks) for w in want) and len(peaks) <= 2 * len(want), f"onset frames {peaks}, clicks on {want}")
    # ── wave ──
    sq = np.sign(sine(30, D)) * 0.25
    r = A.features(sq, SR, D)
    check(abs(r["wave"].max() - 1) < 1e-9 and abs(r["wave"].min() + 1) < 1e-9, f"square wave columns {r['wave'].min()}…{r['wave'].max()}")
    check(r["wave"].shape == (49, A.COLUMNS, 2), f"wave shape {r['wave'].shape}")
    # ── silent ──
    check(A.features(np.full(int(D * SR), 2 / 32768), SR, D) == {"silent": True}, "dither alone is not silent")
    # ── encode / decode ──
    r = A.features(sine(200, D) + sine(3000, D, 0.2), SR, D)
    back = A.decode(A.encode(r), 49, A.COLUMNS)
    for f in ("level", "bass", "mid", "high", "onset"):
        check(np.max(np.abs(back[f] - r[f])) <= 0.5 / 255 + 1e-9, f"{f} does not survive encode / decode")
    check(np.max(np.abs(back["wave"] - r["wave"])) <= 0.5 / 127 + 1e-9, "wave does not survive encode / decode")
    m = A.manifest("x.scene.js", "a" * 64, D, SR, {"mix": A.encode(r), "fx": {"silent": True}})
    text = A.dumps(m)
    check(json.loads(text) == json.loads(json.dumps(m)), "dumps is not the manifest")
    shipped = json.loads((ROOT / "tests/reactive.audio.json").read_text(encoding="utf-8"))
    probs = []
    got = build.load_audio(ROOT / "tests/reactive.scene.js", "reactive.audio.json", probs)
    check(got and not probs, f"the shipped analysis does not load: {probs}")
    check(shipped["format"] == A.FORMAT and shipped["frames"] == 253, "the shipped analysis' header")

    # ── signature ──
    src = (ROOT / "tests/reactive.scene.js").read_text(encoding="utf-8").replace("//@analysis reactive.audio.json\n", "").replace("S.audio.wave(96, 'music', 1)", "new Float32Array(192)")
    src = src.replace("    react:", "    // react:").replace("react: { block: { scale: 'onset', amount: 0 } }, ", "")
    with tempfile.TemporaryDirectory() as d:
        d = Path(d)

        def sig(text, name="s"):
            f = d / f"{name}.scene.js"
            f.write_text(text, encoding="utf-8")
            rep = {}
            build.build(f, quiet=True, report=rep, signature=True, out_dir=d / "out")
            return rep.get("audioSignature")
        base = sig(src)
        check(base and len(base) == 64, f"no signature: {base!r}")
        check(sig(src) == base, "the same scene twice → two signatures")
        check(sig(src, "other") == base, "the signature depends on the file's name")
        for what, new in (("a moved mute", src.replace("'2:1.1', '2:2.1'", "'2:1.2', '2:2.1'")),
                          ("an extra cue", src.replace("autoSfx: false,", "autoSfx: false, sfx: [{ at: 2, fx: 'pop' }],")),
                          ("a new tempo", src.replace("tempo=120", "tempo=100")),
                          ("the style's sounds", src.replace("autoSfx: false,", "")),
                          ("louder", src.replace("//@fonts default", "//@fonts default\n//@loudness -14"))):
            check(sig(new) != base, f"{what} keeps the signature")
        check(sig(src.replace("It *listens*", "It *hears*")) == base, "a new title changes the signature of the sound")
        # ── build refusals ──
        f = d / "r.scene.js"
        f.write_text(src.replace("//@fonts default", "//@fonts default\n//@analysis r.audio.json"), encoding="utf-8")

        def problems():
            try:
                build.build(f, quiet=True, out_dir=d / "out")
                return []
            except build.BuildError as e:
                return e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]
        p = problems()
        check(any("no such file" in x and "reely analyze" in x for x in p), f"missing file: {p}")
        (d / "r.audio.json").write_text("{ nope", encoding="utf-8")
        p = problems()
        check(any("cannot read r.audio.json" in x and "reely analyze" in x for x in p), f"unreadable file: {p}")
        bad = dict(shipped)
        bad["streams"] = dict(shipped["streams"], mix=dict(shipped["streams"]["mix"], level="AAAA"))
        (d / "r.audio.json").write_text(json.dumps(bad), encoding="utf-8")
        p = problems()
        check(any("the mix stream's features" in x for x in p), f"a short feature column: {p}")
        (d / "r.audio.json").write_text(json.dumps(shipped), encoding="utf-8")
        check(problems() == [], f"the shipped analysis beside the same soundtrack (react and the scope do not sound): {problems()}")
        f.write_text(f.read_text(encoding="utf-8").replace("'2:1.1', '2:2.1'", "'2:1.2', '2:2.1'"), encoding="utf-8")
        p = problems()
        check(any("measured on another soundtrack" in x and "reely analyze" in x for x in p), f"a stale file: {p}")
        right = dict(shipped, audioSignature=sig(src.replace("//@fonts default", "//@fonts default\n//@analysis r.audio.json"), "r"))
        (d / "r.audio.json").write_text(json.dumps(right), encoding="utf-8")
        check(problems() == [], f"a fresh file is refused: {problems()}")
        f.write_text(src.replace("new Float32Array(192)", "S.audio.wave(96)"), encoding="utf-8")
        p = problems()
        check(any(x.startswith("S.audio.wave: this video has no audio analysis") and "reely analyze" in x for x in p), f"S.audio without //@analysis: {p}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
