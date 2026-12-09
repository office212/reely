#!/usr/bin/env python3
"""
sfx.py — `reely sfx`: the designed effects library (modules/sfx.js), to read, to hear and to measure.

    reely sfx list [--family ui] [--json]         every sound: family, length, where it hits, level, what it is
    reely sfx play <name> [--out x.wav]           one sound as a WAV (default out/sfx/<name>.wav)
               [--pitch 1.2] [--variation 2] [--key D] [--scale lydian] [--gain 1] [--repeat 4]
    reely sfx sheet [--family whoosh] [--out DIR] a contact sheet: every sound end to end → out/sfx/sheet.wav, a
                                                  spectrogram of each → sheet.png, and what each measures → sheet.json
    reely sfx palettes                            the four designed palettes, the materials and the cuts' own sounds

Everything is synthesised by Reel.synth in JavaScript — no sample files — and made here by the same code the page runs
(node, the unit tests' loader): the WAV holds the bytes a video plays, before the mix. `--repeat N` plays a sound N times
with the variations the engine deals round-robin, so you hear that a repeat never repeats itself. A tuned sound (♪)
follows --key / --scale as it follows //@music key= in a video.

MEASURES (sheet.json, per sound): peak (dBFS), loudness (RMS over the sound, dBFS), attack (ms from its start to 90 % of
its peak: an impact wants a few ms, a swell most of its length), centroid (Hz, the energy-weighted mean frequency: how
bright), the share of its energy in the voice's band (1–4 kHz) and, for a tuned sound, the cents its strongest partial is
off the nearest note of the key's scale.
"""
import argparse
import json
import math
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

HELP = "the designed effects library: list · play <name> --out x.wav · sheet (a WAV contact sheet + spectrograms) · palettes"
ROOT = Path(__file__).resolve().parent.parent
NODE = ROOT / "tools" / "_sfx.js"
NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
SCALES = {"major": [0, 2, 4, 5, 7, 9, 11], "minor": [0, 2, 3, 5, 7, 8, 10], "dorian": [0, 2, 3, 5, 7, 9, 10], "lydian": [0, 2, 4, 6, 7, 9, 11],
          "mixolydian": [0, 2, 4, 5, 7, 9, 10], "phrygian": [0, 1, 3, 5, 7, 8, 10], "harmonic": [0, 2, 3, 5, 7, 8, 11]}
KEYS = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5, "F#": 6, "Gb": 6, "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11}


def node(*args):
    r = subprocess.run(["node", str(NODE), *map(str, args)], capture_output=True, text=True, cwd=ROOT)
    if r.returncode != 0:
        raise SystemExit("✗ " + (r.stderr.strip().splitlines() or ["node failed"])[-1])
    return json.loads(r.stdout)


def library():
    """The library as data: { sounds: [{ name, family, about, dur, sync, level, tuned }], palettes, material, cuts, … }."""
    return node("list")


def render(items, gap=0.25):
    """The sounds end to end → (samples: float32 array of shape (frames, 2), sr, index: [{ name, start, dur }])."""
    import numpy as np
    with tempfile.TemporaryDirectory() as d:
        spec, raw = Path(d) / "spec.json", Path(d) / "out.f32"
        spec.write_text(json.dumps({"items": items, "gap": gap}))
        info = node("render", spec, raw)
        x = np.fromfile(raw, dtype="<f4").reshape(-1, 2)
    return x, info["sr"], info["items"]


def write_wav(path, x, sr):
    """16-bit PCM stereo (TPDF-free: the library peaks under −1 dBFS, so nothing clips)."""
    import numpy as np
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    pcm = np.clip(np.round(x * 32767.0), -32768, 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())
    return path


