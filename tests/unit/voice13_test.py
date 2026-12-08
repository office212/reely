#!/usr/bin/env python3
"""
voice13_test.py — stage 13 of PROGRAM.md (the voice), without a browser and without the neural model.

  align       espeak-ng's own word and phoneme events (libespeak-ng through ctypes) cover every token in order; the warp
              (MFCC + DTW) carries them onto another recording of the same text: espeak at another pace lands within
              ~20 ms of its own events; a recording's timed words get their phonemes inside their spans
  speakable   numbers, years, ordinals, decimals, money and symbols spelled out for the neural voice (it skips what its
              lexicon lacks); an unknown word is phonemised into Kokoro's symbols
  breath      a breath and the room are pure (the same samples every time), quiet, and the room keeps the level
  layout      reely.tts_layout places aligned words and phonemes on the timeline (stretched with a chunk), and a breath
              only after a pause, never over the voice
  narrate     `reely narrate` (espeak-ng) writes the phonemes into the manifest, each inside its word, words in order;
              a scene's own `voice:` speaks it (drafted by espeak-ng in its accent and sex); build.py hands them to the page
Plain script: exit code 0 = pass, one ✗ line per failure.
"""
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))
from tools import align, tts  # noqa: E402
import reely  # noqa: E402

FAILED = []


def check(ok, what):
    if not ok:
        FAILED.append(what)
        print(f"✗ {what}")


# ── speakable ────────────────────────────────────────────────────────────
for raw, want in [("206", "two hundred and six"), ("1969,", "nineteen sixty-nine,"), ("2026", "twenty twenty-six"),
                  ("2005", "two thousand and five"), ("1900", "nineteen hundred"), ("1960s", "nineteen sixties"),
                  ("3.5%", "three point five percent"), ("21st", "twenty-first"), ("2nd", "second"), ("40°C", "forty degrees Celsius"),
                  ("10,000.", "ten thousand."), ("$5,000", "five thousand dollars"), ("*cringe*", "cringe"), ("40×", "forty times"),
                  ("1,000,001", "one million and one"), ("weird", "weird")]:
    got = tts.speakable(raw)
    check(got == want, f"speakable({raw!r}) = {got!r}, want {want!r}")
toks = set("ˈˌabdefhijklmnoprstuvwzæðŋɑɔəɛɪʊʌθɹʃʒʤʧAIOWYɜɚ")
if shutil.which("espeak-ng") or shutil.which("espeak"):
    e = tts.lexicon_entry("reely", toks)
    check(e is not None and e.split()[0] == "ɹ" and "ˈ" in e.split(), f"an unknown word is phonemised into Kokoro's symbols: reely → {e!r}")
    e = tts.lexicon_entry("tv", toks)
    check(e is not None and all(c in toks for c in e.split()), f"every symbol is one the voice has: tv → {e!r}")

check(tts.check_voice("am_michael") is None and "did you mean 'bf_emma'" in (tts.check_voice("bf_emmma") or ""), "a scene's voice is checked, with the nearest name")
check(tts.espeak_for("bf_emma") == "en-gb+f3" and tts.espeak_for("am_adam") == "en-us+m3" and tts.espeak_for("en-us") == "en-us", "espeak-ng drafts a Kokoro speaker in its accent and sex")

# ── breath and room ──────────────────────────────────────────────────────
b1, b2 = tts.breath(7, 44100), tts.breath(7, 44100)
check(np.array_equal(b1, b2), "a breath is pure: the same seed, the same samples")
check(not np.array_equal(b1[: min(len(b1), len(tts.breath(8, 44100)))], tts.breath(8, 44100)[: len(b1)]), "another seed, another breath")
check(0.22 <= len(b1) / 44100 <= 0.34 and 0.02 < np.abs(b1).max() <= 0.04, f"a breath is short and quiet: {len(b1) / 44100:.2f} s, peak {np.abs(b1).max():.3f}")
sr = 44100
tone = np.random.default_rng(3).standard_normal(sr) * np.hanning(sr) * 0.2  # a voice-like broadband burst
r1, r2 = tts.room(tone, sr, "booth"), tts.room(tone, sr, "booth")
check(np.array_equal(r1, r2), "the room is pure")
check(np.array_equal(tts.room(tone, sr, "none"), tone), "room 'none' leaves the voice alone")
rms = lambda x: float(np.sqrt((x ** 2).mean()))  # noqa: E731
check(abs(rms(r1) / rms(tone) - 1) < 0.25 and np.abs(r1 - tone).max() > 1e-3, f"the booth keeps the level ({rms(r1) / rms(tone):.2f}×) and adds its room")

