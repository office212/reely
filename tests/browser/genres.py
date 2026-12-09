"""
Music by genre — measured on real bounces (Chromium's OfflineAudioContext, the graph record.py bounces).

  score     tests/genre.scene.js (lo-fi, a written progression and motif): the music stem sounds, unclipped, in the
            written key (chroma on the scale's notes), its onsets on the score's sixteenth grid, the same samples in
            two bounces and the samples Reel.instruments renders; the sections sit on bar lines; the last bar is home.
  speed     composing and rendering a 70 s score in the page takes under 20 s.
  voice     the same score under a narration (tests/musicform's take): under a phrase the music stem is carved at the
            voice's presence (2.2 kHz against 400 Hz, measured against the score's own render), in a breath it is not.
  loop      a //@loop on video in a genre: whole bars, and the music stem's seam steps no more than its neighbours.
  guardrail tests/musicform.scene.js (no genre) composes no genre buffer.
The numbers are kept in out/selftest/genres/report.json.
"""
import base64
import json

import numpy as np

FIX = "tests/genre.scene.js"
RAW_JS = """() => { const b = Reel.instruments.render(Reel.audio.session.genreScore), n = b.channels[0].length, o = new Int16Array(n);
  for (let i = 0; i < n; i++) o[i] = Math.max(-32768, Math.min(32767, Math.round((b.channels[0][i] + b.channels[1][i]) * 0.5 * 32767)));
  let s = ''; const u = new Uint8Array(o.buffer); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
  return { sr: b.sr, stats: b.stats, data: btoa(s) }; }"""
LOOP = """//@title A genre loop
//@bg #101820
//@ui #ffd166
//@style flat
//@fonts default
//@music genre=house key=A
//@loop on
//@durations 4, 4
(function () {
  'use strict';
  Reel.video({
    music: { key: 'Am', energy: 0.8 },
    scenes: [
      { bg: 'night', title: 'Round', block: { type: 'figure', object: 'moon', label: 'and round', at: 0 } },
      { bg: 'cool', title: 'And round', block: { type: 'figure', object: 'star', label: 'again', at: 0 } },
    ],
  });
})();
"""


