#!/usr/bin/env python3
"""
reely — one command line for the whole pipeline.

    reely new ice --topic "Why does ice float?"      scaffold videos/ice.scene.js from the director's arc
    reely script "Why does ice float?"               print the director's brief (beats, word budgets) for a topic
    reely narrate videos/ice.scene.js                record the narration, write the manifest (audio + word timings)
    reely dev videos/ice.scene.js                    live preview + editor: a timeline, a panel that edits the scene, rebuilt on save
    reely preview videos/ice.scene.js --scene 3      one test frame as a PNG, in a few seconds
    reely real                                       what a realistic shot can name: subjects, sets, lights, camera moves
    reely check videos/ice.scene.js                  QA sheet + layout checks (exit 1 on any error)
    reely render videos/ice.scene.js                 record the mp4 (unchanged scenes are reused)
    reely qa videos/ice.scene.js                     automatic QA: sheet + layout, broken frames and loudness of the mp4
    reely render videos/ice.scene.js --proxy         a 540×960 fast proxy → out/ice/ice.proxy.mp4 (its own cache)
    reely judge videos/ice.scene.js                  the proxy measured against judge.bar.json (exit 0 when it clears)
    reely reverse out/ice/ice.mp4                    the scene file back out of a recorded mp4; any other mp4 → a measured scaffold
    reely perfect videos/ice.scene.js                judge → safe mechanical fixes → judge again; the rest is listed
    reely concepts "Why does ice float?"             three competing concepts, scored (novelty against the ledger, cost, fit)
    reely direct videos/ice.scene.js --proxy-only    the whole pipeline unattended; stops where a person is needed
    reely fingerprint videos/ice.scene.js [--add]    the layout against the delivered ones in videos/.ledger.json
    reely build videos/ice.scene.js | --all          bundle one video, or every video in videos/
    reely catalog [--write | --check]                the block, object and engine-module catalog (generated from the code)

build / check / render pass every other option straight to build.py / sheet.py / record.py, which keep working
on their own. The usual loop for a new video:  new → write the scenes → narrate → dev → check → render.
Every tools/<name>.py with a HELP line and a main(argv) function is a subcommand as well (see find_tools).
"""
import argparse
import hashlib
import http.server
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import time
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))
import build as builder  # noqa: E402
from tools import groove as G  # noqa: E402

MIN_SCENE, MAX_SCENE = builder.SCENE_SECONDS_RANGE  # 1.5–60 s; under builder.SHORT_BEAT (2.5 s) a scene is a "short beat"
STOP = re.compile(r"[.,!?;:…—–]$")


def say(msg=""):
    print(msg, flush=True)


def fail(msg):
    print(f"\n{builder.tint(31, 'REELY')}  {msg}", file=sys.stderr)
    sys.exit(2)


def run_tool(script, args):
    """Hand over to one of the classic scripts with the same interpreter; its exit code is ours."""
    sys.exit(subprocess.call([sys.executable, str(ROOT / script), *args]))


# ══════════════════════════ narrate ═════════════════════════════════════════
def word_weights(words):
    """Relative spoken length of each word — the same rule as Reel.cues in engine.js (letters, plus a breath after punctuation)."""
    return [max(2, len(re.sub(r"[^\w]", "", w))) + (2.5 if STOP.search(w) else 0) for w in words]


def spread(words, t0, t1):
    """Word timings [[w, t0, t1], …] inside a measured span of speech."""
    wt = word_weights(words)
    total, t, out = sum(wt), t0, []
    for w, k in zip(words, wt):
        d = (t1 - t0) * k / total
        pause = d * 2.5 / k if STOP.search(w) else 0
        out.append([w, round(t, 3), round(t + d - pause, 3)])
        t += d
    return out


def read_wav(path):
    """(mono float samples, sample rate) of a 16-bit PCM WAV."""
    with wave.open(str(path), "rb") as w:
        n, ch, sr, width = w.getnframes(), w.getnchannels(), w.getframerate(), w.getsampwidth()
        raw = w.readframes(n)
    if width != 2:
        fail(f"{path.name}: expected 16-bit PCM audio from the voice (got {width * 8}-bit)")
    data = struct.unpack(f"<{n * ch}h", raw)
    return [sum(data[i:i + ch]) / ch / 32768.0 for i in range(0, len(data), ch)], sr


def trim(samples, sr, floor=0.012):
    """Cut the silence off both ends (keeping 10 ms of air)."""
    a, b, pad = 0, len(samples), int(sr * 0.01)
    while a < b and abs(samples[a]) < floor:
        a += 1
    while b > a and abs(samples[b - 1]) < floor:
        b -= 1
    return samples[max(0, a - pad):min(len(samples), b + pad)]


def voice_command(a, words=()):
    """
    What speaks one chunk of text into a WAV file: ({text}, {out}) → argv to run, or a function that writes the file itself
    (the neural voice, tools/tts.py) — and the voice's label for the manifest.
    """
    if getattr(a, "engine", "espeak") == "kokoro":
        from tools import tts
        try:
            k = tts.Kokoro(a.voice or tts.DEFAULT_VOICE, getattr(a, "speed", 1.0) or 1.0, words=words)
        except (tts.VoiceMissing, ValueError) as e:
            fail(str(e))

        def speak(text, out, voice=None):
            x, sr = k.say(text, voice)
            write_wav(out, [(0.0, x)], len(x), sr)
        return speak, k.label
    if a.tts_cmd:
        return lambda text, out: [x.replace("{text}", text).replace("{out}", str(out)) for x in __import__("shlex").split(a.tts_cmd)], f"custom: {a.tts_cmd}"
    exe = shutil.which("espeak-ng") or shutil.which("espeak")
    if not exe:
        fail("no voice found. Install espeak-ng for a draft voice, pass your own with\n"
             "    --tts-cmd 'my-tts --text {text} --out {out}'      (must write a WAV file)\n"
             "bring a finished recording with --audio voice.mp3 --words words.json, or use --estimate for timings without audio.")
    voice = a.voice or "en-us"
    from tools import tts
    return lambda text, out, own=None: [exe, "-v", tts.espeak_for(own or voice), "-s", str(a.rate), "-w", str(out), text], f"{Path(exe).name} {voice} {a.rate} wpm"


def chunks_of(text, by_phrase):
    """Split a scene's text where the voice breathes. Returns [(words, gap after in seconds)]."""
    words, out, cur = text.split(), [], []
    for w in words:
        cur.append(w)
        end = re.search(r"[.!?…]$", w)
        if end or (by_phrase and STOP.search(w)):
            out.append((cur, 0.34 if end else 0.2))
            cur = []
    if cur:
        out.append((cur, 0.3))
    return out


def grid_snap(lines, wrap=None):
    """
    `reely narrate --grid`: a scene that starts at t0 and needs d seconds is held until the next line of the music's grid (a beat
    or a bar line, global seconds) — (d on the grid, the seconds of tail it added). Past the last line nothing is added.
    `wrap` (a //@loop on video: its bar lines): the last scene (`last=True`) is held until the next of those instead, so the
    loop is a whole number of bars — the score then plays the tempo the grid was measured at (a loop whose length is not
    whole bars bends its tempo to fit, and the grid would no longer be the music's).
    """
    def snap(t0, d, last=False):
        end = t0 + d
        nxt = next((x for x in (wrap if last and wrap else lines) if x >= end - 1e-4), None)
        if nxt is None:
            return d, 0.0
        held = round(nxt - t0, 6)
        return held, round(held - d, 6)
    return snap


def narrate_tts(scenes, a, work, paces, snap=None, groove=None, voices=None):
    """
    Speak every scene chunk by chunk, measure each chunk, and lay the audio out on the video's timeline. `groove`
    ({ lines, unit, stretch }, `--groove`): each chunk is placed (and time-stretched, ±6 %) so its stressed onsets land on
    the grid's lines (tools/groove.py); out[0]["groove"] then holds the share on the grid before and after.
    """
    from tools import align
    neural = getattr(a, "engine", "espeak") == "kokoro"
    if neural:  # numbers, years, symbols spelled out: the neural voice skips what its lexicon lacks (tools/tts.py)
        from tools import tts
        speakable = tts.speakable
    else:
        speakable = lambda w: w.replace("*", "")  # noqa: E731 — *emphasis* is for the eye: the voice does not read the stars
    voices = list(voices or [None] * len(scenes))  # a scene's own `voice:` (its speaker), else --voice
    if neural:
        bad = [f"scene {i + 1}: {tts.check_voice(v)}" for i, v in enumerate(voices) if v and tts.check_voice(v)]
        if bad:
            fail("\n       ".join(bad))
    elif a.tts_cmd and any(voices):
        say("  ! the scenes' own `voice:` is for --engine kokoro (and espeak-ng drafts): --tts-cmd speaks every scene in its one voice")
        voices = [None] * len(scenes)
    cmd, label = voice_command(a, [speakable(w) for text in scenes for w in text.split()])
    if any(voices):
        default = a.voice or ("af_heart" if neural else "en-us")
        label += " · scene voices " + ", ".join(f"{i + 1}={v}" for i, v in enumerate(voices) if v and v != default)
    timed = align.available()  # words and phonemes from espeak-ng's own events, carried onto the voice (tools/align.py)
    sr_out, spoken = 44100, []
    for i, text in enumerate(scenes):
        chunks = []
        for j, (ws, gap) in enumerate(chunks_of(text, not (a.tts_cmd or neural))):  # a neural voice reads whole sentences: its own prosody
            wav = work / f"s{i:02d}_{j:02d}.wav"
            said = [speakable(w) for w in ws]
            if neural:
                cmd(" ".join(said), wav, voices[i])
            else:
                r = subprocess.run(cmd(" ".join(said), wav, voices[i]) if not a.tts_cmd else cmd(" ".join(said), wav), capture_output=True, text=True)
                if r.returncode != 0 or not wav.is_file():
                    fail(f"the voice command failed on scene {i + 1}: {(r.stderr or r.stdout).strip()[-400:]}")
            pcm = work / f"s{i:02d}_{j:02d}.pcm.wav"  # whatever the voice wrote → 44.1 kHz mono 16-bit
            subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav), "-ac", "1", "-ar", str(sr_out), "-c:a", "pcm_s16le", str(pcm)], check=True)
            samples = trim(read_wav(pcm)[0], sr_out)
            at = None
            if timed and any(norm(w) for w in said):
                who = voices[i] or a.voice or ""
                aw, ap = align.timings(said, samples, sr_out, voice="en-gb" if who.startswith(("bf_", "bm_", "en-gb")) else "en-us")
                at = ([[w, t0, t1] for w, (_, t0, t1) in zip(ws, aw)], ap)  # the words as written (stars and all)
            chunks.append((ws, gap, samples, at))
        spoken.append(chunks)
    breaths = neural and not getattr(a, "no_breaths", False)
    out, pieces, before, end = tts_layout(spoken, paces, sr_out, snap, measure=bool(groove), breaths=breaths)
    if groove:
        out, pieces, after, end = tts_layout(spoken, paces, sr_out, snap, groove, breaths=breaths)
        out[0]["groove"] = {"before": G.fraction(before, groove["lines"]), "after": G.fraction(after, groove["lines"]), "onsets": len(after)}
    for sc, text in zip(out, scenes):
        sc["text"] = text
    end = round(end * sr_out)
    wav = work / "narration.wav"
    room = getattr(a, "room", None) or ("booth" if neural else "none")
    post = None
    if room != "none":
        from tools import tts
        post = lambda x: tts.room(x, sr_out, room)  # noqa: E731
        label += f" · room {room}"
    if breaths:
        label += " · breaths"
    write_wav(wav, pieces, end, sr_out, post)
    return out, wav, label


