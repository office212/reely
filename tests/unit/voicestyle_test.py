#!/usr/bin/env python3
"""
voicestyle_test.py — narration styles as data, without a browser and without the neural model (tools/voicestyle.py,
tools/prosody.py, tools/tts.speakable, tools/voices.py, modules/voice.js's names).

  prosody     the directions in a say ([pause 0.4], [slow]…[/slow], …, *stars*) are parsed, never among the words; a
              say without them is its split(); a wrong one is one line with the spelling that works
  speakable   years, money, percent, degrees, ordinals, ranges, units, acronyms and abbreviations read correctly
  presets     the names the page knows (modules/voice.js) are the names the tools know; a voice as written becomes a
              delivery, a wrong one a line; who says what in a dialogue; a video that asks for nothing is left alone
  dsp         the variable-rate WSOLA follows its map; the pitch moves and the formants and the timing stay; a pause
              laid in moves the words after it by exactly that; the chain delays nothing; loudness reads a known tone
  timings     a chunk through a whole delivery (pace, pitch, pauses, emphasis, chain): its words, re-aligned on the
              result by tools/align.py, are where the delivery's time map says — captions and lips still land
  different   every preset reads one sentence through the espeak-ng draft (`reely voices sheet --engine espeak`): any two
              differ clearly in at least two of rate, f0, spectral tilt, pause ratio and loudness
  narrate     `reely narrate` on the fixture tests/voices.scene.js: the manifest's words are the say's words (no
              direction among them), in order, inside their scenes; a dialogue's parts in their speakers' voices; the
              build refuses a manifest narrated in another preset
Plain script: exit code 0 = pass, one ✗ line per failure.
"""
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT))
from tools import _voice, align, prosody, tts  # noqa: E402
from tools import voicestyle as VS  # noqa: E402

FAILED = []


def check(ok, what):
    if not ok:
        FAILED.append(what)
        print(f"✗ {what}")


# ── prosody ──────────────────────────────────────────────────────────────
plain = "Ice is just *solid water*. So why does it float?"
check(prosody.words(plain) == plain.split() and not prosody.has_marks(plain), "a say without directions is its split()")
P = prosody.parse("[0.3s] Ice is *solid water*. [pause 0.5] So why… [slow] it floats. [/slow] [loud] Yes! [/]")
T = P["tokens"]
check([t["w"] for t in T] == ["Ice", "is", "*solid", "water*.", "So", "why…", "it", "floats.", "Yes!"], f"the words without the directions: {[t['w'] for t in T]}")
check(P["lead"] == 0.3 and T[3]["pause"] == 0.5 and T[0]["pause"] is None, "a [pause] belongs to the word before it; one before the first word is the lead")
check([t["em"] for t in T] == [False, False, True, True, False, False, False, False, False], "stars span words")
check(T[5]["dots"] and T[5]["end"] and not T[4]["end"] and T[3]["end"] and prosody.parse("float?*")["tokens"][0]["question"], "an ellipsis, a sentence end, a question")
check(T[6]["rate"] == 1.18 and T[7]["rate"] == 1.18 and T[8]["rate"] == 1.0 and T[8]["level"] == 2.5 and T[6]["level"] == 0.0, "[slow] and [loud] cover their words")
check(prosody.words("a [pause] b [slow] c [/slow]") == ["a", "b", "c"] and prosody.strip("a [0.2s] *b*") == "a *b*", "words() and strip() leave the directions out")
for bad, want in [("a [pase] b", "did you mean [pause]"), ("a [slow] b", "[slow] is never closed"), ("a [/fast] b", "closes a direction that is not open"),
                  ("a [pause 9] b", "0.05–3 s"), ("a ] b", "without its partner"), ("see [1] here", "not a direction to the voice")]:
    got = (prosody.problems(bad) or [""])[0]
    check(want in got, f"{bad!r}: one line saying {want!r} — got {got!r}")

