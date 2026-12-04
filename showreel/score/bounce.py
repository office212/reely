#!/usr/bin/env python3
"""
showreel/score/bounce.py — bounce a score written as sound-design data into the music file a video plays.

    python3 showreel/score/bounce.py                      07-pulse-score.scene.js → showreel/07-pulse.score.ogg
    python3 showreel/score/bounce.py SCORE.scene.js OUT.ogg

The score is a scene file whose soundtrack is nothing but `sound` beds and cues (Reel.synth buffers). The page bounces
it offline exactly as `reely render` records it (tools/analyze.bounce_all: Reel.audio.bounce, normalised and limited;
a //@loop on score folds its tails onto the head, so the file is a seamless loop of the score's length). The mix is
written as Ogg Vorbis (gapless: the decoder trims to the exact sample count), small enough to commit.
Then: `reely beats <video>.scene.js` measures its grid and `reely analyze <video>.scene.js` its per-frame analysis.
"""
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def write_wav(path, sr, x):
    import numpy as np
    x = np.asarray(x, dtype=np.float64)
    if x.ndim == 1:
        x = x[:, None]
    with wave.open(str(path), "wb") as w:
        w.setnchannels(x.shape[1])
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(np.clip(np.round(x * 32767), -32767, 32767).astype("<i2").tobytes())


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    score = Path(argv[0]) if argv else ROOT / "showreel" / "score" / "07-pulse-score.scene.js"
    out = Path(argv[1]) if len(argv) > 1 else ROOT / "showreel" / "07-pulse.score.ogg"
    import build as builder
    from tools.analyze import bounce_all
    html = builder.build(score, quiet=True)
    stats, audio = bounce_all(html, None, mix_only=True)
    sr, mix = audio["mix"]
    seconds = len(mix) / sr
    with tempfile.TemporaryDirectory() as tmp:
        wav = Path(tmp) / "score.wav"
        write_wav(wav, sr, mix)
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav), "-ar", "44100", "-c:a", "libvorbis",
                        "-q:a", "3", "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact", str(out)], check=True)
    print(f"✓ {out}  {seconds:.3f} s · {stats.get('lufs')} LUFS · {out.stat().st_size / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
