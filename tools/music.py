"""
music.py — `reely music`: the genre scores (modules/musicgenres.js, modules/instruments.js) without a video.

    reely music list                                         the genres, the instruments and the kits
    reely music demo --genre lofi --seconds 20 --out x.wav   one score → a WAV (−16 LUFS, −1 dBFS), with what was composed
        [--key D | Am] [--tempo 84] [--energy 0.6] [--seed 1] [--loop] [--feel trap] [--swing 0.2] [--scale dorian]
        [--lead epiano] [--bass 808] [--drums lofi | none] [--chords piano] [--pad strings] [--arp harp]
        [--progression "Am F C G"] [--melody "E4 q, G4 e, A4 h"] [--motif "…"]
    reely music sheet [--seconds 30] [--only lofi,trap] [--out DIR] [--check]
                                                             every genre → out/music/<genre>.wav, measured: tempo, key,
                                                             LUFS, peak, spectral balance, onset density, how many onsets
                                                             sit on the sixteenth grid → sheet.latest.json, sheet.latest.png
                                                             (spectrograms) and a table; --check: exit 1 when a genre misses
                                                             its targets or two genres measure alike

Everything is synthesised offline by Node from the same two files the page uses (no browser, no samples, no network):
the same options give the same WAV, byte for byte.
"""
import argparse
import json
import math
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

HELP = "genre music without a video: list (genres, instruments) · demo --genre lofi --seconds 20 --out x.wav · sheet (every genre measured: tempo, key, LUFS, balance, onsets)"
RENDER = ROOT / "tools" / "music_render.js"
PARTS = ("lead", "bass", "drums", "chords", "pad", "arp")
# The onset bounds are calibrated on this file's own detector (it hears the strong onsets: a hat under a chord is not one).
# What every genre must hit (sheet --check, tests/unit/music_test.py). Loudness and peak are the render's own targets;
# the balance bounds say what a genre is: shares of the K-unweighted power under 200 Hz / 200 Hz–2 kHz / over 2 kHz.
LUFS, LUFS_TOL, PEAK_MAX = -16.0, 0.5, -0.9
TARGETS = {  # genre: (low share min…max, high share min…max, onsets a second min…max)
    "lofi": ((0.25, 0.75), (0.002, 0.06), (2.0, 9.0)),
    "pop": ((0.2, 0.7), (0.02, 0.3), (3.0, 14.0)),
    "corporate": ((0.15, 0.7), (0.02, 0.3), (3.5, 14.0)),
    "cinematic": ((0.3, 0.85), (0.003, 0.15), (0.8, 9.0)),
    "synthwave": ((0.2, 0.7), (0.02, 0.3), (2.5, 16.0)),
    "house": ((0.3, 0.8), (0.02, 0.3), (4.0, 16.0)),
    "trap": ((0.4, 0.9), (0.01, 0.25), (3.5, 16.0)),
    "acoustic": ((0.1, 0.6), (0.01, 0.3), (3.0, 12.0)),
    "funk": ((0.2, 0.7), (0.02, 0.3), (5.0, 16.0)),
    "ambient": ((0.15, 0.8), (0.0005, 0.08), (0.3, 5.0)),
    "chiptune": ((0.05, 0.6), (0.03, 0.5), (6.0, 20.0)),
    "orchestral": ((0.15, 0.7), (0.005, 0.2), (1.5, 12.0)),
}
MIN_DISTANCE = 0.35  # two genres closer than this on the feature vector measure alike
KS_MAJOR = np.array([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88])
KS_MINOR = np.array([6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17])
PC = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]


class MusicError(Exception):
    pass


def node(*args):
    try:
        got = subprocess.run(["node", str(RENDER), *args], capture_output=True, text=True, check=False)
    except FileNotFoundError:
        raise MusicError("node is not installed (the genre score is rendered by Node)") from None
    if got.returncode:
        raise MusicError(got.stderr.strip() or "tools/music_render.js failed")
    return json.loads(got.stdout)


def catalog():
    return node("list")


def render(music, seconds=20.0, out=None, seed=1, loop=False, level=None):
    """One score → the composed description (and the WAV at `out`). `music`: the scene file's `music` keys."""
    spec = {"music": music, "seconds": seconds, "seed": seed, "loop": bool(loop), "out": str(out) if out else None}
    if level is not None:
        spec["level"] = level
    return node("render", json.dumps(spec))