# ── speakable ────────────────────────────────────────────────────────────
for raw, want in [("1969,", "nineteen sixty-nine,"), ("2005", "two thousand and five"), ("1960s", "nineteen sixties"), ("'90s", "nineties"), ("30s", "thirties"),
                  ("$5", "five dollars"), ("$1", "one dollar"), ("$3.50", "three dollars fifty"), ("$0.99", "ninety-nine cents"), ("$2.5M", "two point five million dollars"),
                  ("€20", "twenty euros"), ("£1", "one pound"), ("$5,000", "five thousand dollars"),
                  ("9%", "nine percent"), ("3.5%", "three point five percent"), ("100%!", "one hundred percent!"),
                  ("40°C", "forty degrees Celsius"), ("-5°C", "minus five degrees Celsius"), ("−5", "minus five"), ("98°F", "ninety-eight degrees Fahrenheit"),
                  ("21st", "twenty-first"), ("2nd.", "second."), ("3rd,", "third,"), ("100th", "one hundredth"),
                  ("10–20", "ten to twenty"), ("10-20°C", "ten to twenty degrees Celsius"), ("5–10%", "five to ten percent"),
                  ("1990–2000", "nineteen ninety to two thousand"), ("10–20km", "ten to twenty kilometres"),
                  ("DNA", "dee en ay"), ("USA.", "you ess ay."), ("U.S.", "you ess."), ("NASA", "NASA"), ("WHY", "WHY"), ("H2O", "aitch two oh"),
                  ("CO2,", "see oh two,"), ("3D", "three dee"), ("4K", "four kay"), ("GPUs", "gee pee yous"), ("OK", "okay"),
                  ("Dr.", "Doctor"), ("vs.", "versus"), ("e.g.", "for example"), ("etc.", "et cetera"), ("etc.,", "et cetera,"),
                  ("5km", "five kilometres"), ("1kg", "one kilogram"), ("60km/h", "sixty kilometres per hour"), ("km", "kilometres"), ("20kHz", "twenty kilohertz"),
                  ("9.8m/s", "nine point eight metres per second"), ("1.5M", "one point five million"), ("3k", "three thousand"),
                  ("3:30", "three thirty"), ("7:00", "seven o'clock"), ("10:05", "ten oh five"), ("3/4", "three quarters"), ("1/2", "one half"), ("2/3", "two thirds"),
                  ("24/7", "twenty-four seven"), ("#1", "number one"), ("10x", "ten times"), ("(1969)", "(nineteen sixty-nine)"),
                  ("it's", "it's"), ("well-known", "well-known"), ("a", "a"), ("I", "I"), ("*float?*", "float?")]:
    got = tts.speakable(raw)
    check(got == want, f"speakable({raw!r}) = {got!r}, want {want!r}")

# ── presets and deliveries ───────────────────────────────────────────────
js = (ROOT / "modules" / "voice.js").read_text(encoding="utf-8")
names_js = re.search(r"const PRESETS = \[([^\]]*)\]", js).group(1).replace("'", "").replace(" ", "").split(",")
chains_js = re.search(r"CHAINS = \[([^\]]*)\]", js).group(1).replace("'", "").replace(" ", "").split(",")
check(sorted(names_js) == sorted(VS.PRESETS) and chains_js == list(VS.CHAINS), "modules/voice.js and tools/voicestyle.py know the same presets and chains")
check(all(n in js for n in VS.KEYS) and all(f"['{n}'" in js or f"['{n} " in js for n in VS.names() if n != "natural"), "every preset has its catalog row")
for n in VS.names():
    d = VS.delivery(n)
    check(d["preset"] == n and d["chain"] is VS.CHAINS[d["style"]] and RuntimeError and all(k in d for k in VS.DEFAULTS), f"preset {n} is a whole delivery")
    sp = d["speaker"]
    check(all(v in tts.VOICES for v in (sp if isinstance(sp, dict) else [sp])), f"preset {n}: its speakers exist")
    check("about" in VS.PRESETS[n] and (n == "natural" or d["espeak"].get("voice")), f"preset {n}: described, and the draft engine has a voice for it")
