"""
voices.py — the neural voice's model and speakers (stage 13 of PROGRAM.md).

    reely voices list                         the speakers of `reely narrate --engine kokoro --voice NAME`, and whether
                                              the model is installed
    reely voices install [kokoro] [--from F]  fetch the model once (≈ 132 MB, sha256 checked) into $REELY_VOICES or
                                              ~/.cache/reely/voices (--from: a copy of the archive already on disk)
    reely voices say "text" [--voice NAME] [--out x.wav] [--speed 1]   one sentence, to listen to a speaker
    reely voices say "text" --preset trailer [--engine espeak]         …read in a narration style (tools/voicestyle.py)
    reely voices presets [--json]             the narration styles: speaker, speed, pitch, pauses, chain
    reely voices sheet [--out out/voices] [--engine espeak] [--only a,b]   every preset reading one sentence → WAVs +
                                              sheet.json: measured rate, f0, loudness, pause ratio, tilt; how each pair differs
"""
import argparse
import sys
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from tools import tts  # noqa: E402

HELP = "the voices: the neural voice's speakers and model, the narration styles (presets), a sentence said, the sheet that measures every preset"
ACCENT = {"a": "American", "b": "British"}
SEX = {"f": "female", "m": "male"}


SHEET_TEXT = "Ice is just *solid* water. So why does it float? Nobody told you this, but 9% of it… stays above the surface."


def read(text, preset=None, engine="kokoro", voice=None, speed=1.0, rate=155, no_breaths=False, room=None):
    """
    One text read as `reely narrate` reads it (the same code: reely.narrate_styled) → (samples, sr, words [[w, t0, t1]], label).
    `preset`: a preset's name with its numbers (`trailer speed=0.9`), or None for the natural read.
    """
    import tempfile
    from types import SimpleNamespace
    import numpy as np
    import reely
    from tools import voicestyle as VS
    a = SimpleNamespace(engine=engine, voice=voice, speed=speed, rate=rate, tts_cmd=None, no_breaths=no_breaths, room=room)
    parts, _ = VS.plan([text], cli=preset or "natural", speakers=tts.VOICES)
    with tempfile.TemporaryDirectory(prefix="reely-voices-") as tmp:
        out, wav, label = reely.narrate_styled([text], a, Path(tmp), [{"lead": 0.2, "tail": 0.25}], None, None, parts)
        x, sr = reely.read_wav(wav)
    return np.asarray(x), sr, out[0]["words"], label


def write(path, x, sr):
    import numpy as np
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(np.clip(np.round(np.asarray(x) * 32767), -32767, 32767).astype("<i2").tobytes())


