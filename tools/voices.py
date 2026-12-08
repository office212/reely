"""
voices.py — the neural voice's model and speakers (stage 13 of PROGRAM.md).

    reely voices list                         the speakers of `reely narrate --engine kokoro --voice NAME`, and whether
                                              the model is installed
    reely voices install [kokoro] [--from F]  fetch the model once (≈ 132 MB, sha256 checked) into $REELY_VOICES or
                                              ~/.cache/reely/voices (--from: a copy of the archive already on disk)
    reely voices say "text" [--voice NAME] [--out x.wav] [--speed 1]   one sentence, to listen to a speaker
"""
import argparse
import sys
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from tools import tts  # noqa: E402

HELP = "the neural voice: list its speakers, install its model (once), say a sentence — for `reely narrate --engine kokoro`"
ACCENT = {"a": "American", "b": "British"}
SEX = {"f": "female", "m": "male"}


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
    a = p.parse_args(argv)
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