check(VS.delivery("asmr")["preset"] == "whisper", "asmr is whisper")
d = VS.delivery({"preset": "news", "speaker": "bm_george", "speed": 1.2, "pitch": -1, "energy": 2, "pause": 1.3, "style": "warm"})
check((d["speaker"], d["speed"], d["pitch"], d["energy"], d["pause"], d["style"]) == ("bm_george", 1.2, -1.0, 2.0, 1.3, "warm") and d["espeak"]["rate"] == 1.2, "a voice written out overrides its preset")
check(VS.delivery("am_michael", speakers=tts.VOICES)["speaker"] == "am_michael", "a speaker's name is a voice")
for bad, want in [("hyp", "did you mean 'hype'"), ({"preset": "trailer", "speed": 5}, "voice.speed: 0.6 … 1.6"), ({"pich": 1}, "did you mean 'pitch'"),
                  ({"style": "wrm"}, "did you mean 'warm'"), ({"preset": "nope"}, "no preset 'nope'")]:
    try:
        VS.delivery(bad, speakers=tts.VOICES)
        check(False, f"{bad!r} should be refused")
    except VS.VoiceError as e:
        check(want in str(e), f"{bad!r}: {want!r} — got {str(e)!r}")
check(VS.meta_spec("trailer speed=0.9 pitch=-1") == ("trailer", {"preset": "trailer", "speed": 0.9, "pitch": -1.0}) and VS.meta_spec("dialog") == ("dialog", None), "//@voice reads a preset and its numbers")

says = ["One.", "Two.", "Three four.", "Five."]
parts, info = VS.plan(says)
check(not info["styled"] and all(p[0]["d"] is None for p in parts), "a video that asks for nothing is not styled")
parts, info = VS.plan(says, ["am_michael", None, None, None])
check(not info["styled"] and parts[0][0]["legacy"] == "am_michael", "a scene's old `voice: 'am_michael'` alone is the classic read in that speaker")
parts, info = VS.plan(says, meta="hype")
check(info["styled"] and all(p[0]["d"]["preset"] == "hype" for p in parts), "//@voice hype: every scene in the preset")
parts, info = VS.plan(says, [None, {"speed": 0.8}, "calm", None], meta="hype", cli="news")
check([p[0]["d"]["preset"] for p in parts] == ["news", "news", "calm", "news"] and parts[1][0]["d"]["speed"] == 0.8, "--preset wins over //@voice; a scene moves a number or takes its own preset")
parts, info = VS.plan(says, [None, None, None, "host"], [None, None, [{"who": "guest", "text": "Three"}, {"who": "host", "text": "four."}], None], meta="dialog")
check([[p["who"] for p in row] for row in parts] == [["host"], ["guest"], ["guest", "host"], ["host"]], f"a dialogue takes turns, a say's parts name theirs: {[[p['who'] for p in row] for row in parts]}")
check(parts[1][0]["d"]["preset"] == "friendly" and parts[0][0]["d"]["preset"] == "explainer", "the host and the guest of //@voice dialog")
parts, info = VS.plan(["A [pause] b."])
check(info["styled"] and parts[0][0]["d"]["preset"] == "natural", "a direction alone asks for the natural delivery")
for kw, want in [(dict(dialogs=[[{"who": "x", "text": "a"}], None, None, None]), "needs the people"), (dict(meta="dialog", dialogs=[[{"who": "gest", "text": "a"}], None, None, None]), "did you mean 'guest'"),
                 (dict(meta="hipe"), "did you mean 'hype'"), (dict(voices={"a": {"preset": "x"}}), "no preset 'x'")]:
    try:
        VS.plan(says, **kw)
        check(False, f"plan({kw}) should be refused")
    except VS.VoiceError as e:
        check(want in str(e), f"plan({kw}): {want!r} — got {str(e)!r}")
try:
    VS.plan(["a [wat] b"])
    check(False, "a wrong direction should be refused")