def sheet(out, engine="kokoro", text=SHEET_TEXT, only=None, say=print):
    """
    Every preset reading one sentence → <out>/<preset>.wav, sheet.wav (all of them in a row) and sheet.json: per preset
    its measured rate, f0, loudness, pause ratio and spectral tilt (tools/voicestyle.measure), and how every pair differs.
    """
    import json
    import numpy as np
    from tools import voicestyle as VS
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    rows, joined, sr = {}, [], 44100
    for name in (only or [n for n in VS.names() if n != "natural"] + ["natural"]):
        x, sr, words, label = read(text, name, engine)
        write(out / f"{name}.wav", x, sr)
        rows[name] = {**VS.measure(x, sr, [w[0] for w in words]), "voice": label}
        joined += [x, np.zeros(int(0.5 * sr))]
        m = rows[name]
        say(f"  {name:10s} {m['rate']:6.1f} wpm  f0 {m['f0']:6.1f} Hz (±{m['f0_range']:4.1f} st)  {m['lufs']:6.1f} LUFS  pauses {m['pause_ratio'] * 100:4.1f} %  tilt {m['tilt']:6.1f} dB  {m['seconds']:5.2f} s")
    write(out / "sheet.wav", np.concatenate(joined), sr)
    names = list(rows)
    pairs = {f"{a} · {b}": VS.distance(rows[a], rows[b]) for i, a in enumerate(names) for b in names[i + 1:]}
    worst = min(pairs.items(), key=lambda e: (e[1]["clear"], e[1]["f0"] + e[1]["tilt"])) if pairs else None
    report = {"format": "reely-voices/1", "engine": engine, "text": text, "differ": VS.DIFFER, "presets": rows, "pairs": pairs,
              "closest": None if not worst else {"pair": worst[0], **worst[1]}}
    (out / "sheet.json").write_text(json.dumps(report, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    if worst:
        say(f"  closest pair: {worst[0]} — {worst[1]['clear']} measure(s) apart (rate {worst[1]['rate'] * 100:.0f} %, f0 {worst[1]['f0']:.1f} st, tilt {worst[1]['tilt']:.1f} dB, pauses {worst[1]['pause_ratio'] * 100:.0f} %)")
    return report


def main(argv=None):
    p = argparse.ArgumentParser(prog="reely voices", description=HELP)
    sub = p.add_subparsers(dest="cmd")
    sub.add_parser("list", help="the speakers and whether the model is installed")
    q = sub.add_parser("install", help="fetch the model (once)")
    q.add_argument("name", nargs="?", default="kokoro", choices=sorted(tts.MODELS))
    q.add_argument("--from", dest="src", help="a copy of the model's archive already on disk")
    q = sub.add_parser("say", help="one sentence in one voice → a WAV")
    q.add_argument("text")
    q.add_argument("--voice", default=tts.DEFAULT_VOICE)
    q.add_argument("--speed", type=float, default=1.0)
    q.add_argument("--out", default="voice.wav")
    q.add_argument("--preset", help="read it in a narration style (`reely voices presets`): trailer, 'hype speed=1.1' …")
    q.add_argument("--engine", choices=["kokoro", "espeak"], default="kokoro", help="with --preset: the neural voice (default) or the espeak-ng draft")
    q = sub.add_parser("presets", help="the narration styles: each one's speaker, speed, pitch, pauses and chain")
    q.add_argument("--json", action="store_true")
    q = sub.add_parser("sheet", help="every preset reading one sentence → a WAV each + sheet.json of what was measured (rate, f0, loudness, pauses, tilt)")
    q.add_argument("--out", default="out/voices")
    q.add_argument("--engine", choices=["kokoro", "espeak"], default="kokoro")
    q.add_argument("--text", default=SHEET_TEXT)
    q.add_argument("--only", help="presets, comma-separated")
    a = p.parse_args(argv)
    if a.cmd == "presets":
        from tools import voicestyle as VS
        if a.json:
            import json
            print(json.dumps({"presets": {n: VS.PRESETS[n] for n in VS.PRESETS}, "dialog": VS.DIALOG, "chains": VS.CHAINS}, indent=1))
            return 0
        print("narration styles —  //@voice <preset>  ·  reely narrate x.scene.js --preset <preset>  ·  a scene's  voice: '<preset>'")
        for n in VS.names():
            d = VS.delivery(n)
            sp = d["speaker"]
            who = tts.blend_key(sp) if isinstance(sp, dict) else sp
            print(f"  {n:10s} {VS.PRESETS[n]['about']}")
            print(f"  {'':10s}   {who} · speed ×{d['speed']:g} · pitch {d['pitch']:+g} st · pauses ×{d['pause']:g} · emphasis ×{d['emph']:g} · energy {d['energy']:+g} dB · chain {d['style']}"
                  + (f" · a beat of {d['beat']:g} s before a *starred* word" if d["beat"] else "") + f" · draft: espeak-ng {d['espeak'].get('voice', 'en-us')}")
        print(f"  {'dialog':10s} {VS.DIALOG['about']}")
        print("  " + " " * 10 + "   " + " · ".join(f"{k}: {v['preset']}" + (f" ({v['speaker']})" if v.get("speaker") else "") for k, v in VS.DIALOG["cast"].items()) + " — or your own:  voices: { … }")
        print("  chains (voice: { style }): " + " · ".join(VS.CHAINS))
        print("  (asmr is whisper)   measured: `reely voices sheet`")
        return 0
    if a.cmd == "sheet":
        from tools import voicestyle as VS
        try:
            r = sheet(a.out, a.engine, a.text, a.only.split(",") if a.only else None)
        except (tts.VoiceMissing, VS.VoiceError, ValueError) as e:
            print(f"✗ {e}", file=sys.stderr)
            return 1
        print(f"✓ {a.out}/sheet.json · sheet.wav · {len(r['presets'])} presets")
        return 0
    if a.cmd == "say" and a.preset:
        from tools import voicestyle as VS
        try:
            x, sr, words, label = read(a.text, a.preset, a.engine, None if a.voice == tts.DEFAULT_VOICE else a.voice, a.speed)
        except (tts.VoiceMissing, VS.VoiceError, ValueError) as e:
            print(f"✗ {e}", file=sys.stderr)
            return 1
        write(a.out, x, sr)
        m = VS.measure(x, sr, [w[0] for w in words])
        print(f"✓ {a.out} · {len(x) / sr:.2f} s · {label}")
        print(f"  {m['rate']:.0f} wpm · f0 {m['f0']:.0f} Hz · {m['lufs']:.1f} LUFS · pauses {m['pause_ratio'] * 100:.0f} % · tilt {m['tilt']:.1f} dB")
        return 0
    if a.cmd in (None, "list"):
        m = tts.MODELS["kokoro"]
        print(f"kokoro — {m['about']}")
        print(f"  model: {'installed in ' + str(tts.model_dir()) if tts.installed() else 'not installed — reely voices install kokoro'}")
        for v in tts.VOICES:
            print(f"  {v:12s} {ACCENT[v[0]]} {SEX[v[1]]}" + ("   (default)" if v == tts.DEFAULT_VOICE else ""))
        return 0
    if a.cmd == "install":
        try:
            tts.install(a.name, src=a.src)
        except Exception as e:  # a network or checksum failure: one line, exit 1
            print(f"✗ {e}", file=sys.stderr)
            return 1
        return 0
    try:
        k = tts.Kokoro(a.voice, a.speed)
    except (tts.VoiceMissing, ValueError) as e:
        print(f"✗ {e}", file=sys.stderr)
        return 1
    import numpy as np
    x, sr = k.say(a.text)
    with wave.open(a.out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())
    print(f"✓ {a.out} · {len(x) / sr:.2f} s · {k.label}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