def measure(x, sr, tuned=None, window=None):
    """
    One sound's numbers (x: (frames, 2) float): peak and rms in dBFS, attack in ms (start → 90 % of the peak of a 2 ms
    envelope), spectral centroid in Hz, the share of energy in 1–4 kHz, the mono sum's level against the stereo's (dB:
    0 is fully mono-compatible, very negative means the channels cancel) and, with tuned = (key, scale), the cents its
    strongest partial is from the nearest scale note (in `window` [t0, t1] s when the sound glides) — and `phone`, the
    share of its energy a phone speaker plays (200 Hz and up).
    """
    import numpy as np
    m = x.mean(axis=1)
    peak = float(np.abs(x).max()) or 1e-9
    rms = float(np.sqrt((x ** 2).mean())) or 1e-9
    w = max(1, int(sr * 0.002))
    env = np.sqrt(np.convolve((x ** 2).mean(axis=1), np.ones(w) / w, mode="same"))
    hi = float(env.max()) or 1e-9
    first = int(np.argmax(env > hi * 0.02))
    attack = (int(np.argmax(env >= hi * 0.9)) - first) / sr * 1000.0
    n = 1 << int(math.ceil(math.log2(max(1024, len(m)))))
    spec = np.abs(np.fft.rfft(m * np.hanning(len(m)), n)) ** 2
    f = np.fft.rfftfreq(n, 1.0 / sr)
    tot = float(spec.sum()) or 1e-12
    out = {"peak": round(20 * math.log10(peak), 2), "rms": round(20 * math.log10(rms), 2), "attack_ms": round(attack, 1), "centroid": round(float((spec * f).sum() / tot)),
           "voice_band": round(float(spec[(f >= 1000) & (f <= 4000)].sum() / tot), 3), "phone": round(float(spec[f >= 200].sum() / tot), 3),
           "mono": round(20 * math.log10((float(np.sqrt((m ** 2).mean())) or 1e-9) / rms), 2)}
    if tuned is not None:
        key, scale = tuned
        if window:  # a glide is in tune where it arrives (or starts): measure there
            seg = m[int(window[0] * sr):int(window[1] * sr)]
            spec = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), n)) ** 2
        band = (f > 100) & (f < 5000)
        k = int(np.argmax(np.where(band, spec, 0)))
        a, b, c = (math.log(max(spec[j], 1e-30)) for j in (k - 1, k, k + 1))
        fp = f[k] + (0.5 * (a - c) / (a - 2 * b + c) if a - 2 * b + c else 0) * (f[1] - f[0])  # the peak between the bins
        midi = 69 + 12 * math.log2(fp / 440.0)
        notes = [key + s + 12 * o for s in scale for o in range(0, 11)]
        near = min(notes, key=lambda v: abs(v - midi))
        out["f0"] = round(float(fp), 1)
        out["note"] = NOTES[near % 12]
        out["cents"] = round((midi - near) * 100, 1)
    return out


