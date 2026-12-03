"""
The beat grid in the page (modules/beats.js) against what is heard and seen.

  score  tests/beats_grid.scene.js: the grid Reel.beats computes is the tempo Reel.audio composed at; bounced on its own
         through the mix bus, every arp note starts on that grid (median offset under 15 ms — it includes the composer's
         0–12 ms of human feel and the bus compressor's look-ahead, the same for every note) and the notes keep its tempo
         (± 0.1 %); `reely beats` hears that tempo in the whole bounced mix; the '@beat' / '@bar' anchors are on the grid;
         the dot driven by S.pulse is largest on the beat.
  file   the drum loop of tests/beats_file.scene.js is made again with numpy (tests/beats_file.py) and must equal the
         committed FLAC sample for sample; a copy of the fixture on that loop is analysed by `reely beats`, built and opened:
         its anchors land on the beats the analysis found — in the loop's second pass too — and on the true beats, and the
         drums in its bounce start on its grid.
The numbers are kept in out/selftest/beats/report.json.
"""
import base64
import json
import subprocess
import sys
import wave

import numpy as np


def red_area(px):
    """Pixels of the accent-red dot under the stage (x 440–640, y 1320–1520)."""
    box = px[1320:1520, 440:640, :3].astype(int)
    return int(((box[..., 0] > 200) & (box[..., 1] < 140) & (box[..., 2] < 160)).sum())


def attacks(mono, sr, times):
    """Where the note nearest each of `times` starts: the first instant a 2 ms envelope has risen 10 % of the way from the
    valley before its peak (the last note's tail) to the peak — None where nothing starts. Meant for a stem (one instrument):
    in the whole mix the pads' swells and the reverb blur an onset by ± 10 ms."""
    w = int(0.002 * sr)
    env = np.sqrt(np.convolve(mono * mono, np.ones(w) / w, mode="same"))
    out = []
    for g in times:
        i0, i1 = int((g - 0.03) * sr), int((g + 0.05) * sr)
        if i0 < 0 or i1 > len(env):
            out.append(None)
            continue
        seg = env[i0:i1]
        p = int(np.argmax(seg))
        v = int(np.argmin(seg[:p + 1]))
        low, top = float(seg[v]), float(seg[p])
        out.append(None if top < 2.5 * low else (i0 + v + int(np.argmax(seg[v:p + 1] >= low + 0.1 * (top - low)))) / sr)
    return out