# ── layout: aligned words and phonemes, breaths ──────────────────────────
s1 = np.full(int(0.5 * sr), 0.1)
s2 = np.full(int(0.4 * sr), 0.1)
at1 = ([["Hello", 0.0, 0.2], ["there.", 0.2, 0.5]], [["h", 0.0, 0.05], ["@", 0.05, 0.1], ["D", 0.2, 0.3], ["e@", 0.3, 0.5]])
at2 = ([["Bye.", 0.0, 0.4]], [["b", 0.0, 0.1], ["aI", 0.1, 0.4]])
spoken = [[(["Hello", "there."], 0.34, s1, at1), (["Bye."], 0.3, s2, at2)]]
paces = [{"lead": 0.9, "tail": 0.7}]
out, pieces, _, end = reely.tts_layout(spoken, paces, sr, breaths=True)
sc = out[0]
check(sc["words"] == [["Hello", 0.9, 1.1], ["there.", 1.1, 1.4], ["Bye.", 1.74, 2.14]], f"the aligned words are placed on the timeline: {sc['words']}")
check(sc["phones"][0] == ["h", 0.9, 0.95] and sc["phones"][-1] == ["aI", 1.84, 2.14], f"and the phonemes with them: {sc['phones'][:1]} … {sc['phones'][-1:]}")
voice = [(t, len(x) / sr) for t, x in pieces if len(x) in (len(s1), len(s2))]
air = [(t, len(x) / sr) for t, x in pieces if len(x) not in (len(s1), len(s2))]
check(len(air) == 1, f"one breath: before the first phrase (the second follows a 0.34 s pause but its breath would not fit) — got {len(air)}")
check(all(t + d <= v0 - 0.04 or t >= v0 + vd for t, d in air for v0, vd in voice), "a breath never lies over the voice")
spoken[0][1] = (["Bye."], 0.3, s2, at2)
spoken[0][0] = (["Hello", "there."], 0.8, s1, at1)
_, pieces2, _, _ = reely.tts_layout(spoken, paces, sr, breaths=True)
check(sum(1 for _, x in pieces2 if len(x) not in (len(s1), len(s2))) == 2, "a 0.8 s pause has room for a breath in before the next phrase")
out3, pieces3, _, _ = reely.tts_layout(spoken, paces, sr, breaths=False)
check(len(pieces3) == 2, "no breaths unless asked (espeak-ng, --no-breaths)")

if not align.available():
    print("! libespeak-ng is not installed here: the alignment checks are skipped")