def spectrogram(m, sr, width, height, fmin=60.0, fmax=20000.0, floor=-72.0):
    """A log-frequency spectrogram of a mono signal as a (height, width) uint8 array (0 = floor dB under full scale)."""
    import numpy as np
    win = 2048
    hop = max(16, int(math.ceil(max(1, len(m) - win) / max(1, width - 1))))
    pad = np.concatenate([np.zeros(win // 2), m, np.zeros(win)])
    cols = []
    h = np.hanning(win)
    for c in range(width):
        s = c * hop
        seg = pad[s:s + win]
        if len(seg) < win or s > len(m) + win // 2:
            cols.append(np.zeros(win // 2 + 1))
            continue
        cols.append(np.abs(np.fft.rfft(seg * h)) / (win / 4))
    S = np.array(cols).T
    f = np.fft.rfftfreq(win, 1.0 / sr)
    ys = np.exp(np.linspace(math.log(fmax), math.log(fmin), height))
    img = np.empty((height, width))
    for r, fy in enumerate(ys):
        lo, hi2 = fy * 0.97, fy * 1.03
        sel = (f >= lo) & (f <= hi2)
        img[r] = S[sel].max(axis=0) if sel.any() else S[int(np.argmin(np.abs(f - fy)))]
    db = 20 * np.log10(np.maximum(img, 1e-9))
    return (np.clip((db - floor) / -floor, 0, 1) * 255).astype("uint8")


def heat(v):
    """A dark-to-warm colour map (uint8 array → RGB array): black, indigo, magenta, orange, pale yellow."""
    import numpy as np
    stops = np.array([[8, 8, 16], [44, 24, 110], [168, 40, 120], [246, 130, 50], [255, 244, 190]], dtype=float)
    t = v.astype(float) / 255 * (len(stops) - 1)
    i = np.minimum(t.astype(int), len(stops) - 2)
    u = (t - i)[..., None]
    return (stops[i] * (1 - u) + stops[i + 1] * u).astype("uint8")


def sheet(out_dir, family=None, key="C", scale="major", cols=6):
    """The contact sheet: sheet.wav (every sound, 0.3 s apart), sheet.png (a spectrogram tile each), sheet.json (measures)."""
    import numpy as np
    from PIL import Image, ImageDraw, ImageFont
    lib = library()
    sounds = [s for s in lib["sounds"] if not family or s["family"] == family]
    if not sounds:
        raise SystemExit(f"✗ no sounds in family {family!r} — the families: {' '.join(lib['families'])}")
    x, sr, index = render([{"name": s["name"], "key": key, "scale": scale} for s in sounds], gap=0.3)
    out_dir = Path(out_dir)
    write_wav(out_dir / "sheet.wav", x, sr)
    tw, th, lab = 232, 150, 34
    rows = (len(sounds) + cols - 1) // cols
    img = Image.new("RGB", (cols * (tw + 8) + 8, rows * (th + lab + 8) + 8), (16, 16, 22))
    d = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("DejaVuSans.ttf", 13)
        small = ImageFont.truetype("DejaVuSans.ttf", 10)
    except OSError:
        font = small = ImageFont.load_default()
    report = []
    for n, (s, it) in enumerate(zip(sounds, index)):
        a, b = int(round(it["start"] * sr)), int(round((it["start"] + it["dur"]) * sr))
        seg = x[a:b]
        m = measure(seg, sr, (KEYS[key], SCALES[scale]) if s["tuned"] else None, s.get("tuneAt"))
        report.append(dict(s, **m, start=round(it["start"], 4)))
        px, py = 8 + (n % cols) * (tw + 8), 8 + (n // cols) * (th + lab + 8)
        img.paste(Image.fromarray(heat(spectrogram(seg.mean(axis=1), sr, tw, th))), (px, py))
        d.text((px + 2, py + th + 2), s["name"] + (" ♪" if s["tuned"] else ""), fill=(240, 240, 240), font=font)
        d.text((px + 2, py + th + 18), f"{s['dur']:g} s · {m['peak']:.0f} dB · att {m['attack_ms']:.0f} ms · {m['centroid']} Hz", fill=(150, 150, 165), font=small)
    img.save(out_dir / "sheet.png", optimize=True)
    (out_dir / "sheet.json").write_text(json.dumps({"format": "reely-sfx/1", "key": key, "scale": scale, "sr": sr, "sounds": report}, indent=1) + "\n")
    return report


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely sfx", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("list")
    p.add_argument("--family")
    p.add_argument("--json", action="store_true")
    p = sub.add_parser("play")
    p.add_argument("name")
    p.add_argument("--out")
    p.add_argument("--pitch", type=float, default=1.0)
    p.add_argument("--variation", type=int, default=0)
    p.add_argument("--key", default="C", choices=sorted(KEYS))
    p.add_argument("--scale", default="major", choices=sorted(SCALES))
    p.add_argument("--gain", type=float, default=1.0)
    p.add_argument("--repeat", type=int, default=1, help="play it N times, each the next variation (as the engine deals them)")
    p = sub.add_parser("sheet")
    p.add_argument("--family")
    p.add_argument("--out", default=str(ROOT / "out" / "sfx"))
    p.add_argument("--key", default="C", choices=sorted(KEYS))
    p.add_argument("--scale", default="major", choices=sorted(SCALES))
    sub.add_parser("palettes")
    a = ap.parse_args(argv)
    lib = library()
    names = [s["name"] for s in lib["sounds"]]
    if a.cmd == "list":
        if a.family and a.family not in lib["families"]:
            raise SystemExit(f"✗ no family {a.family!r} — the families: {' '.join(lib['families'])}")
        sounds = [s for s in lib["sounds"] if not a.family or s["family"] == a.family]
        if a.json:
            print(json.dumps(sounds, indent=1))
            return 0
        fam = None
        for s in sounds:
            if s["family"] != fam:
                fam = s["family"]
                print(f"\n{fam} — {lib['families'][fam]}")
            hit = f" · hits at {s['sync']:g}" if s["sync"] else ""
            print(f"  {s['name']:<15}{s['dur']:>5g} s{hit:<16} {s['level']:>4g} dB  {'♪ ' if s['tuned'] else '  '}{s['about']}")
        print(f"\n{len(sounds)} sounds · ♪ follows the score's key · `reely sfx play <name>` · `reely sfx sheet`")
        return 0
    if a.cmd == "palettes":
        for name in lib["designed"]:
            pal = lib["palettes"][name]
            print(f"\n//@sfx {name} — {pal['about']}")
            print("  " + " · ".join(f"{k} {v[0]}" for k, v in pal.items() if k != "about"))
        print("\nthe material of a style (the slots it owns):")
        for m, slots in lib["material"].items():
            styles = " ".join(s for s, f in lib["familyOf"].items() if f == m)
            print(f"  {m:<9}{styles}\n           " + " · ".join(f"{k} {v[0]}" for k, v in slots.items() if k != "about"))
        print("\na cut's own sound, by transition type:\n  " + " · ".join(f"{k} {v[0]}" for k, v in lib["cuts"].items()))
        return 0
    if a.cmd == "play":
        if a.name not in names:
            import difflib
            near = difflib.get_close_matches(a.name, names, 1)
            raise SystemExit(f"✗ no sound {a.name!r}" + (f" — did you mean {near[0]!r}?" if near else "") + " (`reely sfx list`)")
        items = [{"name": a.name, "pitch": a.pitch, "variation": (a.variation + k) % lib["variations"], "key": a.key, "scale": a.scale, "gain": a.gain} for k in range(max(1, a.repeat))]
        x, sr, _ = render(items, gap=0.2)
        out = write_wav(a.out or ROOT / "out" / "sfx" / f"{a.name}.wav", x, sr)
        s = next(s for s in lib["sounds"] if s["name"] == a.name)
        m = measure(x[:int(round(s["dur"] * sr))], sr, (KEYS[a.key], SCALES[a.scale]) if s["tuned"] else None)
        print(f"✓ {out} — {a.name}: {len(x) / sr:.2f} s, peak {m['peak']:.1f} dBFS, attack {m['attack_ms']:.0f} ms, centroid {m['centroid']} Hz"
              + (f", {m['note']} {m['cents']:+.0f} cents" if "cents" in m else ""))
        return 0
    rep = sheet(a.out, a.family, a.key, a.scale)
    print(f"✓ {Path(a.out) / 'sheet.wav'} · sheet.png · sheet.json — {len(rep)} sounds, {sum(s['dur'] for s in rep) + 0.3 * (len(rep) - 1):.1f} s")
    return 0


if __name__ == "__main__":
    sys.exit(main())