def bounce(p, keep=None):
    """The page's offline bounce → (sample rate, mono float64). `keep`: only these event types of the composed session play
    (a stem through the same mix bus: its compressor, reverb and delay; [] leaves a music file alone) — the session is
    restored afterwards."""
    from tools._harness import read_wav
    stats = p.eval("""async o => { const S = Reel.audio.session, all = S.events;
      if (o.keep) S.events = all.filter(e => o.keep.includes(e.type));
      try { return await Reel.audio.bounce({ sampleRate: 48000 }); } finally { S.events = all; } }""", {"keep": keep})
    size, data = 1 << 20, bytearray()
    for i in range((stats["bytes"] + size - 1) // size):
        data += base64.b64decode(p.eval("([i, s]) => Reel.audio.wavChunk(i, s)", [i, size]))
    sr, x = read_wav(bytes(data))
    return sr, x.mean(axis=1).astype(np.float64)


def write_wav(path, mono, sr):
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes((np.clip(mono, -1, 1) * 32767).astype("<i2").tobytes())
    return path


def nearest_offsets(times, grid):
    grid = np.asarray(grid)
    return np.array([t - grid[np.argmin(np.abs(grid - t))] for t in times])


def ms(x):
    return round(float(x) * 1000, 2)


def run(h):
    from tools import beats as B
    sys.path.insert(0, str(h.root / "tests"))
    import beats_file as loopgen
    report = {}

    # ── the generative score ─────────────────────────────────────────────────
    p = h.open("tests/beats_grid.scene.js")
    g = p.eval("""() => { const g = Reel.beats.grid, D = player.duration;
      return { source: g.source, tempo: g.tempo, beat: g.beat, bar: g.bar, beats: g.beats.filter(t => t <= D), downbeats: g.downbeats.filter(t => t <= D),
               composer: Reel.audio.session.tempo,
               anchors: ['1:@beat#3', '1:@bar#2', '2:@beat#2', '2:@beat#4', '2:@beat#6', '3:@bar#2', '@beat#12', '@bar#4'].map(a => [a, Reel.timeAt(a)]) }; }""")
    h.equal(g["source"], "score", "the grid of a video with the generative score")
    h.near(g["tempo"], g["composer"], 1e-9, "the grid's tempo vs the tempo Reel.audio composed at (BPM)")
    h.near(g["beat"], 0.5, 1e-9, "a beat at 120 BPM (s)")
    want = {"1:@beat#3": 1.0, "1:@bar#2": 2.0, "2:@beat#2": 4.5, "2:@beat#4": 5.5, "2:@beat#6": 6.5, "3:@bar#2": 10.0, "@beat#12": 5.5, "@bar#4": 6.0}
    for a, t in g["anchors"]:
        h.near(t, want[a], 1e-6, f"Reel.timeAt('{a}') (s)")
    # the arp, bounced on its own through the same mix bus: every note's start against the grid, and against the note the
    # composer wrote (which it plays 0–12 ms late on purpose: its human feel)
    ev = p.eval("() => Reel.audio.session.events.map(e => [e.type, e.t])")
    notes = [t for k, t in ev if k == "arp"]
    half = g["beat"] / 2  # the arp plays eighths (rate 2): every note is meant on a half beat
    steps = sorted({round(t / half) for t in notes})
    sr, stem = bounce(p, ["arp"])
    heard = attacks(stem, sr, [k * half for k in steps])
    on = [(k, a, min(notes, key=lambda t: abs(t - a))) for k, a in zip(steps, heard) if a is not None]
    h.check(len(on) >= 0.9 * len(steps) and len(on) >= 12, f"only {len(on)} of the score's {len(steps)} arp notes could be heard in its bounce")
    if len(on) >= 2:
        off = np.array([a - k * half for k, a, _ in on])
        lat = np.array([a - t for _, a, t in on])
        heard_tempo = 60.0 / (2 * float(np.polyfit([k for k, _, _ in on], [a for _, a, _ in on], 1)[0]))
        report["score"] = {"gridTempo": g["tempo"], "notes": len(on), "medianOffsetMs": ms(np.median(off)), "medianAbsOffsetMs": ms(np.median(np.abs(off))),
                           "maxAbsOffsetMs": ms(np.abs(off).max()), "afterTheComposedNoteMs": ms(np.median(lat)), "spreadAfterTheComposedNoteMs": ms(np.ptp(lat)),
                           "tempoFromTheNotes": round(heard_tempo, 4)}
        h.check(float(np.median(np.abs(off))) < 0.015, f"the bounced score's notes start {np.median(np.abs(off)) * 1000:.1f} ms from the grid (median) — want under 15 ms: {report['score']}")
        h.check(float(np.ptp(lat)) < 0.003, f"every note should sound the same time after the composer wrote it (the mix bus's look-ahead): {np.round(lat * 1000, 2)} ms")
        h.near(heard_tempo, g["tempo"], g["tempo"] * 0.001, "the tempo of the notes heard in the bounce vs the grid (BPM, ± 0.1 %)")
    # the whole mix, as `reely beats --mix` hears it: the same tempo (its beats lag the grid by the bells' soft attack and the
    # analysis's frames — reported, not judged)
    sr, mono = bounce(p)
    h.near(len(mono) / sr, p.duration, 0.05, "the bounce's length vs the video's (s)")
    res = B.analyse(B.decode(write_wav(h.tmp / "score.wav", mono, sr)), tempo_range=(80, 160))  # an octave around: the score is soft
    report["score"] = dict(report.get("score", {}), mixTempo=res["tempo"], mixTempoConfidence=res["tempoConfidence"],
                           mixMedianOffsetMs=ms(np.median(nearest_offsets(res["beats"], g["beats"]))) if len(res["beats"]) else None)
    h.check(res["tempo"] is not None and abs(res["tempo"] / g["tempo"] - 1) <= 0.01, f"`reely beats` hears {res['tempo']} BPM in the bounced score — the grid is {g['tempo']} BPM")
    # the dot (S.drive on S.pulse) is largest just after a beat and smallest just before the next
    big, small = [red_area(p.pixels(t + 0.02)) for t in (2.0, 4.5, 9.0)], [red_area(p.pixels(t + 0.45)) for t in (2.0, 4.5, 9.0)]
    report["score"] = dict(report.get("score", {}), dotOnBeat=big, dotBeforeNext=small)
    h.check(all(a > 1.3 * b for a, b in zip(big, small)), f"the S.pulse dot should swell on the beat: area on the beat {big}, just before the next {small}")
    h.equal(p.hash(2.02), p.hash(2.02), "the same frame twice")
    p.save(2.02, h.out("score_on_beat.png"))
    p.save(2.45, h.out("score_off_beat.png"))

    # ── a music file: the loop made again, measured, built and opened ───────
    y = loopgen.loop()
    flac = h.root / "tests" / "beats_file.flac"
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(flac), "-f", "s16le", "-acodec", "pcm_s16le", "-"], capture_output=True)
    committed, made = np.frombuffer(r.stdout, dtype="<i2"), loopgen.pcm16(y)
    h.check(len(committed) == len(made) and int(np.abs(committed.astype(int) - made.astype(int)).max(initial=0)) <= 256,
            f"tests/beats_file.flac is not the loop tests/beats_file.py makes ({len(committed)} vs {len(made)} samples) — run python3 tests/beats_file.py")
    loopgen.write_wav(h.tmp / "beats_file.wav", y)
    scene = h.tmp / "beats_file.scene.js"
    scene.write_text((h.root / "tests" / "beats_file.scene.js").read_text(encoding="utf-8").replace("file=beats_file.flac", "file=beats_file.wav"), encoding="utf-8")
    code = subprocess.run([sys.executable, str(h.root / "reely.py"), "beats", str(scene)], capture_output=True, text=True)
    if not h.check(code.returncode == 0, f"reely beats on the generated loop: {code.stderr.strip()[-400:]}"):
        return
    m = json.loads((h.tmp / "beats_file.beats.json").read_text(encoding="utf-8"))
    ref = json.loads((h.root / "tests" / "beats_file.beats.json").read_text(encoding="utf-8"))
    for k in ("tempo", "steady", "offset", "meter", "beats", "downbeats"):
        h.equal(m[k], ref[k], f"the generated loop's {k} vs the committed manifest's (the same samples, the same analysis)")
    h.near(m["tempo"], loopgen.BPM, 0.2, "the loop's analysed tempo (BPM)")
    q = h.open(scene)
    f = q.eval("""() => { const g = Reel.beats.grid, D = player.duration;
      return { source: g.source, beats: g.beats.filter(t => t < D - 0.05),
               anchors: ['1:@beat#3', '1:@bar#2', '2:@beat#2', '2:@beat#5', '2:@beat#7', '3:@bar#2', '3:@beat#8'].map(a => [a, Reel.timeAt(a)]) }; }""")
    h.equal(f["source"], "manifest", "the grid of a video with //@beats")
    period, true_beat = m["duration"], loopgen.BEAT
    # each anchor: the detected beat it should be (which list, its index in one pass of the loop, the pass)
    which = {"1:@beat#3": ("beats", 2, 0), "1:@bar#2": ("downbeats", 1, 0), "2:@beat#2": ("beats", 9, 0), "2:@beat#5": ("beats", 0, 1),
             "2:@beat#7": ("beats", 2, 1), "3:@bar#2": ("downbeats", 2, 1), "3:@beat#8": ("beats", 11, 1)}
    got = []
    for a, t in f["anchors"]:
        lst, k, rep = which[a]
        detected = m[lst][k] + rep * period
        exact = (k * (4 if lst == "downbeats" else 1)) * true_beat + rep * period
        got.append([a, t, detected, round(exact, 6)])
        h.check(t is not None and abs(t - detected) <= 0.005, f"Reel.timeAt('{a}') = {t} s — the beat `reely beats` found is at {detected:.3f} s")
        h.check(t is not None and abs(t - exact) <= 0.015, f"Reel.timeAt('{a}') = {t} s — the loop's true beat is at {exact:.3f} s")
    # the drums in the bounce (the track alone: no effects) start on the grid, the loop's second pass too
    sr, drums = bounce(q, [])
    hits = attacks(drums, sr, f["beats"])
    doff = np.array([a - b for a, b in zip(hits, f["beats"]) if a is not None])
    report["file"] = {"tempo": m["tempo"], "offset": m["offset"], "gridError": m["analysis"]["gridError"], "anchors": got,
                      "drumHits": len(doff), "gridBeats": len(f["beats"]), "drumMedianOffsetMs": ms(np.median(doff)) if len(doff) else None,
                      "drumMaxAbsOffsetMs": ms(np.abs(doff).max()) if len(doff) else None}
    h.check(len(doff) >= len(f["beats"]) - 1, f"only {len(doff)} of the {len(f['beats'])} beats of the grid have a drum hit in the bounce")
    h.check(len(doff) and float(np.median(np.abs(doff))) < 0.015, f"the drums in the bounce start {report['file']['drumMedianOffsetMs']} ms from the grid (median) — want under 15 ms")
    big, small = [red_area(q.pixels(t + 0.022)) for t in (2.4, 7.2, 12.0)], [red_area(q.pixels(t + 0.55)) for t in (2.4, 7.2, 12.0)]
    report["file"].update(dotOnBeat=big, dotBeforeNext=small)
    h.check(all(a > 1.3 * b for a, b in zip(big, small)), f"the S.pulse dot should swell on the file's beats: on {big}, before the next {small}")
    q.save(12.02, h.out("file_bar2_scene3.png"))
    # the committed fixture: its own build reads the committed manifest — the same anchors
    c = h.open("tests/beats_file.scene.js")
    h.equal(c.eval("() => ['1:@beat#3', '2:@beat#5', '3:@bar#2'].map(a => Reel.timeAt(a))"),
            [t for a, t in f["anchors"] if a in ("1:@beat#3", "2:@beat#5", "3:@bar#2")], "the committed fixture's anchors vs the generated loop's")
    h.out("report.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