else:
    # ── align: espeak's events, the warp ────────────────────────────────
    tokens = "Your voice sounds weird on a recording because, for once, you hear it only through the air.".split()
    x, xsr, words, phones, _ = align.reference(tokens, 190)
    check([w for w, _, _ in words] == tokens, "every token has a word span, in order")
    check(all(a <= b for _, a, b in words) and all(words[k][2] <= words[k + 1][1] + 1e-6 for k in range(len(words) - 1)), "the word spans are in order and do not overlap")
    check(len(phones) > 2 * len(tokens) and all(p and not p.startswith("_") for p, _, _ in phones), f"phonemes, pauses left out: {len(phones)}")
    W, P = align.timings(tokens, x, xsr)
    check(max(abs(a[1] - b[1]) for a, b in zip(W, words)) < 0.012, "a recording aligned onto itself keeps its own timings")
    x2, sr2, w2, p2, _ = align.reference(tokens, 135)
    W, P = align.timings(tokens, x2, sr2)
    err = [abs(a[1] - b[1]) for a, b in zip(W, w2)]
    check(np.mean(err) < 0.02 and max(err) < 0.06, f"espeak at 190 wpm warped onto espeak at 135 wpm: word starts within {1000 * np.mean(err):.0f} ms (max {1000 * max(err):.0f})")
    if len(P) == len(p2):
        perr = [abs(a[1] - b[1]) for a, b in zip(P, p2)]
        check(np.mean(perr) < 0.025, f"and the phonemes within {1000 * np.mean(perr):.0f} ms")
    check(W[0][0] == "Your" and W[-1][0] == "air.", "the words keep their written form")
    pw = align.phones_in_words([["hello", 0.5, 0.9], ["there", 1.0, 1.3]])
    check([p for p, _, _ in pw] == ["h", "@", "l", "oU", "D", "e@"], f"a recording's words get espeak's phonemes: {[p for p, _, _ in pw]}")
    check(all(0.5 <= a < b <= 0.9 for p, a, b in pw[:4]) and all(1.0 <= a < b <= 1.3 for p, a, b in pw[4:]), "each inside its word's span")

    # ── narrate: the manifest carries the phonemes, the page gets them ─────
    if shutil.which("espeak-ng") and shutil.which("ffmpeg"):
        tmp = Path(tempfile.mkdtemp(prefix="reely-voice13-"))
        scene = tmp / "lips.scene.js"
        scene.write_text("""//@title Lips
//@bg #0d1b2a
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=D tempo=90
//@narration lips.narration.json
(function () {
  'use strict';
  Reel.video({ scenes: [
    { bg: 'day', title: 'Maybe', say: 'Maybe five blue moons, all 206 of them.' },
    { bg: 'cool', title: 'Bye', say: 'Bye for now.', voice: 'bf_emma' },
  ] });
})();
""", encoding="utf-8")
        r = subprocess.run([sys.executable, str(ROOT / "reely.py"), "narrate", str(scene)], capture_output=True, text=True)
        check(r.returncode == 0, f"reely narrate runs: {r.stderr[-300:]}")
        m = json.loads((tmp / "lips.narration.json").read_text(encoding="utf-8"))
        check("scene voices 2=bf_emma" in m["voice"], f"a scene's own voice: is read and recorded: {m['voice']}")
        for i, sc in enumerate(m["scenes"]):
            ph, ws = sc.get("phones") or [], sc["words"]
            check(len(ph) >= len(ws), f"scene {i + 1}: the manifest carries the phonemes ({len(ph)})")
            check(all(a <= b for _, a, b in ws) and all(ws[k][1] <= ws[k + 1][1] for k in range(len(ws) - 1)), f"scene {i + 1}: the words are in order")
            check(all(sc["start"] <= a < b <= sc["start"] + sc["duration"] for _, a, b in ph), f"scene {i + 1}: every phoneme inside its scene")
            inside = sum(1 for _, a, b in ph if any(w0 - 0.002 <= a and b <= w1 + 0.002 for _, w0, w1 in ws))
            check(inside >= 0.9 * len(ph), f"scene {i + 1}: the phonemes lie inside the words ({inside}/{len(ph)})")
        first = m["scenes"][0]["phones"][0]
        check(first[0] == "m", f"'Maybe' starts on m: {first}")
        r = subprocess.run([sys.executable, str(ROOT / "build.py"), str(scene)], capture_output=True, text=True, cwd=str(tmp))
        html = next(iter(sorted(Path(ROOT / "out" / "lips").glob("index.html"))), None) if r.returncode == 0 else None
        import re
        check(html is not None and re.search(r'"phones": ?\[ ?\[ ?"m",', html.read_text(encoding="utf-8")), "build.py hands the phonemes to the page")
        shutil.rmtree(tmp, ignore_errors=True)

print("✓ voice13_test" if not FAILED else f"✗ voice13_test: {len(FAILED)} failure(s)")
sys.exit(1 if FAILED else 0)