def narrate_styled(scenes, a, work, paces, snap, groove, parts):
    """
    The narration in a STYLE (tools/voicestyle.py): `parts` — per scene [{ text, who, d }], d a delivery (a preset, a
    scene's `voice`, a member of the cast) — each spoken by its speaker at its speed, timed on the raw voice
    (tools/align.py), then delivered: pace, pitch, pauses, emphasis and the broadcast chain, every word and phoneme
    carried through the map each step moved time by. The same layout as narrate_tts (tts_layout) puts it on the timeline.
    """
    import numpy as np
    from tools import align, prosody, tts
    from tools import voicestyle as VS
    neural = getattr(a, "engine", "espeak") == "kokoro"
    custom = bool(a.tts_cmd) and not neural
    speakable = tts.speakable if neural else (lambda w: w.replace("*", ""))
    rows = [[{**p, "tokens": prosody.parse(p["text"])} for p in row] for row in parts]
    ds = [p["d"] for row in rows for p in row]
    exe = k = None
    if neural:
        said_all = [speakable(t["w"]) for row in rows for p in row for t in p["tokens"]["tokens"]]
        try:
            k = tts.Kokoro(a.voice or tts.DEFAULT_VOICE, getattr(a, "speed", 1.0) or 1.0, words=said_all,
                           blends=[d["speaker"] for d in ds if isinstance(d["speaker"], dict)])
        except (tts.VoiceMissing, ValueError) as e:
            fail(str(e))
        for d in ds:
            if isinstance(d["speaker"], str) and tts.check_voice(d["speaker"]):
                fail(tts.check_voice(d["speaker"]))
    elif not custom:
        exe = shutil.which("espeak-ng") or shutil.which("espeak")
        if not exe:
            fail("no voice found. Install espeak-ng for a draft voice, use --engine kokoro, or pass your own with --tts-cmd")
    timed = align.available()
    sr_out, spoken, by_voice, sentence = 44100, [], {}, 0

    def who_speaks(d):  # --voice names the speaker of every delivery that did not write its own
        if neural:
            return d["speaker"] if (d.get("own_speaker") or not a.voice) else a.voice
        own = d["speaker"] if d.get("own_speaker") else None
        # (espeak-ng ignores a variant after `en-gb`; `en`, its British English, takes it)
        return re.sub(r"^en-gb\+", "en+", tts.espeak_for(own)) if own else (a.voice or d["espeak"].get("voice") or "en-us")

    for i, row in enumerate(rows):
        chunks, lead_pause = [], 0.0
        for p in row:
            d, toks = p["d"], p["tokens"]["tokens"]
            lead_pause += p["tokens"]["lead"]
            groups, cur = [], []
            for tok in toks:  # where the voice breathes: a sentence (a neural voice reads it whole), or every phrase (the draft)
                cur.append(tok)
                if tok["end"] or (not (neural or custom) and STOP.search(tok["w"].replace("*", ""))):
                    groups.append(cur)
                    cur = []
            if cur:
                groups.append(cur)
            for j, ctoks in enumerate(groups):
                n = len(chunks)
                wav = work / f"s{i:02d}_{n:02d}.wav"
                ws = [t["w"] for t in ctoks]
                said = [speakable(w) for w in ws]
                pace = VS.sentence_speed(d, sentence, i)
                sentence += 1 if ctoks[-1]["end"] else 0
                speaker = who_speaks(d)
                if neural:
                    x, sr = k.say(" ".join(said), speaker, d["speed"] * pace)
                    write_wav(wav, [(0.0, x)], len(x), sr)
                else:
                    es = d["espeak"]
                    cmd = ([x.replace("{text}", " ".join(said)).replace("{out}", str(wav)) for x in __import__("shlex").split(a.tts_cmd)] if custom else
                           [exe, "-v", speaker, "-s", str(int(round(a.rate * es.get("rate", 1.0) * pace))), *(["-p", str(es["pitch"])] if "pitch" in es else []),
                            *(["-g", str(es["gap"])] if es.get("gap") else []), "-w", str(wav), " ".join(said)])
                    r = subprocess.run(cmd, capture_output=True, text=True)
                    if r.returncode != 0 or not wav.is_file():
                        fail(f"the voice command failed on scene {i + 1}: {(r.stderr or r.stdout).strip()[-400:]}")
                pcm = work / f"s{i:02d}_{n:02d}.pcm.wav"
                subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(wav), "-ac", "1", "-ar", str(sr_out), "-c:a", "pcm_s16le", str(pcm)], check=True)
                samples = trim(read_wav(pcm)[0], sr_out)
                dur = len(samples) / sr_out
                phones = []
                if timed and any(norm(w) for w in said):
                    accent = speaker if isinstance(speaker, str) else max(speaker, key=speaker.get)
                    aw, phones = align.timings(said, samples, sr_out, voice="en-gb" if accent.startswith(("bf_", "bm_", "en-gb")) else "en-us")
                    spans = [(t0, t1) for _, t0, t1 in aw]
                else:
                    spans = [(t0, t1) for _, t0, t1 in spread(ws, 0.0, dur)]
                y, tmap = VS.deliver(np.asarray(samples), sr_out, ctoks, spans, d, seed=1000 * i + n + 1, native_pitch=not (neural or custom))
                fit = lambda t, end=len(y) / sr_out: round(float(min(end, max(0.0, tmap(t)))), 3)  # noqa: E731
                at = ([[w, fit(t0), fit(t1)] for w, (t0, t1) in zip(ws, spans)], [q for q in ([ph, fit(t0), fit(t1)] for ph, t0, t1 in phones) if q[2] > q[1]])
                last = p is row[-1] and j == len(groups) - 1
                gap = VS.gap_after(ctoks[-1], 0.34 if ctoks[-1]["end"] else 0.3 if last else 0.2, d, last)
                if last and ctoks[-1]["pause"]:  # the scene's tail replaces the last gap: a [pause] written there is part of the voice
                    y = np.concatenate([y, np.zeros(int(round(ctoks[-1]["pause"] * sr_out)))])
                opts = {"breath": 0.0 if getattr(a, "no_breaths", False) else d["breaths"], "before": lead_pause if not chunks else 0.0, "key": d["key"], "d": d}
                by_voice.setdefault(d["key"], []).append(y)
                chunks.append([ws, gap, y, at, opts])
        spoken.append(chunks)
    gains = {key: VS.level_gain(xs, sr_out, next(c[4]["d"] for sc in spoken for c in sc if c[4]["key"] == key)) for key, xs in by_voice.items()}
    for sc in spoken:  # every voice at its level, none over the ceiling
        for c in sc:
            c[2] = VS.limit(c[2] * gains[c[4]["key"]])
    breaths = neural and not getattr(a, "no_breaths", False)
    out, pieces, before, end = tts_layout(spoken, paces, sr_out, snap, measure=bool(groove), breaths=breaths)
    if groove:
        out, pieces, after, end = tts_layout(spoken, paces, sr_out, snap, groove, breaths=breaths)
        out[0]["groove"] = {"before": G.fraction(before, groove["lines"]), "after": G.fraction(after, groove["lines"]), "onsets": len(after)}
    for sc, text in zip(out, scenes):
        sc["text"] = text

    def name(d):
        sp = who_speaks(d)
        return tts.blend_key(sp) if isinstance(sp, dict) else sp
    seen = []
    for row in rows:
        for p in row:
            lab = (f"{p['who']}: " if p["who"] else "") + f"{p['d']['preset']} ({name(p['d'])})"
            if lab not in seen:
                seen.append(lab)
    label = ("kokoro (Kokoro-82M v1.0, Apache-2.0)" if neural else f"custom: {a.tts_cmd}" if custom else f"{Path(exe).name} {a.rate} wpm") + " · " + " · ".join(seen)
    wav = work / "narration.wav"
    room = getattr(a, "room", None) or ("booth" if neural else "none")
    post = None
    if room != "none":
        post = lambda x: tts.room(x, sr_out, room)  # noqa: E731
        label += f" · room {room}"
    if breaths:
        label += " · breaths"
    write_wav(wav, pieces, round(end * sr_out), sr_out, post)
    return out, wav, label


def write_wav(path, pieces, length, sr, post=None):
    """Mono 16-bit WAV of `length` samples with every piece (start in seconds, samples) laid in; `post`: track → track (the room)."""
    import numpy as np
    track = np.zeros(length)
    for t, x in pieces:
        x = np.asarray(x, dtype=np.float64)
        at = round(t * sr)
        n = max(0, min(len(x), length - at))
        track[at:at + n] += x[:n]
    if post is not None:
        track = post(track)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(np.clip(np.round(track * 32767), -32767, 32767).astype("<i2").tobytes())


def chunk_onsets(ws, samples, sr):
    """A spoken chunk's stressed onsets, in seconds from its start (tools/groove.py on the chunk's own level)."""
    from tools import _voice
    amp = _voice.measure(samples, sr=sr)[0]
    return G.stressed_onsets([[w, t0, t1] for w, t0, t1 in spread(ws, 0.0, len(samples) / sr)], amp, _voice.HOP)


def tts_layout(spoken, paces, sr, snap=None, groove=None, measure=False, breaths=False):
    """
    Lay the spoken chunks out on the timeline → (scenes [{text, duration, words, held, grid}], pieces [(start, samples)],
    stressed onsets in seconds). Without `groove`: each chunk follows the one before after its gap (the classic layout).
    With it: each chunk's start moves inside the silence before it (never closer than tools/groove.MIN_GAP to the chunk
    before; the first of a scene at most 0.15 s into its lead) or up to one grid unit later, and it is stretched ±6 %.
    """
    t, out, pieces, onsets, prev_end = 0.0, [], [], [], -1e9
    for i, chunks in enumerate(spoken):
        t0 = t
        t += paces[i]["lead"]
        words, phones, gap, gap_before = [], [], 0.0, 1.0
        for j, chunk in enumerate(chunks):
            ws, gap, samples = chunk[:3]
            at = chunk[3] if len(chunk) > 3 else None
            own = chunk[4] if len(chunk) > 4 else {}  # a styled chunk (tools/voicestyle.py): a [pause] before it, its breath
            t += own.get("before", 0.0)
            natural, f = t, 1.0
            ons = chunk_onsets(ws, samples, sr) if groove or measure else []
            if groove:
                early = min(0.15, 0.3 * paces[i]["lead"]) if j == 0 else max(0.0, natural - prev_end - G.MIN_GAP)
                lo = max(prev_end + G.MIN_GAP, natural - early)
                start, f, _ = G.place(ons, natural, lo, natural + groove["unit"], groove["lines"], groove["unit"], groove["stretch"])
                if f != 1.0:
                    samples = G.wsola(samples, f, sr)
                t = start
            dur = len(samples) / sr
            if breaths and gap_before >= 0.3 and own.get("breath", 1) > 0:  # a breath in before a phrase that follows a pause (tools/tts.py), never over the voice
                from tools import tts
                b = tts.breath(1000 * i + j + 1, sr, **({"gain": own["breath"]} if "breath" in own else {}))
                start = t - 0.05 - len(b) / sr
                if start >= max(0.0, prev_end + 0.04):
                    pieces.append((start, b))
            pieces.append((t, samples))
            if at:  # aligned: the voice's own word and phoneme timings (stretched with the chunk)
                words += [[w, round(t + f * a0, 3), round(t + f * a1, 3)] for w, a0, a1 in at[0]]
                phones += [[p, round(t + f * a0, 3), round(t + f * a1, 3)] for p, a0, a1 in at[1]]
            else:
                words += spread(ws, t, t + dur)
            onsets += [round(t + f * o, 4) for o in ons]
            prev_end = t + dur
            gap_before = gap
            t += dur + gap
        t = t - gap + paces[i]["tail"]  # the last gap is the tail
        need = round(t - t0 + 0.004, 2)
        d = max(MIN_SCENE, need)  # a sentence shorter than the shortest scene is held: the rest is tail
        d, grid = snap(t0, d, last=i == len(spoken) - 1) if snap else (d, 0.0)  # --grid: held on to the music's next line
        t = round(t0 + d, 6)
        out.append({"text": None, "duration": d, "words": words, "held": round(d - need - grid, 2), "grid": grid, **({"phones": phones} if phones else {})})
    return out, pieces, onsets, t


