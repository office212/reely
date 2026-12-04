#!/usr/bin/env python3
"""
analyze.py — `reely analyze`: what the soundtrack does, frame by frame, for pictures that answer it (modules/reactive.js).

    reely analyze videos/x.scene.js              bounce the mix and every stem → videos/x.audio.json (reely-audio/1)
    reely analyze videos/x.scene.js --mix-only   the mix alone (a quarter of the time; S.audio.level('music') then fails)
    reely analyze videos/x.scene.js --columns 8  more waveform columns per frame (default 4)

The page bounces its own soundtrack offline, exactly as `reely render` records it (Reel.audio.bounce: the mix normalised
and limited; each stem — music, fx, voice, bed — alone at the mix's gain, before the limiter). Nothing is recorded and no
frame is drawn. Per frame k (the instant k / fps, a window of 2048 samples centred on it) and per stream:

  level   RMS loudness                                        ┐ 0…1, divided by the stream's largest value (stored as
  bass    RMS of the band under 250 Hz                        │ `scale`: level × scale.level is the RMS in full scale)
  mid     RMS of 250 Hz – 2 kHz                               │ and quantised to a byte
  high    RMS above 2 kHz                                     │
  onset   spectral flux (log magnitude, rising bins only)     ┘ above its own mean over ±3 frames
  wave    `columns` min / max pairs of the samples between frame k and k + 1, in −1…1 of the stream's peak (a signed byte)

A stream that is silent throughout is stored as { silent: true }. The file carries an `audioSignature`: a hash of the
soundtrack it was measured on — the event list the page composes (notes, effects, cues, the mix, its lanes, the duck,
the scene timings) and the bytes of the narration and the music file. build.py refuses an analysis whose signature is
not the soundtrack's any more, and says to run this again. `//@analysis x.audio.json` embeds it in the page.

Exit codes: 0 written · 1 the bounce failed · 2 cannot run (no such file, the video does not build).
"""
import argparse
import base64
import json
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "the soundtrack frame by frame — level, bass / mid / high, onsets, waveform of the mix and every stem → <name>.audio.json (//@analysis)"

FORMAT = "reely-audio/1"
FPS = 24
COLUMNS = 4  # waveform min / max pairs per frame: 96 a second at 24 fps
N_FFT = 2048
BANDS = {"bass": (20.0, 250.0), "mid": (250.0, 2000.0), "high": (2000.0, 16000.0)}
STEMS = ("music", "fx", "voice", "bed")
SILENT_PEAK = 4 / 32768  # a stream whose peak stays under four 16-bit steps (−78 dBFS: the bounce's dither) is silent
GAMMA = 1000.0  # log compression of the magnitudes for the flux (relative to the stream's loudest bin)
ONSET_MEAN = 3  # the flux's local mean: ±3 frames


# ── pure measurements (tests/unit/analyze_test.py) ─────────────────────────
def frame_count(duration, fps=FPS):
    """Frames k = 0 … floor(D · fps): the instants k / fps the video shows, its last one included."""
    return int(duration * fps + 1e-6) + 1


def windows(mono, sr, fps, frames, n=N_FFT, wrap=False):
    """[frames, n] windows of `mono` centred on k / fps (zero padded, or wrapped around for a loop)."""
    import numpy as np
    hop = sr / fps
    half = n // 2
    total = len(mono)
    centres = np.round(np.arange(frames) * hop).astype(np.int64)
    idx = centres[:, None] + np.arange(-half, n - half)[None, :]
    if wrap and total:
        return mono[idx % total]
    pad = np.concatenate([np.zeros(half, mono.dtype), mono, np.zeros(n, mono.dtype)])
    return pad[np.clip(idx + half, 0, len(pad) - 1)]