except VS.VoiceError as e:
    check("scene 1: say: [wat]" in str(e), f"a wrong direction names its scene: {e}")

# ── the DSP ──────────────────────────────────────────────────────────────
sr = 44100
t = np.arange(int(2.0 * sr)) / sr
f0 = 140.0
vowel = sum(np.sin(2 * np.pi * f0 * h * t) * (1.0 / (1 + ((f0 * h - 700) / 180) ** 2) + 0.6 / (1 + ((f0 * h - 1900) / 250) ** 2)) for h in range(1, 40))
env = (np.clip(np.sin(2 * np.pi * 1.5 * t), 0, 1) ** 0.5)  # three bursts of a vowel with two formants (700 Hz, 1900 Hz)
voice = 0.2 * vowel / np.abs(vowel).max() * env


def f0_of(x):
    p = np.asarray(_voice.pitch_track(VS._decimate(x, sr, _voice.SR), sr=_voice.SR), dtype=float)
    p = p[p > 0]
    return float(np.median(440.0 * 2 ** ((p / 2 - 69) / 12)))


def formant(x, lo, hi):
    X = np.abs(np.fft.rfft(x * np.hanning(len(x))))
    f = np.fft.rfftfreq(len(x), 1 / sr)
    m = (f >= lo) & (f < hi)
    return float((X[m] ** 2 * f[m]).sum() / (X[m] ** 2).sum())


def lag(a, b):
    """How late b's envelope is against a's, in seconds."""
    ea, eb = VS._level(a, sr, 0.002), VS._level(b, sr, 0.002)
    n = min(len(ea), len(eb))
    c = np.correlate(eb[:n] - eb[:n].mean(), ea[:n] - ea[:n].mean(), mode="full")
    return (int(np.argmax(c)) - (n - 1)) * 0.002


y = VS.warp(voice, sr, (0.0, 1.0, 2.0), (0.0, 1.5, 2.5))
check(abs(len(y) / sr - 2.5) < 0.01 and abs(f0_of(y) - f0) < 4, f"the warp follows its map and keeps the pitch: {len(y) / sr:.3f} s, {f0_of(y):.1f} Hz")
check(np.array_equal(VS.warp(voice, sr, (0.0, 2.0), (0.0, 2.0)), voice), "an identity map returns the samples")
for st in (-3, -2, 2, 3):
    y = VS.pitch_shift(voice, sr, st)
    moved = 12 * np.log2(f0_of(y) / f0)
    f1, f2 = formant(y, 300, 1200), formant(y, 1400, 2600)
    check(abs(moved - st) < 0.5, f"pitch {st:+d} st: measured {moved:+.2f}")
    check(abs(12 * np.log2(f1 / formant(voice, 300, 1200))) < 0.5 * abs(st) and abs(12 * np.log2(f2 / formant(voice, 1400, 2600))) < 0.5 * abs(st),
          f"pitch {st:+d} st keeps the formants: F1 {f1:.0f} Hz (was {formant(voice, 300, 1200):.0f}), F2 {f2:.0f} Hz (was {formant(voice, 1400, 2600):.0f})")
    check(len(y) == len(voice) and abs(lag(voice, y)) <= 0.01, f"pitch {st:+d} st keeps the timing (lag {lag(voice, y) * 1000:.0f} ms)")