def narrate_estimate(scenes, a, paces, snap=None, parts=None):
    """
    No audio: time the words at a reading pace. The video gets real per-scene durations and word anchors; a voice can replace it later.
    `parts` (a styled narration, tools/voicestyle.py): each part at its delivery's speed, a [pause] and an ellipsis where they are written.
    """
    from tools import prosody
    t, out = 0.0, []
    per_weight = 60.0 / (a.rate * 4.4)  # calibrated against a real voice: an average English word weighs ≈ 4.4 (letters + its share of the pauses)
    for n, (text, pace) in enumerate(zip(scenes, paces)):
        t0 = t
        if parts and any(p["d"] for p in parts[n]):
            from tools import voicestyle as VS
            words, at = [], t0 + pace["lead"]
            for p in parts[n]:
                P, d = prosody.parse(p["text"]), p["d"]
                at += P["lead"]
                toks = P["tokens"]
                ws = [x["w"] for x in toks]
                got = spread(ws, at, at + sum(word_weights(ws)) * per_weight / d["speed"])
                shift = 0.0
                for tok, w in zip(toks, got):
                    words.append([w[0], round(w[1] + shift, 3), round(w[2] + shift, 3)])
                    shift += (tok["pause"] or 0.0) + (VS.DOTS * d["pause"] if tok["dots"] else 0.0)
                at = (got[-1][2] if got else at) + shift + (0.34 * d["pause"] if p is not parts[n][-1] else 0.0)
            speech = at - t0 - pace["lead"]
        else:
            ws = prosody.words(text)
            speech = sum(word_weights(ws)) * per_weight
            words = spread(ws, t0 + pace["lead"], t0 + pace["lead"] + speech)
        need = round(pace["lead"] + speech + pace["tail"], 2)
        d = max(MIN_SCENE, need)  # a sentence shorter than the shortest scene is held: the rest is tail
        d, grid = snap(t0, d, last=n == len(scenes) - 1) if snap else (d, 0.0)  # --grid: held on to the music's next line
        t = round(t0 + d, 6)
        out.append({"text": text, "duration": d, "words": words, "held": round(d - need - grid, 2), "grid": grid})
    return out, None, f"estimate {a.rate} wpm (no audio)"


def norm(w):
    return re.sub(r"[^\w]", "", str(w).lower())


def cut_between(end, nxt, lead, tail=None, asked=False):
    """
    Where a finished recording is cut between two scenes: `end` is when the last word of the first one ends, `nxt` when the
    first word of the second starts. `lead` — the second scene's — puts the cut that long before its word; a `tail` (given
    only when the first scene wrote one and the second wrote no lead) puts it that long after the last word instead. The
    cut always stays in the gap between the two words. A cut the scene file asked for (`asked`) may sit right on a word;
    the default leaves a breath (0.1 s) after the last one where the gap has room for it.
    """
    want = end + tail if tail is not None else nxt - lead
    return min(max(end if asked else end + 0.1, want), max(nxt, end))


def read_timed(a):
    """The word timestamps of --words: [(word, t0, t1)] (Whisper segments, ElevenLabs words, or [word, t0, t1] lists)."""
    try:
        raw = json.loads(Path(a.words).read_text(encoding="utf-8"))
    except (OSError, ValueError) as e:
        fail(f"--words: cannot read {a.words}: {e}")
    raw = raw.get("words", raw.get("segments", raw)) if isinstance(raw, dict) else raw
    if raw and isinstance(raw[0], dict) and "words" in raw[0]:  # Whisper segments → flat word list
        raw = [w for seg in raw for w in seg["words"]]
    timed = []
    for x in raw:
        w, t0, t1 = (x[0], x[1], x[2]) if isinstance(x, list) else (x.get("word", x.get("w", x.get("text"))), x.get("start", x.get("t0")), x.get("end", x.get("t1")))
        if norm(w):
            timed.append((str(w).strip(), float(t0), float(t1)))
    return timed


