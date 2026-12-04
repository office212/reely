#!/usr/bin/env python3
"""
beats_test.py — tools/beats.py on audio synthesised here: click tracks, drum patterns, a ramp, a waltz, a break of
silence, pink noise. Every WAV is made with numpy at run time (nothing binary is committed), analysed, and held to:

  tempo      within 1 % of the truth (an octave error fails unless the confidence says so: < 0.5)
  beats      F-measure ≥ 0.95 at ±35 ms on every steady case
  downbeats  beat 1 where it is on the accented patterns
  steady     true on the steady cases, false on the ramp and the noise
  sections   break and drop on the edges of a silence, one phase through an EDM build, `end` only where the music stops
  manifest   two runs of `reely beats … --json` → the same bytes; keys in the reely-beats/1 order
  the CLI    scene-file mode writes <name>.beats.json beside it; a generative score exits 0 with a note; a bad file
             exits 2 with one line; --plot and --click write their files

Run: python3 tests/unit/beats_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import contextlib
import io
import json
import subprocess
import sys
import tempfile
import time
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import beats as B  # noqa: E402

SR = 44100
FAILS, PASSES = [], [0]


def check(ok, msg):
    if ok:
        PASSES[0] += 1
    else:
        FAILS.append(msg)
        print(f"✗ {msg}", flush=True)


# ══════════════════════════ synthesis ═══════════════════════════════════════
def fade(snd):
    return snd * np.minimum(1, (len(snd) - np.arange(len(snd))) / (0.01 * SR))


def kick(r, gain=1.0):
    t = np.arange(int(0.35 * SR)) / SR
    y = np.sin(2 * np.pi * np.cumsum(50 + 90 * np.exp(-t / 0.03)) / SR) * np.exp(-t / 0.12)
    m = int(0.003 * SR)
    y[:m] += r.standard_normal(m) * 0.5 * np.exp(-np.arange(m) / (0.001 * SR))
    return gain * fade(y)


def snare(r, gain=0.7):
    t = np.arange(int(0.25 * SR)) / SR
    return gain * fade(r.standard_normal(len(t)) * np.exp(-t / 0.07) * 0.6 + np.sin(2 * np.pi * 190 * t) * np.exp(-t / 0.04) * 0.5)


def hat(r, gain=0.25):
    t = np.arange(int(0.08 * SR)) / SR
    z = np.diff(r.standard_normal(len(t) + 1))
    return gain * fade(z * np.exp(-t / 0.015))


def click(r, gain=1.0):
    t = np.arange(int(0.02 * SR)) / SR
    return gain * fade(np.sin(2 * np.pi * 1500 * t) * np.exp(-t / 0.004))


def place(buf, at, snd):
    i = int(round(at * SR))
    if 0 <= i < len(buf):
        m = min(len(snd), len(buf) - i)
        buf[i:i + m] += snd[:m]


def beat_times(bpm, end, offset=0.0, bpm1=None):
    """Beat times from offset to end: a fixed tempo, or a tempo ramping linearly from bpm to bpm1."""
    if bpm1 is None:
        return offset + np.arange(int((end - offset) * bpm / 60) + 1) * 60.0 / bpm
    ts = np.linspace(0, end - offset, 200001)
    rate = bpm + (bpm1 - bpm) * ts / (end - offset)
    phase = np.concatenate([[0], np.cumsum((rate[1:] + rate[:-1]) / 2 * np.diff(ts) / 60)])
    return offset + np.interp(np.arange(int(phase[-1]) + 1), phase, ts)


def pattern(bt, dur, meter=4, kind="rock", swing=0.5, silence=None, seed=1):
    """Drums on the beat times: `rock` (kick 1 and 3 — beat 1 louder — snare 2 and 4, hats on the eighths; in 3/4 kick on
    1, snares on 2 and 3), `four` (four on the floor, clap 2 and 4, offbeat hats), `hats` (hats only, the offbeat ones
    louder), `click` (beat 1 accented). A bass note changes on every bar line (the harmonic cue for beat 1).
    `swing` places the off-beat eighth (0.5 straight, 2/3 swung); `silence` = (t0, t1) leaves a hole."""
    r = np.random.default_rng(seed)
    buf = np.zeros(int(dur * SR))
    notes = [55.0, 73.4, 65.4, 49.0]
    step = bt[1] - bt[0] if len(bt) > 1 else 0.5
    for n, t in enumerate(bt):
        nxt = bt[n + 1] if n + 1 < len(bt) else t + step
        if silence and silence[0] <= t < silence[1]:
            continue
        pos, andt = n % meter, t + swing * (nxt - t)
        if kind == "click":
            place(buf, t, click(r, 1.0 if pos == 0 else 0.6))
            continue
        if kind == "hats":
            place(buf, andt, hat(r, 0.3))
            place(buf, t, hat(r, 0.12))
            continue
        if kind == "rock":
            if pos == 0:
                place(buf, t, kick(r, 1.0))
            if meter == 4 and pos == 2:
                place(buf, t, kick(r, 0.7))
            if pos in ((1, 3) if meter == 4 else (1, 2)):
                place(buf, t, snare(r, 0.7 if meter == 4 else 0.45))
            place(buf, t, hat(r))
            place(buf, andt, hat(r, 0.15))
        if kind == "four":
            place(buf, t, kick(r, 1.0 if pos == 0 else 0.8))
            if pos in (1, 3):
                place(buf, t, snare(r, 0.5))
            place(buf, andt, hat(r, 0.3))
        if pos == 0:
            tt = np.arange(int(min(nxt - t, 1.0) * meter * SR * 0.9)) / SR
            place(buf, t, fade(0.25 * np.sin(2 * np.pi * notes[(n // meter) % 4] * tt) * np.minimum(1, tt / 0.01) * np.exp(-tt / 1.5)))
    return buf


def pad(dur, bt, meter=4, gain=0.12):
    """Sustained chords, one per bar (I–V–vi–IV), slow attack: harmony without attacks."""
    buf = np.zeros(int(dur * SR))
    chords = [[261.6, 329.6, 392.0], [196.0, 246.9, 293.7], [220.0, 261.6, 329.6], [174.6, 220.0, 261.6]]
    bars = bt[::meter]
    for i, t in enumerate(bars):
        tt = np.arange(int(((bars[i + 1] if i + 1 < len(bars) else dur) - t) * SR)) / SR
        y = sum(sum(np.sin(2 * np.pi * f * h * tt) / h for h in (1, 2, 3)) for f in chords[i % 4])
        place(buf, t, gain * fade(y * np.minimum(1, tt / 0.25)))
    return buf


def pink(n, seed=3):
    f = np.fft.rfft(np.random.default_rng(seed).standard_normal(n))
    k = np.arange(len(f), dtype=float)
    k[0] = 1
    return np.fft.irfft(f / np.sqrt(k), n)


def write(path, y, level=0.7):
    y = np.asarray(y, float)
    peak = float(np.abs(y).max()) if len(y) else 0
    y = y / peak * level if peak > 0 else y
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(y, -1, 1) * 32767).astype("<i2").tobytes())
    return path


def fmeasure(est, ref, tol=0.035):
    """Beat F-measure: each reference beat matches at most one estimate within ±tol."""
    est, ref, used, hit = list(est), list(ref), set(), 0
    for r_ in ref:
        cand = [j for j, e in enumerate(est) if j not in used and abs(e - r_) <= tol]
        if cand:
            used.add(min(cand, key=lambda j: abs(est[j] - r_)))
            hit += 1
    p, rc = (hit / len(est) if est else 0), (hit / len(ref) if ref else 0)
    return 2 * p * rc / (p + rc) if p + rc else 0.0


# ══════════════════════════ the cases ═══════════════════════════════════════
def steady_case(tmp, name, bpm, kind="rock", meter=4, offset=0.37, dur=24.0, swing=0.5, silence=None, extra=None):
    bt = beat_times(bpm, dur - 0.3, offset)
    y = pattern(bt, dur, meter, kind, swing, silence)
    if extra is not None:
        y = y + extra(dur, bt)
    res = B.analyse(B.decode(write(tmp / f"{name}.wav", y)), meter=meter)
    what = f"{name} ({bpm:g} BPM {kind}{f' in {meter}/4' if meter != 4 else ''})"
    got, conf = res["tempo"], res["tempoConfidence"]
    if got is None:
        check(False, f"{what}: no tempo found ({res['analysis'].get('why')})")
        return res
    err = abs(got / bpm - 1)
    octave = min(abs(got / bpm / r - 1) for r in (0.5, 2.0, 1 / 3, 3.0)) <= 0.01
    check(err <= 0.01 or (octave and conf < 0.5), f"{what}: tempo {got:.2f} BPM (confidence {conf}) — want {bpm:g} ± 1 %")
    check(res["steady"], f"{what}: not steady (grid error {res['analysis']['gridError']})")
    F = fmeasure(res["beats"], bt[bt < dur])
    check(F >= 0.95, f"{what}: beat F-measure {F:.3f} at ±35 ms — want ≥ 0.95 ({len(res['beats'])} beats found, {len(bt)} true)")
    check(all(s["label"] in B.LABELS for s in res["sections"]), f"{what}: a section label outside {B.LABELS}: {res['sections']}")
    if kind in ("rock", "four", "click"):  # every bar starts with an accent: beat 1 must be found
        Fd = fmeasure(res["downbeats"], bt[::meter])
        check(Fd >= 0.95, f"{what}: downbeat F-measure {Fd:.3f} — beat 1 is in the wrong place (confidence {res['analysis']['downbeatConfidence']})")
        check(res["analysis"]["downbeatConfidence"] >= 0.5, f"{what}: beat-1 confidence {res['analysis']['downbeatConfidence']} on an accented pattern")
        bar = meter * 60.0 / got
        want = bt[0] % bar
        d = abs((res["offset"] - want + bar / 2) % bar - bar / 2)
        check(d <= 0.035, f"{what}: offset {res['offset']:.3f} s is not a downbeat of the true grid (want {want:.3f} s modulo a bar)")
        # the fitted grid, extended analytically, lands on the true beats to the end
        last = res["offset"] + 60.0 / got * np.round((bt[-1] - res["offset"]) * got / 60.0)
        check(abs(last - bt[-1]) <= 0.035, f"{what}: the analytic grid offset + n·60/tempo misses the last true beat by {abs(last - bt[-1]) * 1000:.0f} ms")
    return res


def main():
    t0 = time.time()
    with tempfile.TemporaryDirectory(prefix="reely-beats-test-") as d:
        tmp = Path(d)
        # timing: the onset detector lands on the attack
        r = np.random.default_rng(5)
        hits = 0.5 + np.arange(30) * 0.4137
        for kind, make in (("click", click), ("kick", kick), ("snare", snare), ("hat", hat)):
            y = np.zeros(int(14 * SR))
            for t in hits:
                place(y, t, make(r))
            on = np.array([t for t, _ in B.analyse(B.decode(write(tmp / f"on_{kind}.wav", y)))["onsets"]])
            err = np.array([on[np.argmin(np.abs(on - t))] - t for t in hits]) if len(on) else np.array([1.0])
            check(np.max(np.abs(err)) <= 0.012, f"onsets of a {kind}: up to {np.max(np.abs(err)) * 1000:.1f} ms from the attack — want ≤ 12 ms")

        # steady material at five tempi, clicks and drums, with an offset
        for bpm in (60, 90, 120, 128, 174):
            steady_case(tmp, f"click{bpm}", bpm, "click")
            steady_case(tmp, f"rock{bpm}", bpm)
        steady_case(tmp, "zero-offset", 120, offset=0.0)
        steady_case(tmp, "four124", 124, "four")
        steady_case(tmp, "swing", 120, swing=2 / 3)
        steady_case(tmp, "waltz120", 120, meter=3)
        steady_case(tmp, "waltz90", 90, meter=3)
        steady_case(tmp, "played", 120, offset=0.52, dur=30.0, extra=lambda dur, bt: pad(dur, bt) + 0.4 * pink(int(dur * SR)) / 1.0 * 0.05)

        # a break of silence: the grid keeps time through it, the sections say break and drop
        res = steady_case(tmp, "break", 128, dur=30.0, silence=(10.0, 14.0))
        bt = beat_times(128, 29.7, 0.37)
        first_silent = bt[bt >= 10.0][0]
        back = bt[bt >= 14.0][0]
        labels = {s["label"]: s["t"] for s in res["sections"]}
        check(abs(labels.get("break", -9) - first_silent) <= 0.04, f"break: the break section at {labels.get('break')} — want the first silent beat {first_silent:.3f}")
        check(abs(labels.get("drop", -9) - back) <= 0.04, f"break: the drop section at {labels.get('drop')} — want the first beat back {back:.3f}")

        # a track that stops before the file does: `end` on its last attack; slow clicks that run to the end: no `end`
        bt = beat_times(128, 19.7, 0.37)
        res = B.analyse(B.decode(write(tmp / "ends.wav", pattern(bt, 26.0))))
        ends = [s["t"] for s in res["sections"] if s["label"] == "end"]
        last_hat = bt[-1] + 30 / 128  # the rock pattern plays eighth-note hats: the last attack is the off-beat after the last beat
        check(len(ends) == 1 and abs(ends[0] - last_hat) <= 0.04, f"a track whose last attack is at {last_hat:.2f} s of 26: `end` marks {ends} — want one there")
        bt = beat_times(45, 39.7, 0.2)
        res = B.analyse(B.decode(write(tmp / "slow.wav", pattern(bt, 40.0, kind="click"))))
        check(not any(s["label"] == "end" for s in res["sections"]), f"45 BPM clicks to the end of the file: a false `end` in {res['sections']}")

        # structure: hats-only intro (offbeat hats louder), drop, breakdown, drop — one phase throughout
        bar = 4 * 60 / 126
        dur = 48 * bar + 1.0
        bt = beat_times(126, dur - 0.5, 0.25)
        y = pattern(bt[:32], dur, kind="hats") + pattern(bt[32:96], dur, kind="four") + pad(dur, bt[32:96], gain=0.05)
        y += pad(dur, bt[96:128], gain=0.08) + 0.3 * pattern(bt[96:128], dur, kind="hats") + pattern(bt[128:], dur, kind="four") + pad(dur, bt[128:], gain=0.05)
        res = B.analyse(B.decode(write(tmp / "edm.wav", y)))
        F = fmeasure(res["beats"], bt)
        check(res["steady"] and F >= 0.95, f"edm: steady {res['steady']}, F {F:.3f} — the off-beat intro must not shift the grid")
        want = [("start", bt[0]), ("drop", bt[32]), ("break", bt[96]), ("drop", bt[128])]
        got = [(s["label"], s["t"]) for s in res["sections"]]
        check(len(got) == 4 and all(a == c and abs(b - e) <= 0.06 for (a, b), (c, e) in zip(got, want)),
              f"edm: sections {[(a, round(b, 2)) for a, b in got]} — want {[(a, round(b, 2)) for a, b in want]}")
        check(not any(s["label"] == "change" for s in B.analyse(B.decode(tmp / "rock120.wav"))["sections"]), "a loop that never changes has a 'change' section")

        # a ramp is followed, and is not a fixed grid
        for lo, hi in ((100, 130), (90, 140)):
            bt = beat_times(lo, 29.7, 0.3, hi)
            res = B.analyse(B.decode(write(tmp / f"ramp{lo}.wav", pattern(bt, 30.0))))
            F = fmeasure(res["beats"], bt)
            check(not res["steady"], f"ramp {lo}→{hi}: marked steady — a tempo that moves is not a fixed grid")
            check(F >= 0.9, f"ramp {lo}→{hi}: beat F-measure {F:.3f} — want ≥ 0.9 (the period follows the tempo)")
        bt = beat_times(120, 59.7, 0.3, 122)
        check(not B.analyse(B.decode(write(tmp / "drift.wav", pattern(bt, 60.0))))["steady"], "drift 120→122 BPM over a minute: marked steady (it is 60 ms off by the middle)")

        # no pulse: never a confident grid
        res = B.analyse(B.decode(write(tmp / "pink.wav", pink(20 * SR))))
        check(not res["steady"] and res["tempoConfidence"] < 0.2 and not res["beats"], f"pink noise: steady {res['steady']}, confidence {res['tempoConfidence']}, {len(res['beats'])} beats — want none")
        res = B.analyse(B.decode(write(tmp / "silence.wav", np.zeros(10 * SR))))
        check(res["tempo"] is None and not res["onsets"] and not res["beats"], "silence: something was found in silence")
        res = B.analyse(B.decode(write(tmp / "short.wav", pattern(beat_times(120, 3.0, 0.2), 3.0))))
        check(not res["steady"] and res["tempoConfidence"] <= 0.1 and not res["beats"] and res["onsets"], f"a 3 s file: steady {res['steady']}, confidence {res['tempoConfidence']} — want onsets only")
        try:  # under half a second — shorter than the detrend window: onsets, no grid, never a crash
            res = B.analyse(B.decode(write(tmp / "blip.wav", pattern(beat_times(120, 0.4, 0.1), 0.4))))
            check(res["tempo"] is None and not res["beats"], f"a 0.4 s blip: tempo {res['tempo']} — want none")
        except Exception as e:  # noqa: BLE001
            check(False, f"a 0.4 s blip crashed the analysis: {type(e).__name__}: {e}")
        res = B.analyse(B.decode(write(tmp / "empty.wav", np.zeros(0))))
        check(res["duration"] == 0 and res["tempo"] is None, "an empty file did not come back empty")
        quiet = B.analyse(B.decode(write(tmp / "quiet.wav", pattern(beat_times(120, 23.7, 0.37), 24.0), level=10 ** (-55 / 20))))
        check(quiet["steady"] and abs(quiet["tempo"] / 120 - 1) <= 0.01, "a track mastered at −55 dBFS is not read like a loud one")

        # options
        res = B.analyse(B.decode(tmp / "rock120.wav"), tempo=60)
        check(res["tempo"] and abs(res["tempo"] / 60 - 1) <= 0.01, f"--tempo 60 on a 120 BPM track: {res['tempo']} — the pin picks the half-time level")
        res = B.analyse(B.decode(tmp / "rock174.wav"), tempo_range=(70, 100))
        check(res["tempo"] and abs(res["tempo"] / 87 - 1) <= 0.01, f"--tempo-range 70 100 on 174 BPM: {res['tempo']} — want 87")
        res = B.analyse(B.decode(tmp / "waltz120.wav"), meter=4)
        check(res["analysis"]["downbeatConfidence"] < 0.5 and res["_other_meter"][1] >= 0.6, f"a waltz read in 4: beat-1 confidence {res['analysis']['downbeatConfidence']}, the 3/4 reading {res['_other_meter']} — the table should suggest --meter 3")

        # the manifest: byte-stable, keys in order, rounded
        runs = [subprocess.run([sys.executable, str(ROOT / "reely.py"), "beats", str(tmp / "rock128.wav"), "--json"], capture_output=True, cwd=str(ROOT)) for _ in range(2)]
        check(runs[0].returncode == 0 and runs[0].stdout == runs[1].stdout and len(runs[0].stdout) > 500, "two runs of `reely beats --json` on the same file gave different bytes")
        m = json.loads(runs[0].stdout or b"{}")
        keys = ["format", "audio", "audioSha256", "duration", "tempo", "tempoConfidence", "steady", "offset", "meter", "beats", "downbeats", "onsets", "sections", "analysis"]
        check(list(m) == keys, f"manifest keys {list(m)} — want {keys}")
        check(m.get("format") == "reely-beats/1" and m.get("audioSha256") == B.sha256(tmp / "rock128.wav"), "manifest format / audio hash wrong")
        check(all(round(t, 3) == t for t in m.get("beats", []) + m.get("downbeats", []) + [o[0] for o in m.get("onsets", [])]), "manifest times are not rounded to 1 ms")
        check(all(0 <= s <= 1 for _, s in m.get("onsets", [])) and all(a < b for a, b in zip(m.get("beats", []), m.get("beats", [])[1:])), "onset strengths outside 0…1 or beats out of order")
        check({"version", "sr", "hop", "candidates", "downbeatConfidence", "gridError"} <= set(m.get("analysis", {})), f"analysis block {m.get('analysis')}")

        # the command: a scene with a music file, the generative score, a broken file, --plot, --click
        vid = tmp / "videos"
        vid.mkdir()
        (vid / "song.wav").write_bytes((tmp / "four124.wav").read_bytes())
        (vid / "x.scene.js").write_text("//@title X\n//@music mood=wonder file=song.wav\n(function () {})();\n", encoding="utf-8")
        (vid / "g.scene.js").write_text("//@title G\n//@music mood=wonder key=D tempo=96\n(function () {})();\n", encoding="utf-8")
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = B.main([str(vid / "x.scene.js"), "--plot", str(tmp / "p.png"), "--click", str(tmp / "c.wav")])
        text = out.getvalue()
        man = vid / "x.beats.json"
        check(code == 0 and man.is_file() and json.loads(man.read_text())["audio"] == "song.wav", f"scene mode: exit {code}, {man.name} written: {man.is_file()}")
        check("//@beats x.beats.json" in text, "scene mode: no hint to add //@beats x.beats.json to the meta block")
        check((tmp / "p.png").stat().st_size > 10_000 if (tmp / "p.png").is_file() else False, "--plot wrote no PNG")
        if (tmp / "c.wav").is_file():
            with wave.open(str(tmp / "c.wav")) as w:
                check(w.getnchannels() == 2 and abs(w.getnframes() / w.getframerate() - 24.0) < 0.05, "--click: not a stereo WAV as long as the track")
        else:
            check(False, "--click wrote no WAV")
        before = man.read_bytes()
        with contextlib.redirect_stdout(io.StringIO()) as again:
            B.main([str(vid / "x.scene.js")])
        check(man.read_bytes() == before and "already up to date" in again.getvalue(), "a second run of the same scene rewrote the manifest or did not say it is up to date")
        with contextlib.redirect_stdout(io.StringIO()) as gen:
            code = B.main([str(vid / "g.scene.js")])
        check(code == 0 and "analytic" in gen.getvalue() and not (vid / "g.beats.json").exists(), "a generative score: want exit 0, a note that its grid is analytic, no manifest")
        (tmp / "bad.mp3").write_text("not audio")
        with contextlib.redirect_stderr(io.StringIO()) as err:
            code = B.main([str(tmp / "bad.mp3")])
        check(code == 2 and "cannot decode" in err.getvalue() and "Traceback" not in err.getvalue(), f"a file that is not audio: exit {code}, {err.getvalue().strip()[:120]!r}")
        with contextlib.redirect_stderr(io.StringIO()) as err:
            code = B.main([str(tmp / "rock120.wav"), "--tempo-range", "120", "100"])
        check(code == 2 and "--tempo-range" in err.getvalue(), "--tempo-range high low: want exit 2 and a line that says how to write it")
        (tmp / "lib.js").write_text("// a script, not a scene\nconsole.log(1);\n", encoding="utf-8")
        with contextlib.redirect_stderr(io.StringIO()) as err:
            code = B.main([str(tmp / "lib.js")])
        check(code == 2 and "no //@music line" in err.getvalue(), f"a .js file that is not a scene: exit {code}, {err.getvalue().strip()[:120]!r}")

    n = PASSES[0] + len(FAILS)
    if FAILS:
        print(f"beats_test: {len(FAILS)} of {n} checks failed · {time.time() - t0:.1f}s")
        return 1
    print(f"beats_test: all {n} checks passed · {time.time() - t0:.1f}s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