def read_wav(path):
    with wave.open(str(path), "rb") as w:
        sr, ch, n = w.getframerate(), w.getnchannels(), w.getnframes()
        x = np.frombuffer(w.readframes(n), dtype="<i2").astype(np.float64).reshape(-1, ch) / 32768.0
    return x, sr


# ══════════════════════════ measuring ═══════════════════════════════════════
def lufs(x, sr):
    """Integrated loudness (BS.1770: K-weighting, 400 ms blocks, both gates)."""
    from tools import mixqa
    kw = mixqa.k_weight(x, sr)
    p = np.sum(kw * kw, axis=1)
    blk, hop = int(0.4 * sr), int(0.1 * sr)
    z = np.array([p[s:s + blk].mean() for s in range(0, max(1, len(p) - blk + 1), hop)])
    lk = lambda v: -0.691 + 10 * np.log10(v + 1e-20)  # noqa: E731
    z = z[lk(z) > -70]
    if not len(z):
        return float("-inf")
    z = z[lk(z) > lk(z.mean()) - 10]
    return float(lk(z.mean()))


def stft(m, sr, n=4096, hop=1024):
    win = np.hanning(n)
    frames = 1 + max(0, (len(m) - n) // hop)
    idx = np.arange(n)[None, :] + hop * np.arange(frames)[:, None]
    return np.abs(np.fft.rfft(m[idx] * win, axis=1)), np.fft.rfftfreq(n, 1 / sr)


def balance(x, sr):
    """Shares of the power under 200 Hz, 200 Hz–2 kHz and above, and the spectral centroid (Hz)."""
    m = x.mean(axis=1)
    S, f = stft(m, sr)
    P = (S * S).sum(axis=0)
    tot = P.sum() + 1e-20
    return {"low": float(P[f < 200].sum() / tot), "mid": float(P[(f >= 200) & (f < 2000)].sum() / tot), "high": float(P[f >= 2000].sum() / tot),
            "centroid": float((P * f).sum() / tot)}


BANDS = [40, 80, 160, 320, 640, 1280, 2560, 5120, 12000]


def profile(x, sr):
    """The long-term spectrum in eight octave bands (dB under the whole), and the short-term level's range (dB, p95 − p10)."""
    S, f = stft(x.mean(axis=1), sr)
    P = (S * S).sum(axis=0)
    tot = P.sum() + 1e-20
    bands = [round(10 * math.log10(P[(f >= a) & (f < b)].sum() / tot + 1e-9), 2) for a, b in zip(BANDS, BANDS[1:])]
    n = int(0.4 * sr)
    lv = np.array([10 * math.log10((x[i:i + n] ** 2).mean() + 1e-12) for i in range(0, len(x) - n, n // 4)])
    lv = lv[lv > lv.max() - 40]
    return bands, round(float(np.percentile(lv, 95) - np.percentile(lv, 10)), 2)


def third(x, sr, tonic):
    """Minor against major: the chroma on the tonic's minor third less that on its major third, over their sum (−1…1)."""
    c = chroma_of(x, sr)
    c = c - c.min()
    a, b = c[(tonic + 3) % 12], c[(tonic + 4) % 12]
    return float((a - b) / (a + b + 1e-20))


def onsets(x, sr, hop=256, n=1024):
    """Onset times (s) by spectral flux: positive change of the log spectrum, peaks over a moving median."""
    m = x.mean(axis=1)
    S, _ = stft(m, sr, n, hop)
    L = np.log1p(200 * S)
    flux = np.maximum(0, L[1:] - L[:-1]).sum(axis=1)
    flux = flux / (flux.max() + 1e-12)
    w = int(0.1 * sr / hop)
    out = []
    for i in range(1, len(flux) - 1):
        a, b = max(0, i - w), min(len(flux), i + w + 1)
        if flux[i] > flux[i - 1] and flux[i] >= flux[i + 1] and flux[i] > np.median(flux[a:b]) * 1.5 + 0.04:
            if not out or (i - out[-1]) * hop / sr > 0.05:
                out.append(i)
    return [(i + 1) * hop / sr + n / 2 / sr for i in out], flux


def tempo_of(x, sr, lo=55, hi=190):
    """The tempo (BPM): the lag whose multiples the onset strength's autocorrelation agrees on (a comb over four periods)."""
    _, flux = onsets(x, sr)
    hop = 256
    f = flux - flux.mean()
    ac = np.correlate(f, f, "full")[len(f) - 1:]
    ac = ac / (ac[0] + 1e-12)
    best = (None, -np.inf)
    for bpm in np.arange(lo, hi, 0.05):
        lag = 60 / bpm * sr / hop
        pos = lag * np.arange(1, 5)
        pos = pos[pos < len(ac) - 1]
        if not len(pos):
            continue
        i0 = pos.astype(int)
        v = float((ac[i0] * (1 - (pos - i0)) + ac[i0 + 1] * (pos - i0)).mean())
        if v > best[1]:
            best = (float(bpm), v)
    return best[0]


def chroma_of(x, sr):
    """Twelve pitch classes' weight, 100 Hz – 1.6 kHz, each frame log-compressed so one loud note is not the whole key."""
    m = x.mean(axis=1)
    S, f = stft(m, sr, 8192, 2048)
    use = (f > 100) & (f < 1600)
    pcs = np.round(12 * np.log2(f[use] / 440.0) + 69).astype(int) % 12
    C = np.zeros((len(S), 12))
    for pc in range(12):
        C[:, pc] = (S[:, use][:, pcs == pc] ** 2).sum(axis=1)
    C = np.log1p(C / (C.max() + 1e-20) * 1000)
    return C.sum(axis=0)


def key_of(x, sr):
    """The key by a chromagram against the Krumhansl–Schmuckler profiles → (name, correlation)."""
    chroma = chroma_of(x, sr)
    best = (None, -2.0)
    for pc in range(12):
        for name, prof in (("", KS_MAJOR), ("m", KS_MINOR)):
            c = float(np.corrcoef(np.roll(prof, pc), chroma)[0, 1])
            if c > best[1]:
                best = (PC[pc] + name, c)
    return best


def in_scale(x, sr, scale):
    """The share of the chroma's weight on the notes of `scale` (pitch classes), against 7/12 for noise."""
    c = chroma_of(x, sr)
    c = c - c.min()
    return float(c[list(scale)].sum() / (c.sum() + 1e-20))


def key_pcs(k):
    minor = k.endswith("m")
    root = PC.index(k[:-1] if minor else k)
    return frozenset((root + s) % 12 for s in ([0, 2, 3, 5, 7, 8, 10] if minor else [0, 2, 4, 5, 7, 9, 11]))


def relative(a, b):
    """Do two key names share their notes (C and Am) or are they the same?"""
    return key_pcs(a) == key_pcs(b)


def grid_share(found, step, tol=0.03, swing=0.0, lag=0.0):
    """The share of measured onsets within `tol` of a sixteenth line (an odd sixteenth may be late by `swing` of a step)."""
    if not found:
        return 0.0
    hit = 0
    for t in found:
        k = round(t / step)
        lines = [k * step, k * step + swing * step, (k - 1) * step + swing * step]
        hit += min(abs(t - q - d) for q in lines for d in (0.0, lag)) <= tol
    return hit / len(found)


def measure(path, info=None):
    """Everything the sheet says about one WAV. `info`: what was composed (tempo, key, swing, the score's onsets)."""
    x, sr = read_wav(path)
    bal = balance(x, sr)
    found, _ = onsets(x, sr)
    key, kc = key_of(x, sr)
    m, s = (x[:, 0] + x[:, 1]) / 2, (x[:, 0] - x[:, 1]) / 2
    out = {"file": str(path), "seconds": round(len(x) / sr, 3), "lufs": round(lufs(x, sr), 2), "peakDb": round(20 * math.log10(np.abs(x).max() + 1e-12), 2),
           "clipped": int((np.abs(x) >= 32767 / 32768).sum()), "tempo": tempo_of(x, sr), "key": key, "keyFit": round(kc, 3),
           "low": round(bal["low"], 4), "mid": round(bal["mid"], 4), "high": round(bal["high"], 4), "centroid": round(bal["centroid"], 1),
           "onsets": round(len(found) / (len(x) / sr), 2), "width": round(float(np.sqrt((s * s).mean() / ((m * m).mean() + 1e-20))), 3)}
    out["bands"], out["range"] = profile(x, sr)
    if out["tempo"]:
        out["tempo"] = round(out["tempo"], 2)
    if info:
        step = 60 / info["tempo"] / 4
        # the share of the measured onsets that are a written note (within 30 ms), else on a sixteenth line
        wrote = np.array(info.get("onsets") or [0.0])
        near = [float(np.abs(wrote - t).min()) <= 0.03 for t in found]
        loose = [grid_share([t], step, swing=info.get("swing") or 0.0, lag=info.get("lag") or 0.0) for t in found]
        out["grid"] = round(sum(1 for a, b in zip(near, loose) if a or b) / max(1, len(found)), 3)
        out["third"] = round(third(x, sr, info.get("tonic") or 0), 3)
        # the tempo as written, when the measurement is it or a simple multiple (half-time and double-time feels)
        if out["tempo"]:
            ratios = [0.5, 2 / 3, 0.75, 1, 4 / 3, 1.5, 2]
            r = min(ratios, key=lambda q: abs(out["tempo"] / (info["tempo"] * q) - 1))
            out["tempoRatio"] = r
            out["tempoOk"] = abs(out["tempo"] / (info["tempo"] * r) - 1) < 0.03
        # the key: the measured key's notes are the written scale's (a mode shares six of seven with its major or minor),
        # and the written scale holds most of the chroma
        scale = frozenset(info.get("scale") or key_pcs(info["key"]))
        out["inScale"] = round(in_scale(x, sr, scale), 3)
        out["keyOk"] = len(key_pcs(key) & scale) >= 6 and out["inScale"] >= 0.75
        if info.get("loop"):
            n = min(len(x), int(0.05 * sr))
            step_ = float(np.abs(x[0] - x[-1]).max())
            local = float(np.abs(np.diff(np.concatenate([x[-n:], x[:n]]), axis=0)).max())
            out["seam"] = {"step": round(step_, 5), "localMax": round(local, 5), "ok": step_ <= local + 1 / 32768}
    return out


def features(m):
    """The vector two genres are told apart by: the spectrum's shape in octave bands, how busy, how wide, how fast, how
    dynamic, major or minor (each term scaled to about 0…1)."""
    b = np.clip(np.array(m["bands"]), -50, 0) / 25
    return np.concatenate([b, [m["onsets"] / 8, m["width"] * 1.5, math.log2((m.get("authoredTempo") or m["tempo"] or 100) / 60), m["range"] / 12, m.get("third", 0) * 0.5]])


def spectrogram_png(rows, path, seconds):
    """One strip per genre: its log spectrogram (60 Hz–12 kHz) with the name and the numbers."""
    from PIL import Image, ImageDraw
    W, H, pad = 1100, 96, 4
    img = Image.new("RGB", (W + 250, (H + pad) * len(rows) + pad), (16, 18, 24))
    d = ImageDraw.Draw(img)
    for r, m in enumerate(rows):
        x, sr = read_wav(m["file"])
        S, f = stft(x.mean(axis=1), sr, 2048, 512)
        edges = np.geomspace(60, 12000, H + 1)
        bands = np.stack([S[:, (f >= edges[k]) & (f < edges[k + 1])].mean(axis=1) if ((f >= edges[k]) & (f < edges[k + 1])).any() else np.zeros(len(S)) for k in range(H)], axis=1)
        db = 20 * np.log10(bands + 1e-6)
        db = np.clip((db - db.max() + 70) / 70, 0, 1)
        cols = np.linspace(0, len(db) - 1, W).astype(int)
        pic = (db[cols].T[::-1] ** 1.3)
        rgb = np.stack([np.clip(pic * 2.2 - 0.6, 0, 1), np.clip(pic * 1.6 - 0.15, 0, 1) * 0.9, np.clip(0.25 + pic * 1.2, 0, 1) * (0.35 + 0.65 * pic)], axis=2)
        y = pad + r * (H + pad)
        img.paste(Image.fromarray((rgb * 255).astype(np.uint8)), (250, y))
        d.text((8, y + 6), m["genre"], fill=(240, 240, 240))
        d.text((8, y + 24), f"{m['authoredTempo']:g} BPM  {m['authoredKey']}  →  {m['tempo']} · {m['key']}", fill=(170, 180, 200))
        d.text((8, y + 42), f"{m['lufs']} LUFS  peak {m['peakDb']} dB", fill=(170, 180, 200))
        d.text((8, y + 60), f"low {m['low']:.2f} mid {m['mid']:.2f} high {m['high']:.3f}", fill=(170, 180, 200))
        d.text((8, y + 78), f"{m['onsets']} onsets/s  grid {m.get('grid', 0):.2f}", fill=(170, 180, 200))
    img.save(path)


def check(rows):
    """→ the list of failures: a genre off its loudness, peak or balance, or two genres that measure alike."""
    bad = []
    for m in rows:
        g = m["genre"]
        if abs(m["lufs"] - LUFS) > LUFS_TOL:
            bad.append(f"{g}: {m['lufs']} LUFS, not {LUFS} ± {LUFS_TOL}")
        if m["peakDb"] > PEAK_MAX or m["clipped"]:
            bad.append(f"{g}: peak {m['peakDb']} dBFS ({m['clipped']} samples at full scale) — over {PEAK_MAX}")
        t = TARGETS.get(g)
        if t:
            for name, (lo, hi), v in (("low share", t[0], m["low"]), ("high share", t[1], m["high"]), ("onsets a second", t[2], m["onsets"])):
                if not lo <= v <= hi:
                    bad.append(f"{g}: {name} {v} is outside {lo}–{hi}")
        if m.get("tempoOk") is False:
            bad.append(f"{g}: measured {m['tempo']} BPM, written {m['authoredTempo']}")
        if m.get("keyOk") is False:
            bad.append(f"{g}: measured key {m['key']}, written {m['authoredKey']}")
        if m.get("grid", 1) < (0.7 if m.get("vinyl") else 0.8):  # vinyl crackle is heard as onsets the score never wrote
            bad.append(f"{g}: only {m['grid']:.0%} of the measured onsets sit on the sixteenth grid")
    for i, a in enumerate(rows):
        for b in rows[i + 1:]:
            dist = float(np.linalg.norm(features(a) - features(b)))
            if dist < MIN_DISTANCE:
                bad.append(f"{a['genre']} and {b['genre']} measure alike (distance {dist:.2f} < {MIN_DISTANCE})")
    return bad


def sheet(out_dir, seconds=30.0, only=None, seed=1):
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    rows = []
    for g in [x["name"] for x in catalog()["genres"]]:
        if only and g not in only:
            continue
        f = out_dir / f"{g}.wav"
        info = render({"genre": g}, seconds, f, seed)
        m = measure(f, info)
        m.update({"genre": g, "vinyl": bool(info.get("vinyl")), "authoredTempo": info["tempo"], "authoredKey": info["key"], "renderMs": info["renderMs"], "sections": [s["name"] for s in info["sections"]],
                  "instruments": info["instruments"]})
        rows.append(m)
    return rows


def table(rows):
    head = "genre       tempo (meas.)   key (meas.)   LUFS    peak   low   mid   high   centroid  onsets/s  grid  width  render"
    lines = [head]
    for m in rows:
        lines.append(f"{m['genre']:<11} {m['authoredTempo']:>5g} ({m['tempo']:>6}) {m['authoredKey']:>4} ({m['key']:>3})   {m['lufs']:>6} {m['peakDb']:>6}  {m['low']:.2f}  {m['mid']:.2f}  {m['high']:.3f}  {m['centroid']:>7.0f}  {m['onsets']:>7}  {m.get('grid', 0):.2f}  {m['width']:.2f}  {m['renderMs'] / 1000:.1f} s")
    return "\n".join(lines)


def main(argv=None):
    p = argparse.ArgumentParser(prog="reely music", description=HELP)
    sub = p.add_subparsers(dest="cmd")
    sub.add_parser("list", help="the genres, the instruments and the kits").add_argument("--json", action="store_true")
    q = sub.add_parser("demo", help="one genre score → a WAV")
    q.add_argument("--genre", required=True)
    q.add_argument("--seconds", type=float, default=20.0)
    q.add_argument("--out", default=None)
    for k in ("key", "feel", "scale", "progression", "melody", "motif") + PARTS:
        q.add_argument("--" + k)
    for k in ("tempo", "energy", "swing"):
        q.add_argument("--" + k, type=float)
    q.add_argument("--seed", type=int, default=1)
    q.add_argument("--loop", action="store_true")
    q.add_argument("--json", action="store_true")
    q = sub.add_parser("sheet", help="every genre → a WAV and its measurements")
    q.add_argument("--seconds", type=float, default=30.0)
    q.add_argument("--only")
    q.add_argument("--out", default=str(ROOT / "out" / "music"))
    q.add_argument("--seed", type=int, default=1)
    q.add_argument("--check", action="store_true")
    a = p.parse_args(argv)
    try:
        if a.cmd == "list":
            c = catalog()
            if a.json:
                print(json.dumps(c, indent=1))
                return 0
            print("genres (//@music genre=<name>, or music: { genre }):")
            for g in c["genres"]:
                i = g["instruments"]
                print(f"  {g['name']:<11} {g['tempo']:>3} BPM {g['mode']:<10} {g['about']}")
                print(f"  {'':<11} {' · '.join(f'{k} {i[k]}' for k in ('chords', 'pad', 'bass', 'lead', 'arp', 'drums') if i.get(k))}")
            print("\ninstruments (music: { instruments: { lead: '…' } }):")
            for i in c["instruments"]:
                print(f"  {i['name']:<10} {'/'.join(i['roles']):<18} {i['about']}")
            print("\nkits (music: { instruments: { drums: '…' } }):")
            for k in c["kits"]:
                print(f"  {k['name']:<10} {k['about']}")
            return 0
        if a.cmd == "demo":
            music = {"genre": a.genre}
            for k in ("key", "feel", "scale", "progression", "melody", "motif", "tempo", "energy", "swing"):
                if getattr(a, k) is not None:
                    music[k] = getattr(a, k)
            inst = {k: (False if getattr(a, k) in ("none", "off", "false") else getattr(a, k)) for k in PARTS if getattr(a, k) is not None}
            if inst:
                music["instruments"] = inst
            out = Path(a.out or f"{a.genre}.wav")
            out.parent.mkdir(parents=True, exist_ok=True)
            info = render(music, a.seconds, out, a.seed, a.loop)
            m = measure(out, info)
            if a.json:
                print(json.dumps({"composed": info, "measured": m}, indent=1))
                return 0
            print(f"✓ {out}  {m['seconds']} s · {info['genre']}{' (feel ' + info['feel'] + ')' if info['feel'] != info['genre'] else ''} · {info['key']} {info['mode']} · {info['tempo']:g} BPM · {info['bars']} bars"
                  f"{' · a loop' if info['loop'] else ''}")
            print("  sections  " + " · ".join(f"{s['name']} {s['bar'] + 1}" for s in info["sections"]))
            print("  chords    " + " ".join(info["chords"][:16]) + (" …" if len(info["chords"]) > 16 else ""))
            print("  plays     " + " · ".join(f"{k} {v}" for k, v in info["instruments"].items() if v))
            print(f"  measured  {m['lufs']} LUFS · peak {m['peakDb']} dBFS · tempo {m['tempo']} · key {m['key']} · low {m['low']:.2f} mid {m['mid']:.2f} high {m['high']:.3f} · {m['onsets']} onsets/s"
                  f" · {m.get('grid', 0):.0%} on the grid · rendered in {info['renderMs'] / 1000:.1f} s")
            if info["loop"]:
                print(f"  seam      step {m['seam']['step']} against {m['seam']['localMax']} nearby — {'closes' if m['seam']['ok'] else 'DOES NOT close'}")
            return 0
        if a.cmd == "sheet":
            out = Path(a.out)
            rows = sheet(out, a.seconds, set(a.only.split(",")) if a.only else None, a.seed)
            bad = check(rows) if not a.only else [b for b in check(rows) if "alike" not in b]
            (out / "sheet.latest.json").write_text(json.dumps({"format": "reely-music-sheet/1", "seconds": a.seconds, "seed": a.seed, "genres": rows, "failures": bad}, indent=1), encoding="utf-8")
            spectrogram_png(rows, out / "sheet.latest.png", a.seconds)
            print(table(rows))
            print(f"\n→ {out / 'sheet.latest.json'}, {out / 'sheet.latest.png'}, {len(rows)} WAVs")
            for b in bad:
                print("✗ " + b)
            if not bad:
                print("✓ every genre hits its loudness, peak and balance targets, and no two measure alike")
            return 1 if a.check and bad else 0
        p.print_help()
        return 2
    except MusicError as e:
        print(f"✗ {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