def groove_recording(path, timed, groove, sr=44100):
    """
    `--groove` on a finished recording: each phrase (words closer than tools/groove.PHRASE_GAP) moves inside the silences
    around it so its stressed onsets land on the grid — never closer than MIN_GAP to its neighbours, never past the next
    phrase as recorded — and is time-stretched only with --stretch (groove["stretch"] > 0). Each phrase carries half of
    the silence on either side (15 ms fades); what lies between them is silence.
    → (timed words as moved, samples, { before, after, onsets }).
    """
    import numpy as np
    from tools import _voice
    try:
        mono = _voice.decode(path, sr=sr)
    except _voice.VoiceError as e:
        fail(f"--groove: {e}")
    amp = _voice.measure(mono, sr=sr)[0]
    phrases = G.phrases_of(timed)
    lines, unit = groove["lines"], groove["unit"]
    new, pieces, before, after, prev_end = list(timed), [], [], [], -1e9
    total = len(mono) / sr
    for n, (a, b) in enumerate(phrases):
        p0, p1 = timed[a][1], timed[b][2]
        ons = [o - p0 for o in G.stressed_onsets([list(w) for w in timed[a:b + 1]], amp, _voice.HOP)]
        before += [p0 + o for o in ons]
        nxt = timed[phrases[n + 1][0]][1] if n + 1 < len(phrases) else None
        prv = timed[phrases[n - 1][1]][2] if n else 0.0
        stretch = groove["stretch"]
        lo = max(prev_end + G.MIN_GAP, 0.0, p0 - unit)
        hi = (nxt - G.MIN_GAP - (p1 - p0) * (1 + stretch)) if nxt is not None else p0 + unit
        hi = min(hi, p0 + unit)
        s, f, _ = G.place(ons, p0, lo, max(lo, hi), lines, unit, stretch)
        pre = min(0.25, (p0 - prv) / 2) if n else min(0.25, p0)
        post = min(0.25, ((nxt - p1) / 2) if nxt is not None else total - p1)
        seg = mono[max(0, round((p0 - pre) * sr)):round((p1 + post) * sr)]
        if f != 1.0:
            seg = G.wsola(seg, f, sr)
        fade = min(len(seg) // 2, round(0.015 * sr))
        if fade:
            ramp = np.linspace(0, 1, fade)
            seg = seg.copy()
            seg[:fade] *= ramp
            seg[-fade:] *= ramp[::-1]
        pieces.append((max(0.0, s - f * pre), seg))
        for i in range(a, b + 1):
            w, t0, t1 = timed[i]
            new[i] = (w, round(s + f * (t0 - p0), 3), round(s + f * (t1 - p0), 3))
        after += [s + f * o for o in ons]
        prev_end = s + f * (p1 - p0)
    end = max([total] + [t + len(x) / sr for t, x in pieces])
    return new, pieces, end, {"before": G.fraction(before, lines), "after": G.fraction(after, lines), "onsets": len(after)}


def narrate_external(scenes, a, paces, lines=None, timed=None):
    """
    A finished recording plus its word timestamps (Whisper, ElevenLabs, …): cut it into scenes at the sentence boundaries.
    One recording can be cut into short beats on its words: `lead: 0` on a scene starts it exactly on its first word.
    `lines` (--grid): the music's beats or bar lines — a cut moves onto the one nearest to it inside the silence between the
    two sentences (a recording cannot be stretched); where none falls in that gap the cut stays, and the table says so.
    `timed`: the words as `--groove` moved them (groove_recording), instead of reading --words.
    """
    from tools import prosody
    timed = read_timed(a) if timed is None else timed
    out, k, t0 = [], 0, 0.0
    for i, text in enumerate(scenes):
        ws = [w for w in prosody.words(text) if norm(w)]
        got = timed[k:k + len(ws)]
        bad = next((n for n, (w, g) in enumerate(zip(ws, got)) if norm(w) != norm(g[0])), None)
        if len(got) < len(ws) or bad is not None:
            n = len(got) if bad is None else bad
            fail(f"--words does not match the script in scene {i + 1} at word {n + 1}: the script says {ws[n] if n < len(ws) else '(end)'!r}, "
                 f"the recording says {got[n][0] if n < len(got) else '(nothing)'!r}. Re-align the recording or fix the `say` text.")
        k += len(ws)
        nxt = timed[k][1] if k < len(timed) else None
        if nxt is None:
            end = got[-1][2] + paces[i]["tail"]
        else:
            after = paces[i + 1] if i + 1 < len(paces) else {"lead": a.lead, "asked": ()}
            own_tail = "tail" in paces[i]["asked"] and "lead" not in after["asked"]  # the next scene's lead wins where both are written
            end = cut_between(got[-1][2], nxt, after["lead"], paces[i]["tail"] if own_tail else None, asked=own_tail or "lead" in after["asked"])
        grid = 0.0
        if lines is not None:  # --grid: the line nearest to the cut, inside the gap between this sentence and the next
            lo, hi = max(got[-1][2], t0 + MIN_SCENE), (nxt if nxt is not None else float("inf"))
            inside = [x for x in lines if lo - 1e-6 <= x <= hi + 1e-6 and (nxt is not None or x >= end - 1e-4)]
            pick = min(inside, key=lambda x: abs(x - end)) if inside else None
            grid = None if pick is None else round(pick - end, 6)
            end = end if pick is None else pick
        d = round(end - t0, 2) if grid is None or lines is None else round(end - t0, 6)  # a cut on the grid stays exactly on it
        t1 = round(t0 + d, 6)
        fit = lambda x: round(min(max(x, t0), t1), 3)  # noqa: E731 — a cut on a word is rounded to 10 ms: the word stays inside its scene
        out.append({"text": text, "duration": d, "words": [[w, fit(g[1]), fit(g[2])] for w, g in zip(prosody.words(text), got)], "held": 0.0, "grid": grid})
        t0 = t1
    if k < len(timed):
        fail(f"--words has {len(timed) - k} more words than the script (first extra: {timed[k][0]!r})")
    return out, Path(a.audio), f"recording {Path(a.audio).name}"


def cmd_narrate(a):
    scene = Path(a.scene).resolve()
    if not scene.is_file():
        fail(f"not found: {a.scene}")
    try:
        script = builder.read_script(scene)
    except builder.BuildError as e:
        fail(str(e.args[0]))
    scenes = [builder.tidy(s) for s in script["say"]]
    missing = [i + 1 for i, s in enumerate(scenes) if not s]
    if missing:
        fail(f"every scene needs narration text: add  say: '…'  to scene(s) {', '.join(map(str, missing))} of {scene.name}")
    if a.lead < 0 or a.tail < 0:
        fail("--lead and --tail are seconds, 0 or more")
    # The voice: //@voice <preset> (or --preset), a scene's `voice`, the video's `voices` and the directions in the says
    # (tools/voicestyle.py, tools/prosody.py). A video that writes none of them is read exactly as it always was.
    from tools import tts as _tts
    from tools import voicestyle as VS
    try:
        parts, voiced = VS.plan(scenes, script.get("voice"), script.get("dialog"), script.get("voices"), builder.parse_meta(scene.read_text(encoding="utf-8")).get("voice"),
                                getattr(a, "preset", None), speakers=_tts.VOICES)
    except VS.VoiceError as e:
        fail(str(e))
    # Every scene's own pace: `lead` / `tail` in seconds or `pace: 'tight'` next to `say`; --lead / --tail are the defaults.
    paces, wrong = [], []
    looping = builder.parse_meta(scene.read_text(encoding="utf-8")).get("loop") == "on"
    for i, ask in enumerate(script.get("pace") or [None] * len(scenes)):
        lead, tail, bad = builder.scene_pace(ask, a.lead, a.tail, where=f"scene {i + 1}")
        if builder.hook_lead(i, ask, looping):
            lead = min(lead, builder.HOOK_LEAD)  # the hook: scene 1's first word by 0.3 s unless it writes its own pace
        wrong += bad
        paces.append({"lead": lead, "tail": tail, "asked": tuple(k for k, v in (("lead", lead), ("tail", tail)) if abs(v - getattr(a, k)) > 1e-9 or (ask or {}).get(k) is not None)})
    if wrong:
        fail("\n       ".join(wrong))
    stem = re.sub(r"\.scene$", "", scene.stem)
    manifest_path = scene.parent / f"{stem}.narration.json"
    old = None
    if manifest_path.is_file():
        try:
            old = json.loads(manifest_path.read_text(encoding="utf-8"))
        except ValueError:
            pass
    if bool(a.audio) != bool(a.words):
        fail("--audio and --words go together: the recording and its word timestamps")
    grid = lines = snap = None
    a.grid = getattr(a, "grid", None)  # a caller that builds its own arguments (the tests) may leave it out
    if a.grid:  # the music's grid, as modules/beats.js computes it (the score at its tempo as written: lock off)
        try:
            grid = builder.music_grid(scene)
        except builder.BuildError as e:
            fail(f"--grid {a.grid}: " + "; ".join(e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]))
        lines = grid["downbeats" if a.grid == "bar" else "beats"]
        if not lines:
            fail(f"--grid {a.grid}: the music has no {'bar lines' if a.grid == 'bar' else 'beats'} to land on — try --grid beat, or `reely beats {a.scene}` to see what it found")
        # a loop's wrap is a cut too, and the one the score's fit hears: the last scene ends on a bar line
        looping = builder.parse_meta(scene.read_text(encoding="utf-8")).get("loop") == "on"
        snap = grid_snap(lines, grid["downbeats"] if looping and a.grid != "bar" else None)
    # --groove (or the scene file's voicescore: { groove }): the stressed syllables onto the music's beats / half-beats
    vs = script.get("voicescore") or {}
    a.groove = getattr(a, "groove", None) or vs.get("groove")
    groove = None
    if a.groove:
        if a.groove not in ("beat", "half"):
            fail(f"voicescore.groove: 'beat' or 'half' — got {a.groove!r}")
        if a.estimate:
            fail("--groove moves the voice's own stressed syllables onto the beat: it needs a voice — leave out --estimate (or --groove)")
        try:
            gg = grid or builder.music_grid(scene)
        except builder.BuildError as e:
            fail(f"--groove {a.groove}: " + "; ".join(e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]))
        glines = gg["halves" if a.groove == "half" else "beats"]
        if not glines:
            fail(f"--groove {a.groove}: the music has no beats to land on — `reely beats {a.scene}` shows what it found")
        stretch = G.MAX_STRETCH if (not a.audio or getattr(a, "stretch", False)) else 0.0
        groove = {"lines": glines, "unit": gg["beat"] / (2 if a.groove == "half" else 1), "stretch": stretch, "grid": gg}
    # loop: { narration: 'across' } — the last sentence runs on across a //@loop on video's wrap (tools/across.py)
    from tools import across as AC
    try:
        across = AC.ask_of(script.get("loopNarration"))
    except AC.AcrossError as e:
        fail(str(e))
    if across is not None:
        if builder.parse_meta(scene.read_text(encoding="utf-8")).get("loop") != "on":
            fail("loop: { narration: 'across' } runs the last sentence across a loop's wrap, and this video is not a loop — add //@loop on")
        if a.grid or a.groove:
            fail(f"--{'grid' if a.grid else 'groove'} and loop: {{ narration: 'across' }} do not go together: the cut into scene 1 falls inside the last sentence, not on the grid")
    with tempfile.TemporaryDirectory(prefix="reely-narrate-") as tmp:
        work = Path(tmp)
        if a.audio:
            if not Path(a.audio).is_file():
                fail(f"not found: {a.audio}")
            if groove:
                moved, pieces, end, stats = groove_recording(Path(a.audio), read_timed(a), groove)
                out, _, label = narrate_external(scenes, a, paces, lines, moved)
                src = work / "grooved.wav"
                write_wav(src, pieces, round(end * 44100), 44100)
                label += " (grooved" + (", stretched" if groove["stretch"] else "") + ")"
                out[0]["groove"] = stats
            else:
                out, src, label = narrate_external(scenes, a, paces, lines)
            from tools import align
            if align.available():  # a recording's words are timed: each word's phonemes share its span (tools/align.py)
                for sc in out:
                    sc["phones"] = align.phones_in_words([w for w in sc["words"] if norm(w[0]) and w[2] > w[1]])
        elif a.estimate:
            out, src, label = narrate_estimate(scenes, a, paces, snap, parts)
            if voiced["styled"] and voiced["preset"]:
                label += f" · preset {voiced['preset']}"
        else:
            if not shutil.which("ffmpeg"):
                fail("ffmpeg is needed to assemble the narration audio")
            if voiced["styled"]:
                out, src, label = narrate_styled(scenes, a, work, paces, snap, groove, parts)
            else:
                out, src, label = narrate_tts(scenes, a, work, paces, snap, groove, [p[0].get("legacy") for p in parts])
        wrap = None
        if across is not None:
            try:
                out, wrap = AC.layout(out, across["at"], min_scene=MIN_SCENE)
            except AC.AcrossError as e:
                fail(str(e))
            if src and wrap["delta"] > 0:  # the room for the overhang: silence at the head of the audio (every word moved by it)
                held = work / "across.wav"
                subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-af", f"adelay={round(wrap['delta'] * 1000)}:all=1",
                                "-ac", "1", str(held)], check=True)
                src = held
        audio_name = sha = None
        if src:
            copy = a.audio and not groove and not (wrap and wrap["delta"] > 0)
            ext = src.suffix.lower() if copy else ".mp3"
            audio_name = f"{stem}.narration{ext}"
            dest = scene.parent / audio_name
            if copy:
                if src.resolve() != dest.resolve():
                    shutil.copyfile(src, dest)
            else:  # mono speech: 96 kb/s mp3 is transparent and keeps the built page small (a grooved recording: 160 kb/s;
                # the espeak-ng draft voice, 22 kHz and band-limited, 48 kb/s: a 75 s draft stays under 450 KB in the repository)
                rate = "160k" if a.audio else "96k" if (a.tts_cmd or getattr(a, "engine", "espeak") == "kokoro") else "48k"
                subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-c:a", "libmp3lame", "-b:a", rate, "-ac", "1", str(dest)], check=True)
            sha = hashlib.sha256(dest.read_bytes()).hexdigest()
            for stale in scene.parent.glob(f"{stem}.narration.*"):
                if stale.name not in (audio_name, manifest_path.name):
                    stale.unlink()
    for i, sc in enumerate(out):
        if sc["duration"] < MIN_SCENE:  # only a finished recording gets here: a spoken or estimated sentence is held to the minimum
            fail(f"scene {i + 1} would last {sc['duration']} s — a scene must last {MIN_SCENE:g}–{MAX_SCENE:g} s. Merge its sentence into a neighbour "
                 f"(one scene, with the moment timed to its word: at: '@{norm(sc['text'].split()[0])}'), or give it more lead.")
        if sc["duration"] > MAX_SCENE:
            fail(f"scene {i + 1} would last {sc['duration']} s — a scene must last {MIN_SCENE:g}–{MAX_SCENE:g} s. Split its sentence.")
    starts, t = [], 0.0
    for sc in out:
        starts.append(round(t, 6))
        t += sc["duration"]
    manifest = {
        "format": builder.MANIFEST_FORMAT,
        "revision": (old or {}).get("revision", 0) + 1,
        "voice": label,
        # a styled narration (//@voice, --preset): the preset it was read in — the build refuses it once //@voice names another
        **({"preset": voiced["preset"]} if voiced["styled"] and voiced["preset"] and not a.audio else {}),
        "audio": audio_name,
        "audioSha256": sha,
        "lead": a.lead,
        "tail": a.tail,
        "duration": round(t, 3),
        # loop: { narration: 'across' }: the last scene's words past the video's end are heard after the wrap (tools/across.py)
        **({"loop": {"across": wrap["across"], "at": wrap["at"], "gap": wrap["gap"], "delta": wrap["delta"], "ask": across["at"]}} if wrap else {}),
        # --grid: the cuts sit on this grid; the build plays the score at this tempo (lock off) and refuses a grid that moved
        **({"grid": {"unit": a.grid, "source": grid["source"], "tempo": round(grid["tempo"], 6), **({"lock": "off"} if grid["source"] == "score" else {})}} if grid else {}),
        # --groove: the stressed onsets were moved onto this grid (the same rule: the build plays the tempo as written, and
        # refuses a grid that moved); before / after: the share of stressed onsets within 40 ms of a line
        **({"groove": {"unit": a.groove, "source": groove["grid"]["source"], "tempo": round(groove["grid"]["tempo"], 6),
                       **({"lock": "off"} if groove["grid"]["source"] == "score" else {}), "stretch": groove["stretch"],
                       "before": round(out[0]["groove"]["before"] or 0, 3), "after": round(out[0]["groove"]["after"] or 0, 3)}} if groove else {}),
        # a scene carries its own lead / tail only where it differs from the manifest's: an old manifest reads the same as ever;
        # `grid`: the seconds --grid added to its tail (a cut moved inside its gap, for a finished recording; may be negative)
        "scenes": [{"text": sc["text"], "start": s, "duration": sc["duration"],
                    **{k: pc[k] for k in ("lead", "tail") if abs(pc[k] - getattr(a, k)) > 1e-9},
                    **({"grid": sc["grid"]} if sc.get("grid") else {}), "words": sc["words"],
                    # the phonemes, aligned on the voice (tools/align.py): the lips read them (modules/kinetic.js)
                    **({"phones": sc["phones"]} if sc.get("phones") else {})} for s, sc, pc in zip(starts, out, paces)],
    }
    same = old and {k: v for k, v in old.items() if k != "revision"} == {k: v for k, v in manifest.items() if k != "revision"}
    if same:
        say(f"{builder.tint(32, '✓')} {manifest_path.name} is already up to date (revision {old['revision']}, {old['duration']} s) — nothing changed")
        return
    lines = ["{"] + [f"  {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}," for k, v in manifest.items() if k != "scenes"] + ['  "scenes": [']
    lines += [("    " + json.dumps(sc, ensure_ascii=False) + ("," if i < len(out) - 1 else "")) for i, sc in enumerate(manifest["scenes"])]
    manifest_path.write_text("\n".join(lines + ["  ]", "}"]) + "\n", encoding="utf-8")
    say(f"{builder.tint(32, '✓')} {manifest_path.relative_to(Path.cwd()) if manifest_path.is_relative_to(Path.cwd()) else manifest_path}  (revision {manifest['revision']})")
    say(f"  voice  {label}" + (f" → {audio_name}" if audio_name else ""))
    say(f"  total  {manifest['duration']} s in {len(out)} scenes" + ("" if 70 <= t <= 90 else "   ! outside the 70–90 s a Short should run"))
    prev = (old or {}).get("scenes") or []
    if grid:
        unit = "bar line" if a.grid == "bar" else "beat"
        say(f"  grid   every cut on a {unit} of {'the score' if grid['source'] == 'score' else 'the music file'} at {grid['tempo']:g} BPM "
            f"(a {unit} every {grid['bar' if a.grid == 'bar' else 'beat']:.3f} s)" + (" — played as written: the build sets lock=off" if grid["source"] == "score" else ""))
    if groove:
        st = out[0]["groove"]
        pct = lambda x: "—" if x is None else f"{x * 100:.0f} %"  # noqa: E731
        say(f"  groove stressed onsets within {G.TOL * 1000:.0f} ms of a {'half-beat' if a.groove == 'half' else 'beat'} ({groove['grid']['tempo']:g} BPM): "
            f"{pct(st['before'])} before → {pct(st['after'])} after  ({st['onsets']} onsets; "
            + (f"phrases moved in their silences and stretched ≤ ±{groove['stretch'] * 100:.0f} %)" if groove["stretch"] else "phrases moved in their silences, not stretched — --stretch allows ±6 %)"))
    say("   #    start    length  lead  tail" + ("   grid" if grid else ""))
    for i, (sc, pc, o) in enumerate(zip(manifest["scenes"], paces, out)):
        was = prev[i]["duration"] if i < len(prev) else None
        delta = "" if was is None or abs(was - sc["duration"]) < 0.005 else f"   (was {was} s)"
        beat = "" if sc["duration"] >= builder.SHORT_BEAT else "   · short beat" + (f" (held {o['held']:g} s to reach the {MIN_SCENE:g} s minimum)" if o["held"] > 0 else "")
        pad = "" if not grid else "   none " if o.get("grid") is None else f"  {o['grid']:+5.2f}"
        say(f"  {i + 1:2d}. {sc['start']:6.2f} s  {sc['duration']:5.2f} s  {pc['lead']:4.2f}  {pc['tail']:4.2f}{pad}  {len(sc['words']):2d} words  {sc['text'][:64]}{delta}{beat}")
    if wrap:
        say(f"  across the last sentence runs {wrap['across']:.2f} s past the wrap (the cut inside “{wrap['at']}”) into scene 1, whose first word follows "
            f"{wrap['gap']:.2f} s later" + (f" — {wrap['delta']:.2f} s of silence opened at the head for it" if wrap["delta"] > 0 else ""))
    if grid:
        quiet = grid_dead_air(manifest["scenes"], dead_air_limit())
        if quiet:
            say(f"  ! the {a.grid} grid leaves more than {dead_air_limit()[0]:g} s of silence after the last word of scene(s) "
                + ", ".join(f"{i} ({s:.1f} s)" for i, s in quiet) + " — `reely judge` fails that as dead air: "
                + ("`--grid beat` pads at most a beat, " if a.grid == "bar" else "")
                + f"a shorter tail (`--tail 0.3`, or `pace: 'tight'` on the scene) leaves room for the pad")
    if grid and any(o.get("grid") is None for o in out):
        say(f"  ! {sum(o.get('grid') is None for o in out)} cut(s) marked 'none' found no {a.grid} line in the silence between their sentences: the recording "
            "cannot be stretched — leave a longer pause there, or try --grid beat")
    meta = builder.parse_meta(scene.read_text(encoding="utf-8"))
    if meta.get("narration") != manifest_path.name:
        say(f"\n  ! add this line to the meta block of {scene.name}:   //@narration {manifest_path.name}")
    if old:
        say("  this replaces the previous timings — commit the manifest and the audio together so the change is visible")