def band_db(x, sr, a, b, lo, hi):
    seg = x[int(a * sr):int(b * sr)]
    n = 4096
    frames = [seg[i:i + n] * np.hanning(n) for i in range(0, len(seg) - n, n // 2)]
    if not frames:
        return -200.0
    spec = np.mean([np.abs(np.fft.rfft(f)) ** 2 for f in frames], axis=0)
    f = np.fft.rfftfreq(n, 1 / sr)
    return float(10 * np.log10(spec[(f >= lo) & (f < hi)].sum() + 1e-20))


def raw_of(p):
    got = p.eval(RAW_JS)
    return got["sr"], np.frombuffer(base64.b64decode(got["data"]), dtype="<i2").astype(np.float32) / 32768.0, got["stats"]


def run(h):
    from tools import music as M
    report = {}
    p = h.open(FIX)
    G = p.eval("() => Reel.audio.describe().genre")
    S = p.eval("() => ({ tempo: Reel.audio.session.tempo, D: Reel.DURATION, buffers: Reel.audio.session.events.filter(e => e.key === 'genre:score').length })")
    if not h.check(G is not None and G["genre"] == "lofi", f"the session plays the lofi genre: {G and G['genre']}"):
        return
    h.equal(S["buffers"], 1, "one buffer event carries the score")
    bar = 240 / S["tempo"]
    for s in G["sections"]:
        h.near(s["t"] / bar, round(s["t"] / bar), 1e-5, f"the {s['name']} starts on a bar line (bars)")
    h.equal(G["instruments"]["lead"], "vibes", "the lead the file asked for")
    h.equal(G["chords"][-1], "Imaj9", "the last bar is the genre's home chord")
    h.equal(G["key"], "D", "the key")

    sr, music = p.audio({"stem": "music"})
    h.check(p.audio_stats["clipped"] == 0, f"the music stem bounces unclipped: {p.audio_stats}")
    _, again = p.audio({"stem": "music"})
    # Chromium's bounce is not bit-stable (tools/golden.py: a sample in a thousand a 16-bit step away); the score's buffer is
    diff = np.abs(music - again)
    report["again"] = {"max": float(diff.max()), "share": float((diff > 0).mean())}
    # … and a stem is scaled by the mix's gain after the render, so a step there is that many 16-bit steps here
    steps = 10 ** (max(0.0, p.audio_stats["gainDb"]) / 20) + 1.5
    report["again"]["gainDb"] = p.audio_stats["gainDb"]
    h.check(diff.max() <= steps / 32768 and (diff > 0).mean() < 0.005, f"two bounces of the music stem are the same sound (at most {steps:.1f} steps on under 0.5 % of the samples): {report['again']}")
    h.check(p.eval("() => { const a = Reel.instruments.render(Reel.audio.session.genreScore).channels[0], b = Reel.instruments.render(Reel.audio.session.genreScore).channels[0]; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }"),
            "the score renders to the same samples twice")
    mono = music.mean(axis=1)
    level = 20 * np.log10(np.sqrt(np.mean(mono ** 2)) + 1e-12)
    h.check(level > -45, f"the music stem sounds: {level:.1f} dBFS RMS")
    scale = [(2 + v) % 12 for v in (0, 2, 4, 5, 7, 9, 11)]
    share = M.in_scale(music, sr, scale)
    key, fit = M.key_of(music, sr)
    report["score"] = {"level": level, "inScale": share, "key": key, "keyFit": fit, "sections": [s["name"] for s in G["sections"]]}
    h.check(share >= 0.75, f"the chroma sits on D major's notes: {share:.2f} (noise: 0.58)")
    h.check(len(M.key_pcs(key) & set(scale)) >= 6, f"the measured key shares D major's notes: {key}")
    found, _ = M.onsets(music, sr)
    grid = M.grid_share(found, bar / 16, tol=0.035, swing=0.22, lag=0.014)
    report["score"]["onsets"] = len(found)
    report["score"]["grid"] = grid
    h.check(len(found) > S["D"] * 1.5, f"the stem has onsets: {len(found)} in {S['D']} s")
    h.check(grid >= 0.7, f"its onsets sit on the swung sixteenth grid (vinyl crackle aside): {grid:.2f}")
    # the stem is the score Reel.instruments renders, through the bus (level, the closing fade)
    rsr, raw, stats = raw_of(p)
    a, z = int(2 * sr), int(12 * sr)
    # the bus compressors look ahead a few milliseconds: the stem is the score a little late — the correlation at its best lag
    best, lag = -1.0, 0
    for k in range(0, 1200, 4):
        c = float(np.corrcoef(mono[a + k:z + k], raw[a:z])[0, 1])
        if c > best:
            best, lag = c, k
    for k in range(max(0, lag - 4), lag + 5):
        c = float(np.corrcoef(mono[a + k:z + k], raw[a:z])[0, 1])
        if c > best:
            best, lag = c, k
    report["score"]["render"] = stats
    report["score"]["corr"] = best
    report["score"]["lagMs"] = 1000 * lag / sr
    h.check(rsr == sr and best > 0.95, f"the stem is the rendered score (correlation {best:.4f} at {1000 * lag / sr:.1f} ms)")
    h.near(stats["lufs"], -16, 0.5, "the score's own loudness (LUFS)")
    h.check(stats["peakDb"] <= -0.9, f"its peak is under the ceiling: {stats['peakDb']} dBFS")

    # ── speed: 70 s composed and rendered in the page ──
    took = p.eval("""() => { const t0 = performance.now(), d = Reel.genres.demo({ genre: 'pop', seconds: 70, seed: 1 }), t1 = performance.now(),
        b = Reel.instruments.render(d.score); return { compose: (t1 - t0) / 1000, render: (performance.now() - t1) / 1000, notes: b.stats.notes }; }""")
    report["speed"] = took
    h.check(took["compose"] + took["render"] < 20, f"a 70 s pop score: composed in {took['compose']:.2f} s, rendered in {took['render']:.1f} s ({took['notes']} notes) — under 20 s")

    # ── under a narration: the carve ──
    src = (h.root / "tests/musicform.scene.js").read_text(encoding="utf-8")
    base = h.open("tests/musicform.scene.js")
    h.check(base.eval("() => Reel.audio.describe().genre") is None and base.eval("() => Reel.audio.session.events.filter(e => e.key === 'genre:score').length") == 0,
            "a video without a genre has no genre score")
    words = base.eval("() => Reel.audio.session.regions")
    base.close()
    old = "//@music mood=wonder key=D tempo=96 arp=on sub=on"
    if h.check(src.count(old) == 1, "the narrated fixture's music line"):
        import shutil
        for f in ("musicform.narration.json", "musicform.narration.mp3"):
            shutil.copy(h.root / "tests" / f, h.tmp / f)
        q = h.open(h.scene(src.replace(old, "//@music genre=pop key=D tempo=96"), "genre_voice"))
        Q = q.eval("() => Reel.audio.describe()")
        h.check(Q["genre"] and Q["genre"]["genre"] == "pop" and any(s["name"] == "drop" for s in Q["genre"]["sections"]), "the form's drop is the genre score's drop")
        sr, stem = q.audio({"stem": "music"})
        _, raw, _ = raw_of(q)
        sm = stem.mean(axis=1)
        regions = q.eval("() => Reel.audio.session.regions")
        D = q.eval("() => Reel.DURATION")
        inside = [(r["t0"] + 0.3, r["t1"] - 0.1) for r in regions if r["t1"] - r["t0"] > 1.2]
        gaps = [(a["t1"] + 0.9, b["t0"] - 0.3) for a, b in zip(regions, regions[1:]) if b["t0"] - a["t1"] > 1.7]
        carve = lambda a, z: (band_db(sm, sr, a, z, 1800, 2700) - band_db(raw, sr, a, z, 1800, 2700)) - (band_db(sm, sr, a, z, 250, 600) - band_db(raw, sr, a, z, 250, 600))
        under = [carve(a, z) for a, z in inside if z - a > 0.5]
        free = [carve(a, z) for a, z in gaps if z - a > 0.3]
        report["voice"] = {"under": under, "free": free, "regions": len(regions), "duration": D}
        if h.check(len(under) >= 3, f"phrases to measure under: {len(under)}"):
            h.check(-6.5 < float(np.median(under)) < -3, f"under a phrase the score is carved at 2.2 kHz against 400 Hz: {np.median(under):.2f} dB")
        if free:
            h.check(abs(float(np.median(free))) < 2.5, f"in a breath it is not: {np.median(free):.2f} dB")
        q.close()

    # ── a loop ──
    lp = h.open(h.scene(LOOP, "genre_loop"))
    L = lp.eval("() => ({ tempo: Reel.audio.session.tempo, D: Reel.DURATION, loop: Reel.audio.session.genreScore.loop, chords: Reel.audio.describe().genre.chords })")
    bars = L["D"] * L["tempo"] / 240
    h.near(bars, round(bars), 1e-6, "the loop is whole bars")
    h.check(L["loop"] and L["chords"][-1] != L["chords"][0], f"its last bar turns back to the first: {L['chords']}")
    sr, lm = lp.audio({"stem": "music"})
    x = lm.mean(axis=1)
    n = int(round(L["D"] * sr))
    x = x[:n]
    step = abs(float(x[0] - x[-1]))
    local = float(np.abs(np.diff(np.concatenate([x[-2400:], x[:2400]]))).max())
    tail = 20 * np.log10(np.sqrt(np.mean(x[-4800:] ** 2)) + 1e-12) - 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-12)
    report["loop"] = {"bars": bars, "step": step, "local": local, "tailDb": tail, "seam": lp.eval("() => Reel.audio.seam ? Reel.audio.seam() : null")}
    h.check(step <= local + 1e-3, f"the seam steps {step:.5f}, the samples around it at most {local:.5f}")
    h.check(tail > -12, f"the music runs through the seam (its last 0.1 s is {tail:.1f} dB against the loop)")
    out = h.root / "out" / "selftest" / "genres"
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(json.dumps(report, indent=1, default=float), encoding="utf-8")