def features(x, sr, duration, fps=FPS, columns=COLUMNS, wrap=False):
    """
    x: float [n] or [n, channels] in −1…1 → { silent } or { scale: {…}, level, bass, mid, high, onset: float [frames] in
    0…1, wave: float [frames, columns, 2] in −1…1 } (see the module's docstring).
    """
    import numpy as np
    mono = x.astype(np.float64)
    if mono.ndim == 2:
        mono = mono.mean(axis=1)
    frames = frame_count(duration, fps)
    peak = float(np.max(np.abs(mono))) if len(mono) else 0.0
    if peak < SILENT_PEAK:
        return {"silent": True}
    seg = windows(mono, sr, fps, frames, wrap=wrap)
    rms = np.sqrt(np.mean(seg * seg, axis=1))
    spec = np.abs(np.fft.rfft(seg * np.hanning(N_FFT)[None, :], axis=1))
    freqs = np.fft.rfftfreq(N_FFT, 1.0 / sr)
    out = {"level": rms}
    for name, (lo, hi) in BANDS.items():
        sel = (freqs >= lo) & (freqs < hi)
        out[name] = np.sqrt(np.sum(spec[:, sel] ** 2, axis=1) / N_FFT)
    top = float(spec.max()) or 1.0
    logm = np.log1p(GAMMA * spec / top)
    prev = np.roll(logm, 1, axis=0) if wrap else np.vstack([logm[:1], logm[:-1]])
    flux = np.sum(np.maximum(0.0, logm - prev), axis=1)
    k = 2 * ONSET_MEAN + 1
    padded = np.pad(flux, ONSET_MEAN, mode="wrap" if wrap else "edge")
    mean = np.convolve(padded, np.ones(k) / k, mode="valid")
    out["onset"] = np.maximum(0.0, flux - mean)
    # the waveform: `columns` slices of every frame's interval [k / fps, (k + 1) / fps)
    hop = sr / fps
    edges = np.round(np.arange(frames * columns + 1) * hop / columns).astype(np.int64)
    n = len(mono)
    lo_hi = np.zeros((frames * columns, 2))
    for c in range(frames * columns):
        a, b = edges[c], max(edges[c] + 1, edges[c + 1])
        if wrap:
            part = mono[np.arange(a, b) % n]
        else:
            part = mono[min(a, n):min(b, n)]
        if len(part):
            lo_hi[c] = (part.min(), part.max())
    scale = {}
    for f in ("level", "bass", "mid", "high", "onset"):
        m = float(out[f].max())
        scale[f] = m
        out[f] = out[f] / m if m > 0 else out[f] * 0
    scale["wave"] = peak
    out["wave"] = (lo_hi / peak).reshape(frames, columns, 2)
    out["scale"] = scale
    return out


def encode(feat):
    """features() → the JSON stream: bytes as base64 (u8 0…255 for the features, i8 −127…127 for the waveform)."""
    import numpy as np
    if feat.get("silent"):
        return {"silent": True}
    st = {"scale": {k: float(f"{v:.6g}") for k, v in feat["scale"].items()}}
    for f in ("level", "bass", "mid", "high", "onset"):
        st[f] = base64.b64encode(np.round(np.clip(feat[f], 0, 1) * 255).astype(np.uint8).tobytes()).decode("ascii")
    st["wave"] = base64.b64encode(np.round(np.clip(feat["wave"], -1, 1) * 127).astype(np.int8).tobytes()).decode("ascii")
    return st


def decode(st, frames, columns):
    """The inverse of encode (tests, `reely tension`): { level: float [frames] 0…1, …, wave: [frames, columns, 2] } or None (silent)."""
    import numpy as np
    if st.get("silent"):
        return None
    out = {f: np.frombuffer(base64.b64decode(st[f]), dtype=np.uint8).astype(np.float64) / 255 for f in ("level", "bass", "mid", "high", "onset")}
    out["wave"] = np.frombuffer(base64.b64decode(st["wave"]), dtype=np.int8).astype(np.float64).reshape(frames, columns, 2) / 127
    out["scale"] = st["scale"]
    return out


def manifest(scene_name, signature, duration, sr, streams, fps=FPS, columns=COLUMNS, stats=None):
    """The reely-audio/1 document."""
    return {
        "format": FORMAT,
        "scene": scene_name,
        "audioSignature": signature,
        "fps": fps,
        "frames": frame_count(duration, fps),
        "columns": columns,
        "duration": round(duration, 6),
        "sampleRate": sr,
        "bands": {k: list(v) for k, v in BANDS.items()},
        "lufs": (stats or {}).get("lufs"),
        "streams": streams,
    }


def dumps(m):
    """Compact JSON, one stream per line (a diff names the stream that moved)."""
    head = {k: v for k, v in m.items() if k != "streams"}
    body = ",\n".join(f"  {json.dumps(k)}: {json.dumps(v, separators=(',', ':'))}" for k, v in m["streams"].items())
    return json.dumps(head, separators=(", ", ": "))[:-1] + ', "streams": {\n' + body + "\n}}\n"