def dead_air_limit():
    """The seconds of silence in the voice `reely judge` allows outside a cut, and after the last scene's last word
    (judge.bar.json's deadAir: seconds, endHold)."""
    try:
        m = json.loads((ROOT / "judge.bar.json").read_text(encoding="utf-8"))["measures"]["deadAir"]
        return float(m["seconds"]), float(m.get("endHold", m["seconds"]))
    except (OSError, KeyError, ValueError, TypeError):
        return 1.0, 1.5


def grid_dead_air(scenes, limits):
    """A gridded manifest's scenes whose silence after the last word (the tail plus the grid's pad) is over what
    `reely judge` allows — `limits`: (seconds, endHold for the last scene) — that is, dead air. → [(scene number, seconds)]."""
    out = []
    for i, sc in enumerate(scenes):
        ws = sc.get("words") or []
        if ws:
            quiet = sc["start"] + sc["duration"] - ws[-1][2]
            if quiet > limits[1 if i == len(scenes) - 1 else 0] + 1e-9:
                out.append((i + 1, round(quiet, 2)))
    return out


# ══════════════════════════ new + script ════════════════════════════════════
def director(topic, scenes):
    node = shutil.which("node")
    if not node:
        fail("node is needed for the director")
    r = subprocess.run([node, str(ROOT / "director.js"), topic, "--scenes", str(scenes), "--json"], capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        fail(r.stderr.strip())
    return json.loads(r.stdout)


def pick_style(topic):
    """The style whose topic keywords match best (2D styles only), else flat."""
    hints = json.loads((ROOT / "styles" / "styles.json").read_text(encoding="utf-8"))
    words = set(re.findall(r"[a-z]+", topic.lower()))
    words |= {w[:-1] for w in words if w.endswith("s")}
    best = max(hints, key=lambda s: (len(words & set(hints[s].get("topics", []))) if not hints[s].get("gpu") else -1))
    return best if words & set(hints[best].get("topics", [])) else "flat"


SKELETON = {
    "hook": "{ type: 'figure', object: 'question', label: 'the question in two words' }",
    "curiosity": "{ type: 'comparison', left: { object: 'sun', label: 'what we expect' }, right: { object: 'moon', label: 'what happens' } }",
    "turn": "{ type: 'counter', to: 100, suffix: '%', label: 'the surprising number' }",
    "payoff": "{ type: 'timeline', events: [{ when: 'before', label: 'what it was' }, { when: 'after', label: 'what it is' }] }",
    "closer": "{ type: 'figure', object: 'star', label: 'the takeaway' }",
}
MIDDLE = [
    "{ type: 'flow', steps: [{ label: 'first this' }, { label: 'then this' }, { label: 'so this' }] }",
    "{ type: 'zoom', object: 'globe', detail: { object: 'molecule', count: 5, arrange: 'scatter' }, label: 'what is inside' }",
    "{ type: 'graph', data: [{ label: 'a', value: 1 }, { label: 'b', value: 3 }], highlight: 1 }",
    "{ type: 'cutaway', layers: [{ label: 'top layer' }, { label: 'middle layer' }, { label: 'bottom layer' }] }",
]


SHOTS = [  # starting points for a realistic video: replace the subject, keep the grammar
    "penguin on snow at dawn, snow falling, slow push-in",
    "penguin on snow, day, drift, close",
    "eye, void, studio, macro, static",
    "brain, void, lab, dust, orbit",
    "hand, void, studio, drift",
    "bear on ice, overcast, mist, pull-out",
]


def cmd_new(a):
    name = re.sub(r"[^\w-]+", "-", a.name.lower()).strip("-")
    path = ROOT / "videos" / f"{name}.scene.js"
    if path.exists() and not a.force:
        fail(f"{path.relative_to(ROOT)} already exists (use --force to overwrite)")
    topic = a.topic or name.replace("-", " ")
    beats = director(topic, a.scenes)
    style = a.style or pick_style(topic)
    palettes = list(json.loads((ROOT / "palettes.json").read_text(encoding="utf-8")))
    palette = a.palette or palettes[sum(map(ord, name)) % len(palettes)]
    if style == "realistic" and not a.palette:
        palette = ""  # the world keeps its physical colours; a palette would only tint the overlays
    try:  # YouTube Shorts unless asked otherwise (build.DEFAULT_DELIVER)
        deliver = builder.parse_deliver(a.deliver or builder.deliver_for())["target"]
    except ValueError as e:
        fail(str(e).replace("//@deliver must be", "--deliver must be"))
    moods = ["day", "soft", "cool", "day", "warm", "vivid", "cool", "day", "soft", "night"]
    scenes, mid = [], 0
    # 2D: each scene an arrangement of blocks the delivered videos (videos/.ledger.json) used least, by its beat's role
    from tools import fingerprint as fpr, relayout
    try:
        ledger = fpr.load_ledger()
    except fpr.LedgerError:
        ledger = {}
    arranged = relayout.arrangements(len(beats), ledger, [b["id"] for b in beats])
    for b in beats:
        block = SKELETON.get(b["id"])
        if not block:
            block = MIDDLE[mid % len(MIDDLE)]
            mid += 1
        show = arranged[b["i"]][1]
        if style == "realistic":  # a shot per scene; every third scene keeps a diagram on top of a quiet backdrop
            shot = SHOTS[b["i"] % len(SHOTS)]
            show = f"shot: '{shot}'" if b["i"] % 3 != 1 else f"shot: 'snow, overcast, mist, drift',\n        block: {block}"
        scenes.append(
            f"      // {b['i'] + 1}. {b['label']} — {b['brief']}\n"
            f"      //    about {b['words']} words · energy {b['intensity']:.1f}\n"
            f"      {{\n        bg: '{moods[b['i'] % len(moods)]}',\n        title: 'Scene {b['i'] + 1} *title*',\n"
            f"        say: 'Write the narration for scene {b['i'] + 1} here.',\n        {show},\n      }},")
    title = topic[0].upper() + topic[1:]
    path.write_text(f"""//@title {title}
//@bg #10131f
//@ui #ffffff
//@style {style}
{"//@palette " + palette if palette else "//"}
//@deliver {deliver}
//@fonts default
//@music mood=playful key=G tempo=110 arp=on sub=on{" fit=on" if getattr(a, "loop", False) else ""}
//@narration {name}.narration.json{chr(10) + "//@loop on" if getattr(a, "loop", False) else ""}
//
// Scaffolded by `reely new`. Every scene is { '{' } bg, title, say, block { '}' }:
//   title  the words on screen (*emphasis* between asterisks)
//   say    the narration — `reely narrate` turns it into audio + word timings, and each scene lasts as long as its sentence
//   block  what the scene shows — see the block catalog in CLAUDE.md. Times accept word anchors: at: '@word'
//   shot   (//@style realistic) a subject on a set, a light, a lens — `reely real` lists the words a shot knows
// Loop:  reely narrate videos/{name}.scene.js  →  reely dev …  →  reely check …  →  reely render …
(function () {{
  'use strict';
  Reel.video({{
{"    loop: { seam: 'auto' },   // the wrap from the last scene into the first (`reely loopqa` measures it)" + chr(10) if getattr(a, "loop", False) else ""}{"    life: 'auto',   // a settled scene re-frames on its phrases and its hero swells on the stressed words (modules/life.js)" + chr(10) if style not in ("realistic", "three3d", "space") else ""}    scenes: [
{chr(10).join(scenes)}
    ],
  }});
}})();
""".replace("{ '{' }", "{").replace("{ '}' }", "}"), encoding="utf-8")
    say(f"{builder.tint(32, '✓')} {path.relative_to(ROOT)}  ·  style {style}{' · palette ' + palette if palette else ''} · {len(beats)} scenes" + (" · a loop" if getattr(a, "loop", False) else ""))
    say(f"  next: write each scene's title / say / block, then   reely narrate videos/{name}.scene.js")


def cmd_script(a):
    args = [a.topic, "--scenes", str(a.scenes)] + (["--json"] if a.json else [])
    sys.exit(subprocess.call([shutil.which("node") or "node", str(ROOT / "director.js"), *args]))


# ══════════════════════════ dev ═════════════════════════════════════════════
RELOAD_JS = """<script>(function(){var v=__VERSION__,box=null;function show(msg){if(!box){box=document.createElement('pre');box.style.cssText='position:fixed;left:0;right:0;bottom:0;margin:0;padding:18px 22px;background:#2a1215;color:#ffb4a8;font:14px/1.5 ui-monospace,monospace;white-space:pre-wrap;z-index:999;max-height:60%;overflow:auto';document.body.appendChild(box);}box.textContent=msg;box.style.display=msg?'block':'none';}
try{var t=+sessionStorage.getItem('reely:t');if(t>0)addEventListener('reel:ready',function(){player.jump(Math.min(t,player.duration-0.05));});}catch(e){}
setInterval(function(){fetch('/__reely').then(function(r){return r.json()}).then(function(s){show(s.error||'');if(v===null)v=s.version;else if(s.version!==v&&!s.error){try{sessionStorage.setItem('reely:t',String(window.player?player.time:0));}catch(e){}location.reload();}}).catch(function(){});},250);})();</script>"""


def cmd_dev(a):
    """
    The live preview, and its editor: `/` is a shell around the built page (`/__reely/stage`) with a timeline of the
    scenes and a panel that writes the selected scene's fields into the scene file (tools/_devedit.py, tools/_scenesrc.py);
    --no-editor serves the page alone at `/`, as before. Editing is on only on a loopback host.
    """
    from tools import _devedit as devedit
    scene = Path(a.scene).resolve()
    if not scene.is_file():
        fail(f"not found: {a.scene}")
    state = {"version": 0, "error": "", "html": None}
    editable = devedit.is_loopback(a.host)
    token = devedit.new_token()

    def watched():
        files = [scene, ROOT / "palettes.json", *(ROOT / f for f in builder.CORE), *builder.module_files(), *sorted((ROOT / "styles").glob("*.js")), *sorted(scene.parent.glob(re.sub(r"\.scene$", "", scene.stem) + ".narration.*"))]
        return {str(f): f.stat().st_mtime_ns for f in files if f.is_file()}

    def rebuild():
        t0 = time.time()
        try:
            state["html"] = builder.build(scene, a.style, palette_override=a.palette, quiet=True)
            state["error"] = ""
            say(f"  {builder.tint(32, '✓')} built in {time.time() - t0:.2f}s  {time.strftime('%H:%M:%S')}")
        except builder.BuildError as e:
            probs = e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]
            state["error"] = "BUILD FAILED\n" + "\n".join("  ✗ " + p for p in probs)
            say("  " + builder.tint(31, state["error"]))
        state["version"] += 1

    class Handler(http.server.BaseHTTPRequestHandler):
        def send(self, code, body, kind):
            self.send_response(code)
            self.send_header("Content-Type", kind)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_POST(self):
            if self.path.split("?")[0] != "/__reely/edit" or a.no_editor:
                return self.send(404, b"{}", "application/json")
            if self.headers.get("X-Reely-Token") != token:  # a page of another site cannot read the token, nor send the header
                return self.send(403, devedit.reply_json({"error": "this edit does not carry the editor's token"}), "application/json")
            try:
                body = json.loads(self.rfile.read(min(int(self.headers.get("Content-Length") or 0), 1 << 20)).decode("utf-8"))
            except (ValueError, UnicodeDecodeError):
                return self.send(400, devedit.reply_json({"error": "the edit is not JSON"}), "application/json")
            code, reply = devedit.apply(scene, body, editable)
            if code == 200 and reply.get("changed"):
                say(f"  ✎ scene {body['scene'] + 1}: {body['field']} = {json.dumps(body.get('value'), ensure_ascii=False)[:80]}")
            self.send(code, devedit.reply_json(reply), "application/json")

        def do_GET(self):
            path = self.path.split("?")[0]
            page = state["html"] and Path(state["html"]).is_file()
            if path == "/__reely/scenes" and not a.no_editor:
                body, kind = devedit.reply_json(devedit.payload(scene, state["html"], state["version"], state["error"], editable)), "application/json"
            elif path == "/" and not a.no_editor:
                body, kind = devedit.shell(scene.name, token).encode("utf-8"), "text/html; charset=utf-8"
            elif path.startswith("/__reely") and path != "/__reely/stage":
                body, kind = json.dumps({"version": state["version"], "error": state["error"]}).encode(), "application/json"
            elif page:
                # the page carries the version it was served at (read before the file: a rebuild in between costs one
                # more reload, never a stale page that takes a newer version for its own)
                reload_js = RELOAD_JS.replace("__VERSION__", str(state["version"]))
                body, kind = Path(state["html"]).read_text(encoding="utf-8").replace("</body>", reload_js + "</body>").encode(), "text/html; charset=utf-8"
            else:
                reload_js = RELOAD_JS.replace("__VERSION__", str(state["version"]))
                body, kind = f"<body style='background:#1b1b22;color:#ff8a80;font:16px monospace;white-space:pre-wrap;padding:32px'>{state['error']}{reload_js}</body>".encode(), "text/html; charset=utf-8"
            self.send(200, body, kind)

        def log_message(self, *_):
            pass

    rebuild()
    server = http.server.ThreadingHTTPServer((a.host, a.port), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    say(f"reely dev  http://{a.host}:{server.server_address[1]}/   watching {scene.name}, its narration, the engine and the styles — Ctrl-C to stop")
    if not a.no_editor:
        say("          the editor: a timeline of the scenes, a panel that writes the selected scene's fields into the file"
            + ("" if editable else f" (read-only: {a.host} is not this machine's loopback)") + f" · the page alone: /__reely/stage")
    seen = watched()
    try:
        while True:
            time.sleep(0.15)
            now = watched()
            if now != seen:
                seen = now
                rebuild()
            if a.once:
                break
    except KeyboardInterrupt:
        pass
    server.shutdown()


# ══════════════════════════ preview ═════════════════════════════════════════
def cmd_preview(a):
    """One frame, fast: build, open the page directly on that frame, save a PNG. No QA, no audio, no second frame."""
    t0 = time.time()
    scene = Path(a.scene)
    if not scene.is_file():
        fail(f"not found: {a.scene}")
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        fail("Playwright is missing:  pip install playwright && playwright install chromium")
    import record
    try:
        html = builder.build(scene, a.style, palette_override=a.palette, quiet=True, validate=not a.no_validate, aspect_override=a.aspect) if scene.suffix == ".js" else scene.resolve()
    except builder.BuildError as e:
        builder.die(e.args[0])
    t_build = time.time() - t0
    n, starts = record.read_format(html)
    if a.scene_no is not None and not 1 <= a.scene_no <= n:
        fail(f"--scene must be 1–{n}")
    at = a.at.strip() if a.at is not None else None
    if at == "":
        fail("--at is empty: give seconds, a word anchor ('@word', with --scene N or as '3:@word') or '@end-1'")
    if a.scene_no is not None:  # inside a scene: seconds from its start, a word anchor, or (default) 60 % in — everything is on screen by then
        if at is not None and re.match(r"\d+\s*:", at):
            fail(f"--at {at!r} names its own scene: leave out --scene {a.scene_no}, or write the part after the colon")
        local = at if at is not None else f"{(starts[a.scene_no] - starts[a.scene_no - 1]) * 0.6:.3f}"
        if re.fullmatch(r"\d+(\.\d*)?", local):  # plain seconds inside the scene ('05' is 5 s here): no clock to mistake it for
            local = f"{float(local):g}"
        frame = f"{a.scene_no}:{local}"
    else:
        try:
            frame = f"{min(max(float(at if at is not None else starts[0] + (starts[1] - starts[0]) * 0.6), 0.0), starts[-1] - 0.01):.3f}"
        except ValueError:
            # Not seconds: a time spec of the video's timeline — '3:@word+0.2', '3:1.5', '@end-1', a word only one scene
            # says. The page reads it with the parser every scene file goes through (Reel.timeAt), so the same spelling
            # means the same frame here and in a scene, and a spec it cannot read comes back with the parser's own line.
            frame = at
    out = Path(a.out) if a.out else html.parent / "preview.png"
    from urllib.parse import quote
    url = html.as_uri() + f"?capture=1&stage3d={a.quality}&frame={quote(frame, safe=':@.')}"
    errors = []
    from tools import aspect as _aspect
    fw, fh = _aspect.frame_of(html)  # 1080×1920, or the frame //@aspect / --aspect gives it
    with sync_playwright() as p:
        browser = record.launch(p, a.chrome, a.gpu)
        t_launch = time.time() - t0 - t_build
        page = browser.new_page(viewport={"width": fw, "height": fh}, device_scale_factor=1)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.goto(url)
        page.wait_for_function("window.__ready === true || !!window.__error", timeout=180_000)
        err = page.evaluate("window.__error || null")
        if err:
            line, asked = str(err).splitlines()[0], f"?frame={frame}: "
            if a.at is not None and asked in line:  # the time could not be read: the parser's own line (what is wrong, the spelling it suggests)
                fail(f"--at {a.at}: {line.split(asked, 1)[1]}")
            fail("the player failed to boot:\n" + line)
        info = page.evaluate("({ t: player.time, scene: Reel.sceneAt(player.time) + 1, local: player.time - player.sceneStarts[Reel.sceneAt(player.time)], style: (window.__VIDEO_META__ || {}).style, tier: (Reel.styles[(window.__VIDEO_META__ || {}).style] || {}).tier || null })")
        t_frame = time.time() - t0 - t_build - t_launch
        out.parent.mkdir(parents=True, exist_ok=True)
        if out.suffix.lower() in (".jpg", ".jpeg"):
            page.screenshot(path=str(out), type="jpeg", quality=92, clip={"x": 0, "y": 0, "width": fw, "height": fh})
        else:
            page.screenshot(path=str(out), type="png", clip={"x": 0, "y": 0, "width": fw, "height": fh})
        browser.close()
    total = time.time() - t0
    say(f"{builder.tint(32, '✓')} {out}  ·  scene {info['scene']} at {info['local']:.2f} s (t = {info['t']:.2f} s) · style {info['style']}" + (f" · {info['tier']} quality" if info["tier"] else ""))
    say(f"  {total:.1f} s  =  build {t_build:.1f} · browser {t_launch:.1f} · boot + frame {t_frame:.1f} · save {total - t_build - t_launch - t_frame:.1f}")
    for e in errors:
        say(f"  ✗ {e}")
    if errors:
        sys.exit(1)


# ══════════════════════════ catalog ═════════════════════════════════════════
CATALOG_JS = r"""
const vm = require('vm'), fs = require('fs');
const files = JSON.parse(process.argv[process.argv.length - 1]), noop = () => {};
const box = { console: { log: noop, warn: noop, error: noop, info: noop }, performance: { now: () => 0 }, setTimeout: noop, clearTimeout: noop, setInterval: noop,
  clearInterval: noop, requestAnimationFrame: noop, addEventListener: noop, location: { search: '', hash: '' }, navigator: { userAgent: 'node' } };
box.window = box.self = box.globalThis = box; box.__VIDEO_META__ = {};
vm.createContext(box);
const owner = {};   // extension id → the file that registered it (the engine modules, for their catalog)
for (const f of files) {
  const before = new Set(box.Reel && box.Reel.ext ? box.Reel.ext.all().map(d => d.id) : []);
  vm.runInContext(fs.readFileSync(f, 'utf8'), box, { filename: f });
  for (const d of box.Reel.ext ? box.Reel.ext.all() : []) if (!before.has(d.id)) owner[d.id] = f;
}
const HOOKS = ['boot', 'scene', 'anchors', 'transition', 'frame', 'world', 'under', 'over', 'hud', 'post', 'top', 'validate', 'qa', 'styleFor', 'styles', 'time'];
const modules = (box.Reel.ext ? box.Reel.ext.all() : []).map(d => ({ id: d.id, order: d.order, about: d.about || '', file: owner[d.id] || '', keys: d.keys || {},
  hooks: HOOKS.filter(h => d[h] != null && (h !== 'anchors' || Object.keys(d.anchors).length)), heads: Object.keys(d.anchors || {}),
  tables: Array.isArray(d.catalog) ? d.catalog : [] }));
const real = box.Reel.real || {}, list = t => Object.entries(real[t] || {}).map(([name, d]) => ({ name, about: d.about || '' }));
process.stdout.write(JSON.stringify({ blocks: box.Reel.blocks.catalog(), shared: box.Reel.blocks.shared(), objects: box.Reel.objects.catalog(), zones: box.Reel.ZONES, modules,
  real: { subjects: list('subjects'), sets: list('sets'), lights: list('lights'), particles: list('particles'), moves: list('moves'), looks: list('looks'),
    sizes: Object.keys(real.SIZES || {}), tiers: real.TIERS || {} } }));
"""
REAL_FILES = ["styles/_hair.js", "styles/_skin.js", "styles/_models.js", "styles/_gltf.js", "styles/_cast.js", "styles/_sets.js", "styles/_grammar.js", "styles/_acoustics.js", "styles/_world.js", "styles/realistic.js"]  # the realistic render mode registers its subjects, sets, lights… in Reel.real
MARK = ("<!-- catalog:start (generated by `reely catalog --write` — do not edit by hand) -->", "<!-- catalog:end -->")


def read_catalog():
    files = [str(ROOT / f) for f in builder.CORE] + [str(f) for f in builder.module_files()] + [str(ROOT / f) for f in REAL_FILES]
    r = subprocess.run([shutil.which("node") or "node", "-e", CATALOG_JS, json.dumps(files)], capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        fail("could not read the catalog:\n" + r.stderr.strip())
    return json.loads(r.stdout)


def md_cell(v):
    """Text for one cell of a generated Markdown table: a `|` would split the row on GitHub (escaped as `\\|`, also inside
    code spans), a line break would end it."""
    return re.sub(r"(?<!\\)\|", r"\\|", str(v).replace("\n", " "))


def real_md(real):
    """The realistic render mode's vocabulary: everything a `shot` can name."""
    out = ["### Realistic catalog (`//@style realistic`)", "",
           "A scene of a realistic video is a `shot` — as an object, or as a sentence built from the names below:", "",
           "```js", "shot: { subject: 'penguin', set: 'snow', light: 'dawn', particles: 'snow', camera: { move: 'push-in', size: 'close' }, focus: [['@start', 'background'], ['@feathers', 'subject']] }",
           "shot: 'penguin on snow at dawn, snow falling, slow push-in, close, rack focus on @feathers'", "```", ""]
    for key, title, lead in (("subjects", "subject", "what is in front of the lens — one name, an object `{ object, at: [x, z], scale, turn, spin, options }`, or a list of them"),
                             ("sets", "set", "the ground and the distance"), ("lights", "light", "the light rig (default: from the scene's `bg` mood)"),
                             ("particles", "particles", "what is in the air — one name or a list"), ("moves", "camera.move", "how the camera moves, slowly, across the whole scene"),
                             ("looks", "look", "a colour grade on top of the light rig's own")):
        out += [f"| `{title}` | {lead} |", "|---|---|"] + [f"| `{md_cell(x['name'])}` | {md_cell(x['about'])} |" for x in real[key]] + [""]
    out += ["| other keys | |", "|---|---|",
            f"| `camera.size` | how much of the frame the subject fills: {', '.join('`' + x + '`' for x in real['sizes'])} — or `[from, to]`; a person in the lead at `medium` is framed waist up, at `close` chest up |",
            "| `camera.lens`, `camera.fstop` | focal length in mm (default 85) and aperture (default 4): a longer lens and a lower f-stop blur the background more; a person's face (`close` `macro` `portrait` `headshot`) is never shot wider than 50 mm |",
            "| `camera.angle`, `camera.height` | where the camera stands: degrees around the subject, or `'front'` `'3/4'` (on the key's far side: short lighting) `'3/4 broad'` `'profile'` (sentence: `3/4 view`, `three-quarter`, `profile`); and `low` `eye` `high` `top` |",
            "| `camera.handheld` | the operator's hands, 0…1: a breath, a sway and a tremor in pan, tilt and roll, never on a loop — 0 locked off, 1 handheld; default 0.25 on a moving shot with a person in the lead (felt, not seen), 0.6 on the `handheld` move, 0 on `static` and on things |",
            "| `focus` | `'subject'` (a person in the lead: the near eye) `'eye'` `'background'` `'foreground'`, a subject's index, or a track `[[time or '@word', target], …]` — every change is a rack focus. Unwritten, with a person in the lead and a *starred* word in the say, the lens opens on the foreground (or the distance) and racks onto the person 0.25 s before the word |",
            "| `line` | the 180° rule across the cuts: a two-shot of a pair sets their screen sides; a later single of one of them looks just off the lens toward the other's side, from a camera turned 18° that way (unless `angle` or `gaze` is written); a shot that swaps the sides is a build warning. `'cross'`: the crossing is the point (the sides turn from here on); `false`: the rule leaves this shot alone |",
            "| `haze`, `gobo` | 0…1 of light-catching haze, and `blinds` `window` `leaves` between the key light and the subject (light shafts) |",
            "| `exposure` | stops, ±  |",
            "| `protect` | 0…1: how far a skin pixel keeps the light rig's own grade under a `look` (default 0.65: a strong look never turns a face green or grey; `mono` sets 0) |",
            "| `light` (a track) | `[[time or '@word', rig, ease], …]`: the light changes inside the scene — a sunset `[['@start', 'golden'], ['@down', 'twilight'], ['@end', 'night']]`; sun, key, sky, haze, fog and grade blend between the rigs (in linear light), the image-based light in eighths, and a set's lamps come up with the dark |",
            "| `weather` | `'rain'` `'snow'` `'blizzard'` `'mist'` from the first frame, or cues `[['@start', null], ['@rain', 'rain'], …]` (a cue: a kind, a list, `null` for clear, or `{ type, amount, ramp }`): the particles thicken over the ramp (rain 2.5 s, snow 3, mist 4); rain wets a floor over 5 s (its mirror, roughness and clear coat) and the room tone crossfades to rain. Rain, snow and a blizzard are outdoor only |",
            "| `practical` | the set's lamp (`room` `street`) switched: `'@word'` (on there), `{ on, off, flicker: false }` or a list of them; it strikes with a seeded flicker, and its shade or head glows with it |",
            "| `screen` | a phone's screen lights the lead's face from below: `'@word'` or `{ on, off, at: 'face' \\| [x, y, z], color ('#a9c8ff'), intensity (1) }` — a small cool light that shimmers as the picture on it changes |",
            "| `cold` | 0…1 (or `true`): breath vapour at every person's mouth and every animal's muzzle, a puff on each breath out and while a word is spoken (on by itself under `weather` snow or blizzard) |", ""]
    return out


def catalog_md():
    c = read_catalog()
    cell = md_cell
    out = ["### Block catalog", "", "Use a block as `block: { type: '…', … }` on a scene (or `blocks: [ … ]` for several, each with a `slot`).",
           "Every block takes these — where it is, and when it is there:", "", "| shared parameter | |", "|---|---|"]
    out += [f"| `{cell(k)}` | {cell(v)} |" for k, v in c["shared"]["params"].items()]
    out += [""] + [x for note in c["shared"]["notes"] for x in (note, "")]
    for b in c["blocks"]:
        out += [f"#### `{b['name']}`", "", b["about"], "", "| parameter | |", "|---|---|"]
        out += [f"| `{cell(k)}` | {cell(v)} |" for k, v in b["params"].items()]
        out += (["", f"Entrance (what `land` counts back from): {b['entrance']}."] if b.get("entrance") else [])
        out += ["", "```js", b["example"], "```", ""]
    out += ["### Object catalog", "", "Draw one with `S.obj(ctx, name, x, y, size, { k, colors, rot, flip, params })`, or name it in a block (`object: 'sun'`).",
            "Every object is drawn with the active style's brushes and takes its colours from the active palette — the palette colour",
            "nearest its natural one. An object whose colour is what it shows (`globe` `drop` `leaf` `tree` `seed` `sun` `ice` `snowflake`",
            "`flame` `moonphase` `bee` `flower` `volcano` `bottle` `tap` `battery`: objects.js `semantic`) keeps that hue in every palette:",
            "the nearest palette colour of the right hue, else a hint (the nearest colour turned to the hue, its lightness kept; a tint in",
            "a palette of one or two inks; a palette of greys as it is). The brush is told (`semantic: true`), so a style of one accent",
            "colour shows it its own way: lineart gives such a shape its own hue where every other shape has the accent.", "",
            "| object | what it is |", "|---|---|"]
    out += [f"| `{cell(o['name'])}` | {cell(o['about'])}{' *(parametric)*' if o['parametric'] else ''} |" for o in c["objects"]]
    out += [""] + real_md(c["real"]) + modules_md(c["modules"])
    return "\n".join(out).rstrip("\n") + "\n"


def modules_md(mods):
    """The engine modules: every modules/*.js and what it registers with Reel.extend. Fails on a module it cannot document."""
    out = ["### Engine modules", "",
           "Every `modules/*.js` is bundled into every video (alphabetically, after the core and before the style) and plugs into the",
           "player through `Reel.extend({ id, order, about, keys, …hooks })` — the hook reference heads the extensions section of",
           "engine.js. A lower `order` runs first and wraps the rest. A scene file may register an extension of its own above `Reel.video`.", ""]
    names = {Path(m["file"]).name for m in mods if m["file"]}
    bad = [f"modules/{f.name} registers no extension — every engine module calls Reel.extend({{ id, about, … }})" for f in builder.module_files() if f.name not in names]
    bad += [f"modules/{Path(m['file']).name}: Reel.extend({{ id: '{m['id']}' }}) has no `about` — give it one line for this catalog" for m in mods if not m["about"].strip()]
    if bad:
        fail("the engine modules cannot be catalogued:\n  " + "\n  ".join(bad))
    if not mods:
        return out + ["No engine module is registered in this build yet: `modules/` holds none.", ""]
    code = lambda xs: " ".join(f"`{x}`" for x in xs)  # noqa: E731
    out += ["| module | order | what it does | reads | hooks |", "|---|---|---|---|---|"]
    for m in mods:
        reads = " · ".join(f"{where} {code(m['keys'][where])}" for where in ("scene", "video", "meta") if m["keys"].get(where)) or "—"
        hooks = ", ".join(h if h != "anchors" else "anchors " + code("@" + x for x in m["heads"]) for h in m["hooks"]) or "—"
        out.append(f"| `{md_cell(m['id'])}` | {m['order']:g} | {md_cell(m['about'].strip())} | {md_cell(reads)} | {md_cell(hooks)} |")
    out.append("")
    # a module's own vocabulary (its `catalog`: [{ title, columns, rows }]) — the names an author writes
    cell = md_cell
    for m in mods:
        for tb in m.get("tables") or []:
            out += [f"#### {tb['title']}", "", "| " + " | ".join(cell(x) for x in tb["columns"]) + " |", "|" + "---|" * len(tb["columns"])]
            out += ["| " + " | ".join(f"`{cell(x)}`" if k == 0 else cell(x) for k, x in enumerate(r)) + " |" for r in tb["rows"]]
            out += [""] + (["```js", *tb["example"].split("\n"), "```", ""] if tb.get("example") else [])
    return out


def cmd_real(a):
    """Print what a realistic shot can name."""
    real = read_catalog()["real"]
    if a.json:
        say(json.dumps(real, indent=1))
        return
    say("\n".join(real_md(real)))


def cmd_catalog(a):
    md = catalog_md()
    doc = ROOT / "CLAUDE.md"
    if not (a.write or a.check):
        say(md)
        return
    text = doc.read_text(encoding="utf-8") if doc.is_file() else ""
    if MARK[0] not in text or MARK[1] not in text:
        fail(f"CLAUDE.md has no catalog markers ({MARK[0]} … {MARK[1]})")
    head, rest = text.split(MARK[0], 1)
    new = head + MARK[0] + "\n" + md + MARK[1] + rest.split(MARK[1], 1)[1]
    if a.check:
        if new != text:
            fail("the catalog in CLAUDE.md is out of date — run `reely catalog --write` and commit the result")
        say(f"{builder.tint(32, '✓')} the catalog in CLAUDE.md matches blocks.js, objects.js, the realistic catalog and modules/")
    else:
        doc.write_text(new, encoding="utf-8")
        say(f"{builder.tint(32, '✓')} CLAUDE.md catalog updated")


# ══════════════════════════ build ═══════════════════════════════════════════
def cmd_build(a, rest):
    if not a.all:
        if not a.scene:
            fail("give a scene file, or --all")
        run_tool("build.py", [a.scene, *rest])
    bad = 0
    for scene in sorted((ROOT / "videos").glob("*.scene.js")) + sorted((ROOT / "showreel").glob("*.scene.js")):  # showreel/: once produced
        shown = scene.name if scene.parent.name == "videos" else f"{scene.parent.name}/{scene.name}"
        try:
            builder.build(scene, quiet=True)
            say(f"  {builder.tint(32, '✓')} {shown}")
        except builder.BuildError as e:
            bad += 1
            say(f"  {builder.tint(31, '✗')} {shown}")
            for p in e.args[0] if isinstance(e.args[0], list) else [e.args[0]]:
                say(f"      {p}")
    say(f"\n{'every video builds' if not bad else f'{bad} video(s) failed to build'}")
    sys.exit(1 if bad else 0)


# ══════════════════════════ tools/ ══════════════════════════════════════════
def find_tools():
    """
    tools/<name>.py with a module-level HELP string and a main(argv) function is the subcommand `reely <name> [args…]`.
    The files are read, not imported (an AST scan): listing them costs nothing, and a broken tool cannot break the rest
    of the command line — one that does not parse is still listed, with the reason, and fails only when it is run.
    """
    import ast
    out = {}
    for f in sorted((ROOT / "tools").glob("*.py")):
        if f.stem.startswith("_"):  # _helpers and __init__ are not tools
            continue
        try:
            body = ast.parse(f.read_text(encoding="utf-8")).body
        except (OSError, SyntaxError, ValueError) as e:
            out[f.stem] = f"(broken — {type(e).__name__}: {str(e).splitlines()[0]})"
            continue
        helps = [n.value.value for n in body if isinstance(n, (ast.Assign, ast.AnnAssign)) and isinstance(n.value, ast.Constant) and isinstance(n.value.value, str)
                 and any(isinstance(t, ast.Name) and t.id == "HELP" for t in (n.targets if isinstance(n, ast.Assign) else [n.target]))]
        if helps and any(isinstance(n, ast.FunctionDef) and n.name == "main" for n in body):
            out[f.stem] = " ".join(helps[0].split())
    return out


def run_plugin(name, argv):
    """Import tools/<name>.py — only now, and only this one — and hand it everything after its name. What its main returns is the exit code."""
    import importlib
    try:
        mod = importlib.import_module(f"tools.{name}")  # ROOT is on sys.path, so a tool can `import build, sheet, record`
    except Exception as e:  # noqa: BLE001 - a broken tool reports itself; every other command still works
        fail(f"tools/{name}.py cannot be loaded — {type(e).__name__}: {e}")
    sys.exit(mod.main(argv) or 0)


def main():
    builder.console()
    ap = argparse.ArgumentParser(prog="reely", description="Reely: scaffold, narrate, preview, check and render a video", formatter_class=argparse.RawDescriptionHelpFormatter, epilog=__doc__)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("new", help="scaffold a video from the director's arc")
    p.add_argument("name", help="short file name, e.g. ice → videos/ice.scene.js")
    p.add_argument("--topic", help="the question the video answers (default: the name)")
    p.add_argument("--scenes", type=int, default=10)
    p.add_argument("--style")
    p.add_argument("--palette")
    p.add_argument("--loop", action="store_true", help="a seamless loop: //@loop on, loop: { seam: 'auto' }, the score fit to whole bars")
    p.add_argument("--deliver", help="the //@deliver it is written with: shorts (default: YouTube Shorts), youtube, tiktok, reels, whatsapp or <N>MB")
    p.add_argument("--force", action="store_true")
    p = sub.add_parser("script", help="print the director's brief for a topic")
    p.add_argument("topic")
    p.add_argument("--scenes", type=int, default=10)
    p.add_argument("--json", action="store_true")
    p = sub.add_parser("narrate", help="record the narration and write the manifest (audio + word timings)")
    p.add_argument("scene")
    p.add_argument("--estimate", action="store_true", help="no audio: time the words at a reading pace")
    p.add_argument("--audio", help="a finished recording (with --words)")
    p.add_argument("--words", help="word timestamps of the recording: JSON list of {word,start,end} (Whisper, ElevenLabs) or [word,t0,t1]")
    p.add_argument("--tts-cmd", help="your own voice: a command with {text} and {out} that writes a WAV file")
    p.add_argument("--engine", choices=["espeak", "kokoro"], default="espeak", help="the voice: espeak (the draft voice, default) or kokoro (the neural voice, offline: `reely voices install kokoro` once)")
    p.add_argument("--voice", help="espeak-ng: a voice name (default en-us); kokoro: a speaker (default af_heart; `reely voices list`)")
    p.add_argument("--preset", help="the narration's style: explainer hype calm story news friendly whisper trailer kid british dialog (`reely voices presets`); the scene file's //@voice says the same")
    p.add_argument("--speed", type=float, default=1.0, help="kokoro: speaking speed (default 1.0)")
    p.add_argument("--room", choices=["booth", "room", "none"], help="the voice in a small room (default: booth for kokoro, none for espeak)")
    p.add_argument("--no-breaths", action="store_true", help="kokoro: no breath before a phrase that follows a pause")
    p.add_argument("--rate", type=int, default=155, help="words per minute (default 155)")
    p.add_argument("--lead", type=float, default=builder.LEAD, help="seconds of picture before the first word of a scene (default 0.9: the transition). A scene sets its own:  lead: 0.2")
    p.add_argument("--tail", type=float, default=builder.TAIL, help="seconds after the last word of a scene (default 0.45). A scene sets its own:  tail: 0.1  — or both with  pace: 'tight'")
    p.add_argument("--grid", choices=["beat", "bar"], help="pad each scene's tail so every cut lands on the music's next beat / bar line (the score plays its tempo as written: lock off)")
    p.add_argument("--groove", nargs="?", const="beat", choices=["beat", "half"], help="land the stressed syllables on the music's beats (or half-beats): each phrase moves in its silence and is stretched ±6 %% (a recording: --stretch). The scene file's voicescore: { groove } sets it too")
    p.add_argument("--stretch", action="store_true", help="with --audio and --groove: time-stretch the recording's phrases too (±6 %%, pitch kept)")
    p = sub.add_parser("dev", help="live preview: rebuild and refresh on every change")
    p.add_argument("scene")
    p.add_argument("--port", type=int, default=4173)
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--style")
    p.add_argument("--palette")
    p.add_argument("--no-editor", action="store_true", help="serve the video page alone at / (no timeline, no panel)")
    p.add_argument("--once", action="store_true", help=argparse.SUPPRESS)
    p = sub.add_parser("preview", help="render one test frame to out/<name>/preview.png (a few seconds)")
    p.add_argument("scene", help="a *.scene.js file (or a built index.html)")
    p.add_argument("--scene", dest="scene_no", type=int, help="the scene to look at (1-based); default frame: 60 %% into it")
    p.add_argument("--at", help="seconds on the video's timeline, or a time spec of it: '3:@word+0.2', '3:1.5' (scene 3), '@end-1' — or, with --scene, seconds into that scene or a word anchor ('@feathers', '@ice#2.end')")
    p.add_argument("--quality", choices=["preview", "draft", "full", "ultra"], default="preview", help="3D styles: preview (default, fastest) … ultra; 2D styles are always full quality")
    p.add_argument("--out", help="image path (.png or .jpg; default out/<name>/preview.png)")
    p.add_argument("--style")
    p.add_argument("--palette")
    p.add_argument("--no-validate", action="store_true", help="skip the Node structural check of the build (saves a moment)")
    p.add_argument("--aspect", help="the frame: 9:16 (default), 16:9 or 1:1 — overrides //@aspect (the build goes to out/<name>-16x9/)")
    p.add_argument("--chrome")
    p.add_argument("--gpu", action="store_true")
    p = sub.add_parser("catalog", help="print the block and object catalog; --write puts it into CLAUDE.md")
    p.add_argument("--write", action="store_true")
    p.add_argument("--check", action="store_true")
    p = sub.add_parser("real", help="the realistic render mode's catalog: subjects, sets, lights, particles, camera moves, looks")
    p.add_argument("--json", action="store_true")
    p = sub.add_parser("build", help="bundle a scene file (build.py), or --all", add_help=False)
    p.add_argument("scene", nargs="?")
    p.add_argument("--all", action="store_true")
    sub.add_parser("check", help="QA sheet + layout checks (sheet.py --layout-strict)", add_help=False)
    sub.add_parser("render", help="record the mp4 (record.py)", add_help=False)
    sub.add_parser("qa", help="automatic QA: sheet + layout, then every frame and the loudness of the recorded mp4 (qa.py)", add_help=False)
    tools = {name: text for name, text in find_tools().items() if name not in sub.choices}  # a built-in subcommand wins a name clash
    for name, text in tools.items():
        sub.add_parser(name, help=text, add_help=False)
    if tools:
        ap.epilog += "\ntools/ (each has its own --help):\n\n" + "".join(f"    {'reely ' + name + ' …':<49}{text}\n" for name, text in tools.items())
    sub.add_parser("style", help="style genomes: invent --seed N · breed a b · sheet <name> · show · list · check (tools/genome.py) · distance [--check] · library · differ (tools/stylediff.py)", add_help=False)
    if len(sys.argv) > 1 and sys.argv[1] == "style":
        run_plugin("genome", sys.argv[2:])
    if len(sys.argv) > 1 and sys.argv[1] in tools:
        run_plugin(sys.argv[1], sys.argv[2:])
    if len(sys.argv) > 1 and sys.argv[1] == "check":
        run_tool("sheet.py", sys.argv[2:])
    if len(sys.argv) > 1 and sys.argv[1] == "render":
        run_tool("record.py", sys.argv[2:])
    if len(sys.argv) > 1 and sys.argv[1] == "qa":
        run_tool("qa.py", sys.argv[2:])
    a, rest = ap.parse_known_args()
    if a.cmd != "build" and rest:
        ap.error("unrecognised arguments: " + " ".join(rest))
    {"new": cmd_new, "script": cmd_script, "narrate": cmd_narrate, "dev": cmd_dev, "catalog": cmd_catalog, "real": cmd_real, "preview": cmd_preview}.get(a.cmd, lambda x: cmd_build(x, rest))(a)


if __name__ == "__main__":
    main()