y = VS.pitch_shift(voice, sr, 0, formant=2)
check(12 * np.log2(formant(y, 1400, 3200) / formant(voice, 1400, 3200)) > 0.8 and abs(12 * np.log2(f0_of(y) / f0)) < 0.3, "`formant` moves the formants and leaves the pitch")
y, m = VS.repause(voice, sr, [(0.67, 0.3), (1.34, -0.05)])
check(abs(len(y) / sr - 2.25) < 0.002 and abs(m(0.5) - 0.5) < 1e-6 and abs(m(1.0) - 1.3) < 1e-3 and abs(m(1.9) - 2.15) < 2e-3, f"a pause laid in moves what follows by exactly that: {m(1.0):.3f}, {m(1.9):.3f}")
check(np.abs(y[int(0.69 * sr):int(0.95 * sr)]).max() == 0, "the pause is silence")
a, b = VS.TimeMap((0, 1), (0, 2)), VS.TimeMap((0, 1, 3), (0, 1, 2))
check(abs(a.then(b)(0.25) - 0.5) < 1e-9 and abs(a.then(b)(1.0) - 1.5) < 1e-9, "time maps compose")
for name, c in VS.CHAINS.items():
    y = VS.chain(voice, sr, c, seed=5)
    check(np.isfinite(y).all() and len(y) == len(voice) and abs(lag(voice, y)) <= 0.004, f"chain {name}: no delay (lag {lag(voice, y) * 1000:.0f} ms)")
    check(np.array_equal(y, VS.chain(voice, sr, c, seed=5)), f"chain {name} is pure")