# ── the run ────────────────────────────────────────────────────────────────
def bounce_all(html, chrome=None, mix_only=False, say=print):
    """Open the built page and bounce → (stats of the mix, {stream: (sr, float [n, ch])})."""
    import record
    from playwright.sync_api import sync_playwright
    from tools._harness import Player, read_wav
    out = {}
    with sync_playwright() as pw:
        br = record.launch(pw, chrome)
        try:
            page, errs = record.open_player(br, html, "auto")
            p = Player(page, errs, html)
            t0 = time.time()
            stats, data = p.audio_bytes()
            out["mix"] = read_wav(data)
            say(f"  bounced the mix in {time.time() - t0:.1f} s ({stats.get('lufs')} LUFS)")
            if not mix_only:
                for bus in STEMS:
                    t0 = time.time()
                    st, data = p.audio_bytes({"stem": bus})
                    out[bus] = read_wav(data)
                    say(f"  bounced the {bus} stem in {time.time() - t0:.1f} s" + (" (silent)" if st.get("silent") else ""))
            if p.errors:
                raise RuntimeError(f"page error: {p.errors[0][:300]}")
            p.close()
        finally:
            br.close()
    return stats, out


def run(a):
    import build as builder
    scene = Path(a.scene)
    if not scene.is_file() or not scene.name.endswith(".scene.js"):
        print(f"reely analyze: no such scene file {a.scene}", file=sys.stderr)
        return 2
    stem = re.sub(r"\.scene$", "", scene.stem)
    target = Path(a.out) if a.out else scene.parent / f"{stem}.audio.json"
    rep = {}
    try:
        html = builder.build(scene, quiet=True, report=rep, signature=True, analysis_pass=True, out_dir=a.build_dir)
    except builder.BuildError as e:
        probs = e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]
        print("reely analyze: the video does not build:\n  " + "\n  ".join(probs), file=sys.stderr)
        return 2
    sig = rep.get("audioSignature")
    if not sig:
        print("reely analyze: the soundtrack could not be composed in node (is node installed?) — its signature is what build.py checks the file against", file=sys.stderr)
        return 2
    meta = builder.parse_meta(scene.read_text(encoding="utf-8"))
    loop = meta.get("loop") == "on"
    print(f"analyze · {scene} · bouncing the soundtrack{' (the mix only)' if a.mix_only else ' and its stems'}")
    try:
        stats, audio = bounce_all(html, a.chrome, a.mix_only)
    except Exception as e:  # noqa: BLE001 - one line, the reason, exit 1
        print(f"reely analyze: the bounce failed — {str(e).splitlines()[0] if str(e) else type(e).__name__}", file=sys.stderr)
        return 1
    sr, mix = audio["mix"]
    duration = float(stats.get("duration") or len(mix) / sr)
    streams = {}
    for name, (rate, x) in audio.items():
        streams[name] = encode(features(x, rate, duration, a.fps, a.columns, wrap=loop))
    m = manifest(scene.name, sig, duration, sr, streams, a.fps, a.columns, stats)
    text = dumps(m)
    target.write_text(text, encoding="utf-8")
    live = [k for k, v in streams.items() if not v.get("silent")]
    print(f"  {m['frames']} frames at {a.fps} fps · streams {', '.join(live)}" + (f" · silent: {', '.join(k for k in streams if k not in live)}" if len(live) < len(streams) else ""))
    print(f"✓ {target}  ({len(text.encode('utf-8')) / 1024:,.1f} KB)  audioSignature {sig[:12]}…")
    have = meta.get("analysis")
    if have != target.name and target.parent.resolve() == scene.parent.resolve():
        print(f"  → add  //@analysis {target.name}  to {scene.name}" + (f" (it names {have} now)" if have else ""))
    return 0


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely analyze", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("scene", help="a scene file")
    ap.add_argument("--out", help="where the analysis goes (default: <name>.audio.json next to the scene file)")
    ap.add_argument("--fps", type=int, default=FPS, help=f"frames per second of the analysis (default {FPS}: the recorder's)")
    ap.add_argument("--columns", type=int, default=COLUMNS, help=f"waveform min / max pairs per frame (default {COLUMNS})")
    ap.add_argument("--mix-only", action="store_true", help="bounce the mix alone (no stems: S.audio readers of a bus then fail)")
    ap.add_argument("--chrome", help="the Chromium to use (default: $REELY_CHROME, then record.py's search)")
    ap.add_argument("--build-dir", help=argparse.SUPPRESS)
    a = ap.parse_args(argv)
    if not 1 <= a.columns <= 64:
        print("reely analyze: --columns must be 1…64", file=sys.stderr)
        return 2
    if a.fps not in (12, 24, 25, 30):
        print("reely analyze: --fps must be 12, 24, 25 or 30", file=sys.stderr)
        return 2
    try:
        import build as builder
        builder.console()
    except Exception:  # noqa: BLE001
        pass
    return run(a)


if __name__ == "__main__":
    sys.exit(main())