tilt = lambda x: VS.measure(x, sr)["tilt"]  # noqa: E731
check(tilt(VS.chain(voice, sr, VS.CHAINS["bright"])) > tilt(VS.chain(voice, sr, VS.CHAINS["natural"])) + 3 > tilt(VS.chain(voice, sr, VS.CHAINS["deep"])) + 5, "bright is brighter than natural, deep darker")
tone = np.sin(2 * np.pi * 997 * np.arange(3 * sr) / sr)
check(abs(VS.loudness(tone, sr) - (-3.01)) < 0.15 and abs(VS.loudness(tone * 0.1, sr) - (-23.01)) < 0.15, f"loudness reads a full-scale 997 Hz tone as −3.01 LUFS: {VS.loudness(tone, sr):.2f}")
g = VS.level_gain([voice], sr, {"energy": 2.0})
check(abs(VS.loudness(voice * g, sr) - (VS.TARGET_LUFS + 2)) < 0.1, "a voice is brought to its level")
check(np.abs(VS.limit(tone * 2)).max() <= VS.PEAK + 1e-9 and np.array_equal(VS.limit(tone * 0.3), tone * 0.3), "the limiter holds the ceiling and leaves a quiet voice alone")
hum = 0.2 * np.sin(2 * np.pi * 200 * t[: sr // 2])
x = np.concatenate([hum, np.zeros(sr // 4), hum])
check(len(VS.silences(x, sr)) == 1 and abs(VS.silences(x, sr)[0][0] - 0.5) < 0.03, "the silences inside a chunk are found")
check(VS.sentence_speed({"vary": 0}, 3) == 1.0 and VS.sentence_speed({"vary": 0.07}, 1, 2) > 1 > VS.sentence_speed({"vary": 0.07}, 2, 2), "`vary`: the pace wanders sentence by sentence, seeded")

# ── timings through a whole delivery ─────────────────────────────────────
if align.available():
    text = "Ice is just *solid* water, and yet [slow] it floats [/slow] on the sea. So *why* does it float?"
    toks = prosody.parse(text)["tokens"]
    said = [k["w"].replace("*", "") for k in toks]
    x, xsr, words, phones, _ = align.reference(said, 155, "en-us")
    x = VS.sinc_read(np.asarray(x, dtype=float), np.arange(len(x) * 2) / 2.0)
    spans = [(a0, a1) for _, a0, a1 in words]
    for name in ("trailer", "hype", "kid", "story", "whisper"):
        d = VS.delivery(name)
        y, tmap = VS.deliver(x, xsr * 2, toks, spans, d, seed=3)
        got, _ = align.timings(said, y, xsr * 2)
        err = np.abs([tmap(a0) - g[1] for (a0, _), g in zip(spans, got)])
        check(np.isfinite(y).all() and np.median(err) < 0.02 and err.max() < 0.12, f"{name}: the words land where the map says (median {np.median(err) * 1000:.0f} ms, worst {err.max() * 1000:.0f} ms)")
        if name == "trailer":
            em = [i for i, k in enumerate(toks) if k["em"]]
            natural = [spans[i + 1][0] - spans[i][0] for i in em]
            styled = [tmap(spans[i + 1][0]) - tmap(spans[i][0]) for i in em]
            check(all(s > n * 1.05 for s, n in zip(styled, natural)), "a starred word is longer in the voice")
            check(tmap(spans[em[0]][0]) - tmap(spans[em[0] - 1][0]) >= spans[em[0]][0] - spans[em[0] - 1][0] + 0.15, "the trailer leaves a beat before a starred word")
            slow = [i for i, k in enumerate(toks) if k["rate"] > 1]
            check(tmap(spans[slow[-1]][1]) - tmap(spans[slow[0]][0]) > 1.12 * (spans[slow[-1]][1] - spans[slow[0]][0]), "[slow] words take longer")
else:
    print("· timings: libespeak-ng is not available — skipped")

# ── every preset is a different read (the espeak-ng draft) ───────────────
exe = shutil.which("espeak-ng") or shutil.which("espeak")
if exe and shutil.which("ffmpeg"):
    from tools import voices
    with tempfile.TemporaryDirectory(prefix="reely-voicesheet-") as tmp:
        rep = voices.sheet(tmp, "espeak", say=lambda *_: None)
        check(all((Path(tmp) / f"{n}.wav").is_file() for n in rep["presets"]) and (Path(tmp) / "sheet.json").is_file() and (Path(tmp) / "sheet.wav").is_file(), "the sheet writes a WAV per preset and its JSON")
    rows = rep["presets"]
    check(len(rows) == len(VS.names()), "every preset is on the sheet")
    for pair, dd in rep["pairs"].items():
        check(dd["clear"] >= 2, f"{pair}: two reads must differ clearly in at least two measures — rate {dd['rate'] * 100:.0f} %, f0 {dd['f0']:.1f} st, tilt {dd['tilt']:.1f} dB, pauses {dd['pause_ratio'] * 100:.0f} %, level {dd['lufs']:.1f} LU")
    check(rows["hype"]["rate"] > 1.25 * rows["calm"]["rate"] and rows["hype"]["rate"] > 1.5 * rows["trailer"]["rate"], "hype is the fastest, calm and trailer slow")
    check(rows["trailer"]["f0"] < rows["explainer"]["f0"] < rows["kid"]["f0"], "trailer is the lowest voice, kid the highest")
    check(rows["trailer"]["pause_ratio"] > rows["hype"]["pause_ratio"] + 0.1 and rows["calm"]["pause_ratio"] > rows["hype"]["pause_ratio"] + 0.08, "trailer and calm pause, hype does not")
    check(rows["whisper"]["lufs"] < rows["hype"]["lufs"] - 3 and rows["trailer"]["tilt"] < rows["hype"]["tilt"] - 5, "whisper is quiet, trailer dark, hype bright")
    check(all(r["peak"] <= -1.4 for r in rows.values()), "no preset peaks over −1.5 dBFS")

    # ── narrate ──────────────────────────────────────────────────────────
    with tempfile.TemporaryDirectory(prefix="reely-voices-") as tmp:
        tmp = Path(tmp)
        shutil.copy(ROOT / "tests" / "voices.scene.js", tmp / "voices.scene.js")
        r = subprocess.run([sys.executable, str(ROOT / "reely.py"), "narrate", str(tmp / "voices.scene.js")], capture_output=True, text=True)
        check(r.returncode == 0, f"reely narrate on the fixture: {r.stderr[-300:]}")
        if r.returncode == 0:
            m = json.loads((tmp / "voices.narration.json").read_text(encoding="utf-8"))
            check(m.get("preset") == "dialog" and "host: explainer" in m["voice"] and "guest: friendly" in m["voice"] and "trailer" in m["voice"] and "whisper" in m["voice"], f"the manifest says who read it: {m['voice']}")
            for i, sc in enumerate(m["scenes"]):
                ws = [w[0] for w in sc["words"]]
                check(ws == prosody.words(sc["text"]) and not any("[" in w or "]" in w for w in ws), f"scene {i + 1}: the manifest's words are the say's words, no direction among them")
                ts = [w[1] for w in sc["words"]]
                check(ts == sorted(ts) and all(sc["start"] - 1e-6 <= w[1] <= w[2] <= sc["start"] + sc["duration"] + 1e-6 for w in sc["words"]), f"scene {i + 1}: the words in order, inside the scene")
                check(all(any(w[1] - 0.005 <= p[1] and p[2] <= w[2] + 0.005 for w in sc["words"]) for p in sc.get("phones") or []) and (not align.available() or sc.get("phones")), f"scene {i + 1}: every phoneme inside a word")
            w2 = {w[0]: w for w in m["scenes"][1]["words"]}
            check(w2["A"][1] - w2["to."][2] >= 0.4 + 0.3, f"[pause 0.4] is in the voice: {w2['A'][1] - w2['to.'][2]:.2f} s between the sentences")
            check(w2["like"][1] - w2["choice…"][2] >= 0.25, f"an ellipsis is a long pause: {w2['like'][1] - w2['choice…'][2]:.2f} s")
            committed = json.loads((ROOT / "tests" / "voices.narration.json").read_text(encoding="utf-8"))
            check([s["text"] for s in committed["scenes"]] == [s["text"] for s in m["scenes"]] and committed.get("preset") == "dialog", "the committed manifest is this fixture's")
            # a manifest read in one voice does not build under another
            src = (tmp / "voices.scene.js").read_text(encoding="utf-8")
            (tmp / "voices.scene.js").write_text(src.replace("//@voice dialog", "//@voice hype").replace("voices: {", "voicesX: {"), encoding="utf-8")
            r = subprocess.run([sys.executable, str(ROOT / "build.py"), str(tmp / "voices.scene.js"), "--out", str(tmp / "out")], capture_output=True, text=True)
            check(r.returncode != 0 and "was narrated in the dialog voice" in (r.stdout + r.stderr), f"the build refuses a manifest narrated in another preset: {(r.stdout + r.stderr)[-300:]}")
        # an estimate honours the directions and a preset's speed
        (tmp / "e.scene.js").write_text("//@title E\n//@bg #000000\n//@ui #ffffff\n//@style flat\n//@fonts default\n//@music mood=calm\n(function () { Reel.video({ scenes: ["
                                        "{ bg: 'day', title: 'A', say: 'One two three. [pause 1] Four five six.' }, { bg: 'day', title: 'B', say: 'One two three. Four five six.' }] }); })();\n", encoding="utf-8")
        r = subprocess.run([sys.executable, str(ROOT / "reely.py"), "narrate", str(tmp / "e.scene.js"), "--estimate"], capture_output=True, text=True)
        check(r.returncode == 0, f"--estimate with a direction: {r.stderr[-300:]}")
        if r.returncode == 0:
            m = json.loads((tmp / "e.narration.json").read_text(encoding="utf-8"))
            a0, b0 = m["scenes"][0], m["scenes"][1]
            # from the first word to the cut (scene 1's lead is the hook's 0.3 s, scene 2's the default)
            sa, sb = (sc["start"] + sc["duration"] - sc["words"][0][1] for sc in (a0, b0))
            check(len(a0["words"]) == 6 and abs((sa - sb) - 1.0) < 0.05, f"--estimate: a [pause 1] is one second, never a word ({sa:.2f} s against {sb:.2f} s from the first word)")
        r = subprocess.run([sys.executable, str(ROOT / "reely.py"), "narrate", str(tmp / "e.scene.js"), "--estimate", "--preset", "hipe"], capture_output=True, text=True)
        check(r.returncode != 0 and "did you mean 'hype'" in r.stderr, "--preset with a wrong name is refused with the nearest")
else:
    print("· different / narrate: espeak-ng or ffmpeg is not available — skipped")

if FAILED:
    print(f"\n{len(FAILED)} check(s) failed")
    sys.exit(1)
print("✓ voicestyle: prosody, speakable, presets, the DSP, timings through a delivery, every preset a different read, narrate")
