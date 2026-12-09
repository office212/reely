"""
voicestyle.py — narration STYLES as data: a preset is a speaker and a delivery.

    //@voice hype                          the whole video in a preset (`reely narrate --preset hype` says the same)
    //@voice trailer speed=0.9 pitch=-1    …with its numbers moved
    voice: 'calm'                          a scene: a preset, a member of the video's `voices`, or a speaker
    voice: { preset: 'news', speaker: 'bm_george', speed: 1.05, pitch: -1, energy: 2, pause: 1.3, style: 'warm' }
    voices: { host: 'explainer', guest: { preset: 'friendly', place: 0.5 } }      the people of a dialogue
    say: [{ who: 'host', text: 'Why is the sky blue?' }, { who: 'guest', text: 'Because of the air.' }]

A delivery is made of what the voice engine gives (Kokoro: a speaker, or a blend of speaker embeddings, and its speed;
espeak-ng, the draft: a variant, a rate, a pitch) and of deterministic DSP on each spoken chunk (numpy, pure):

    pace         [slow] / [fast] words and a *starred* word's length: one variable-rate WSOLA pass (pitch kept)
    pitch        ± 3 semitones: the chunk stretched and read back faster, then every frame's spectral envelope (its
                 cepstrum's low quefrencies) put back where it was — the pitch moves, the formants stay (`formant`
                 moves them on purpose: a child's shorter tract)
    pauses       the silences the voice left at its commas scaled by `pause`; a beat before a starred word; a [pause]
                 anywhere (the cut laid in the quietest instant near the word boundary, faded)
    emphasis     a starred word a little louder and longer
    the chain    a high-pass, warmth / mud / presence / air (zero-phase), a de-esser, a compressor, breath noise for a
                 close voice — `style` names one: natural broadcast warm bright deep open close soft
    level        every speaker brought to the same loudness (BS.1770, gated), its `energy` dB above or below

Every operation that moves time returns the map it moved it by (`TimeMap`), and the words and phonemes measured on the
raw voice (tools/align.py) are carried through it: captions, anchors and lips land on the processed voice as exactly as
they did on the raw one (tests/unit/voicestyle_test.py re-aligns the result and compares).
"""
import difflib
import hashlib
import re

import numpy as np

from tools import prosody

SR = 44100
TARGET_LUFS = -19.0  # the voice bus before the mix (record.py masters the mix to −16 LUFS)
PEAK = 10 ** (-1.5 / 20)
KEYS = ("preset", "speaker", "speed", "pitch", "energy", "pause", "style", "place")
RANGES = {"speed": (0.6, 1.6), "pitch": (-3.0, 3.0), "energy": (-9.0, 6.0), "pause": (0.3, 3.0), "place": (-1.0, 1.0)}

# ── the broadcast chains: what a microphone and a desk do to a voice ─────────────────────────────────────────────────
#    hp Hz · warmth dB at 180 Hz · mud dB at 320 Hz · presence dB at 3.4 kHz · air dB above 9 kHz · deess dB (most) ·
#    tilt dB an octave about 1 kHz · comp: ratio above `thresh` dB under the chunk's own level · breath: voice-shaped noise mixed in (a close, soft voice)
CHAINS = {
    "natural": {"about": "the voice as it is: a high-pass and a light de-esser, nothing else", "hp": 70, "deess": 3},
    "broadcast": {"about": "a radio desk: tight lows, forward presence, firm compression", "hp": 90, "warmth": 1.5, "mud": -2, "presence": 3, "air": 1.5, "deess": 5, "comp": 3.0, "thresh": -6},
    "warm": {"about": "a large-diaphragm microphone, close: full lows, smooth highs, gentle compression", "hp": 70, "warmth": 3, "mud": -0.5, "presence": 1, "tilt": -0.3, "deess": 5, "comp": 2.0, "thresh": -5},
    "bright": {"about": "an ad read: thin lows, a lot of presence and air, hard compression", "hp": 110, "warmth": -1, "mud": -2.5, "presence": 4.5, "air": 3.5, "tilt": 0.8, "deess": 6, "comp": 4.5, "thresh": -8},
    "deep": {"about": "a trailer: heavy lows, a dark top, slow heavy compression", "hp": 50, "warmth": 5.5, "mud": 1, "presence": 1, "air": -3, "tilt": -1.3, "deess": 4, "comp": 3.5, "thresh": -7},
    "open": {"about": "a podcast microphone: a clear, open top, light compression", "hp": 100, "mud": -2.5, "presence": 3.5, "air": 3, "tilt": 0.5, "deess": 5, "comp": 2.0, "thresh": -5},
    "close": {"about": "a whisper at the microphone: proximity lows, airy highs, breath in the voice, a strong de-esser", "hp": 60, "warmth": 4, "mud": -1.5, "presence": -1, "air": 4.5, "deess": 8, "comp": 2.5, "thresh": -6, "breath": 0.5},
    "soft": {"about": "a quiet room: rounded highs, no edge, almost no compression", "hp": 70, "warmth": 2, "presence": -1.5, "air": -1.5, "tilt": -0.5, "deess": 6, "comp": 1.5, "thresh": -4, "breath": 0.12},
}

# ── the presets ──────────────────────────────────────────────────────────────────────────────────────────────────────
#    speaker: a Kokoro speaker or a blend { speaker: weight } · speed: the engine's own · pitch / formant: semitones ·
#    pause: × every silence · emph: × the lift of a starred word · beat: s of silence before a starred word ·
#    question / sentence: s added after a question / a sentence · vary: the pace wandering sentence by sentence ·
#    breaths: the inhale's level (0: none) · espeak: the draft engine's { voice, rate ×, pitch 0–99, gap 10 ms units }
PRESETS = {
    "natural": {"about": "the default speaker, uncoloured — the directions in the say ([pause], *stars*) honoured, nothing else changed",
                "speaker": "af_heart", "style": "natural", "espeak": {}},
    "explainer": {"about": "warm and clear, an even pace: the teacher who likes the subject",
                  "speaker": {"af_heart": 0.7, "af_bella": 0.3}, "speed": 0.96, "pause": 1.15, "emph": 1.0, "question": 0.12, "style": "warm",
                  "espeak": {"voice": "en-us+f3", "rate": 0.9, "pitch": 52, "gap": 1}},
    "hype": {"about": "a fast, bright ad read: short pauses, hard emphasis, loud",
             "speaker": {"am_puck": 0.6, "am_fenrir": 0.4}, "speed": 1.2, "pitch": 1.0, "energy": 1.5, "pause": 0.55, "emph": 1.6, "style": "bright", "breaths": 0,
             "espeak": {"voice": "en-us+m4", "rate": 1.22, "pitch": 62, "gap": 0}},
    "calm": {"about": "slow and soft with long pauses: meditation, luxury",
             "speaker": {"af_nicole": 0.35, "bf_emma": 0.65}, "speed": 0.86, "pitch": -0.5, "energy": -2.0, "pause": 1.8, "emph": 0.5, "sentence": 0.35, "style": "soft", "breaths": 0.05,
             "espeak": {"voice": "en-us+f2", "rate": 0.8, "pitch": 42, "gap": 4}},
    "story": {"about": "a narrator telling it: the pace wanders, a beat before the word that matters",
              "speaker": {"bm_fable": 0.6, "bm_george": 0.4}, "speed": 0.95, "pause": 1.3, "emph": 1.2, "beat": 0.14, "question": 0.2, "vary": 0.07, "style": "warm",
              "espeak": {"voice": "en+m2", "rate": 0.84, "pitch": 30, "gap": 3}},
    "news": {"about": "crisp and authoritative: quick, level, little colour",
             "speaker": {"am_michael": 0.6, "am_eric": 0.4}, "speed": 1.08, "pitch": -0.5, "energy": 0.5, "pause": 0.85, "emph": 0.5, "style": "broadcast", "breaths": 0.02,
             "espeak": {"voice": "en-us+m1", "rate": 1.1, "pitch": 50, "gap": 0}},
    "friendly": {"about": "casual and bright, a friend explaining it",
                 "speaker": {"af_bella": 0.6, "af_nova": 0.4}, "speed": 1.05, "pitch": 0.6, "pause": 0.9, "emph": 1.2, "question": 0.1, "style": "open",
                 "espeak": {"voice": "en-us+f4", "rate": 1.2, "pitch": 72}},
    "whisper": {"about": "soft and close, almost a whisper (ASMR): slow, breathy, right at the microphone",
                "speaker": "af_nicole", "speed": 0.92, "energy": -4.0, "pause": 1.5, "emph": 0.4, "style": "close", "breaths": 0.07,
                "espeak": {"voice": "en-us+whisper", "rate": 0.85, "pitch": 50, "gap": 3}},
    "trailer": {"about": "deep, slow and dramatic: in a world of long pauses",
                "speaker": {"am_onyx": 0.5, "am_fenrir": 0.5}, "speed": 0.86, "pitch": -2.2, "energy": 1.0, "pause": 1.7, "emph": 1.5, "beat": 0.22, "sentence": 0.3, "style": "deep", "breaths": 0.05,
                "espeak": {"voice": "en-us+m7", "rate": 0.78, "pitch": 18, "gap": 5}},
    "kid": {"about": "bright and young: higher, quicker, a shorter vocal tract",
            "speaker": {"af_sky": 0.5, "af_nova": 0.5}, "speed": 1.06, "pitch": 2.6, "formant": 1.4, "pause": 0.9, "emph": 1.4, "style": "bright", "breaths": 0.03,
            "espeak": {"voice": "en-us+f5", "rate": 1.08, "pitch": 85}},
    "british": {"about": "a British reader, measured and clear",
                "speaker": {"bf_emma": 0.7, "bf_isabella": 0.3}, "speed": 0.98, "pause": 1.1, "emph": 0.9, "style": "broadcast",
                "espeak": {"voice": "en+f2", "rate": 0.96, "pitch": 46, "gap": 1}},
    "asmr": {"alias": "whisper"},
}
# `dialog`: not one voice but a cast — the scenes alternate between its members unless a scene (or a part of its say) names one
DIALOG = {"about": "two people: a host and a guest alternating by scene, or by `say: [{ who, text }]` inside one",
          "cast": {"host": {"preset": "explainer", "place": -0.45}, "guest": {"preset": "friendly", "speaker": "am_michael", "pitch": 0, "place": 0.45}}}
DEFAULTS = {"speed": 1.0, "pitch": 0.0, "formant": 0.0, "energy": 0.0, "pause": 1.0, "emph": 1.0, "beat": 0.0, "question": 0.0, "sentence": 0.0,
            "vary": 0.0, "breaths": 0.035, "style": "natural"}
EMPH = {"length": 0.10, "gain": 2.2}  # a starred word at emph 1: 10 % longer, 2.2 dB louder
DOTS = 0.32  # an ellipsis adds this (× pause) to the gap after it


class VoiceError(ValueError):
    pass


def names():
    return [k for k in PRESETS if "alias" not in PRESETS[k]]


def _near(word, among):
    n = difflib.get_close_matches(str(word), list(among), 1, 0.5)
    return f" — did you mean '{n[0]}'?" if n else ""


def preset(name):
    p = PRESETS.get(name)
    if p and "alias" in p:
        return PRESETS[p["alias"]]
    return p


def _num(where, key, v):
    lo, hi = RANGES[key]
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not lo <= v <= hi:
        raise VoiceError(f"{where}.{key}: {lo:g} … {hi:g} — got {v!r}")
    return float(v)


def delivery(spec, where="voice", cast=None, speakers=()):
    """
    A voice as written → the delivery: every field of DEFAULTS, `speaker` (a name, a blend or None: the engine's default),
    `preset`, `chain` (the CHAINS entry), `espeak`, `place` (or None), `key` (what makes two chunks the same voice).
    `spec`: a preset's name, a cast member's, a speaker's, or { preset, speaker, speed, pitch, energy, pause, style, place }.
    """
    cast = cast or {}
    if isinstance(spec, str):
        s = spec.strip()
        if s in cast:
            return delivery(cast[s], f"voices.{s}", None, speakers)
        if preset(s):
            spec = {"preset": s}
        elif s in speakers or re.fullmatch(r"[ab][fm]_[a-z]+", s):
            spec = {"preset": "natural", "speaker": s}
        else:
            raise VoiceError(f"{where}: {s!r} is not a preset, a speaker or one of the video's `voices`{_near(s, list(cast) + names() + list(speakers))}"
                             f" — presets: {' '.join(names())} (`reely voices presets`)")
    if not isinstance(spec, dict):
        raise VoiceError(f"{where}: a preset's name or {{ preset, speaker, speed, pitch, energy, pause, style }} — got {spec!r}")
    for k in spec:
        if k not in KEYS:
            raise VoiceError(f"{where}: no key {k!r}{_near(k, KEYS)} — {', '.join(KEYS)}")
    name = spec.get("preset", "natural")
    base = preset(name)
    if not base:
        raise VoiceError(f"{where}.preset: no preset {name!r}{_near(name, names())} — {' '.join(names())}")
    d = {**DEFAULTS, **{k: v for k, v in base.items() if k not in ("about", "espeak")}}
    d["preset"] = name if "alias" not in PRESETS[name] else PRESETS[name]["alias"]
    d["espeak"] = dict(base.get("espeak") or {})
    for k in ("speed", "pitch", "energy", "pause"):
        if spec.get(k) is not None:
            v = _num(where, k, spec[k])
            d[k] = v
            if k == "speed":  # the draft engine follows a written speed too
                d["espeak"]["rate"] = v
            if k == "pitch":
                d["espeak"]["pitch"] = int(round(min(99, max(0, 50 + 12 * v))))
    if spec.get("speaker") is not None:
        sp = spec["speaker"]
        if not isinstance(sp, str) or (speakers and sp not in speakers and not re.fullmatch(r"[\w+-]+", sp)):
            raise VoiceError(f"{where}.speaker: a speaker's name (`reely voices list`) — got {sp!r}")
        d["speaker"] = sp
        d["own_speaker"] = True
    if spec.get("style") is not None:
        if spec["style"] not in CHAINS:
            raise VoiceError(f"{where}.style: no chain {spec['style']!r}{_near(spec['style'], CHAINS)} — {' '.join(CHAINS)}")
        d["style"] = spec["style"]
    d["place"] = _num(where, "place", spec["place"]) if spec.get("place") is not None else None
    d["chain"] = CHAINS[d["style"]]
    sp = d["speaker"]
    d["key"] = hashlib.sha1(repr((sorted(sp.items()) if isinstance(sp, dict) else sp, d["speed"], d["pitch"], d["formant"], d["style"], d["energy"])).encode()).hexdigest()[:10]
    return d


def meta_spec(value):
    """`//@voice hype speed=1.1` → ('hype', { preset: 'hype', speed: 1.1 }) — ('dialog', None) for the cast preset."""
    parts = str(value or "").split()
    if not parts:
        raise VoiceError("//@voice: a preset's name — " + " ".join(names() + ["dialog"]))
    name, spec = parts[0], {}
    for kv in parts[1:]:
        k, eq, v = kv.partition("=")
        if not eq or k not in KEYS or k == "preset":
            raise VoiceError(f"//@voice: cannot read {kv!r} — after the preset: speed=1.1 pitch=-1 energy=2 pause=1.3 style=warm speaker=am_michael")
        try:
            spec[k] = float(v) if k in RANGES else v
        except ValueError:
            raise VoiceError(f"//@voice: {k}= takes a number — got {v!r}")
    if name == "dialog":
        if spec:
            raise VoiceError("//@voice dialog: the cast's voices are written next to `scenes`: voices: { host: { preset, speed, … }, guest: … }")
        return name, None
    if not preset(name):
        raise VoiceError(f"//@voice: no preset {name!r}{_near(name, names() + ['dialog'])} — {' '.join(names())} dialog (`reely voices presets`)")
    return name, {"preset": name, **spec}


def plan(says, scene_voices=None, dialogs=None, voices=None, meta=None, cli=None, speakers=()):
    """
    Who says what, how: per scene a list of parts [{ text, who, d }] — `d` a delivery, or None for a scene nobody styled
    (the classic read) with `legacy` its old `voice:` speaker. `says`: the scenes' texts; `scene_voices`: each scene's
    `voice` (string, object or None); `dialogs`: each scene's `say` parts [{ who, text }] or None; `voices`: the video's
    cast; `meta`: the //@voice line; `cli`: --preset. Returns (parts per scene, { preset, cast, styled }).
    """
    n = len(says)
    scene_voices = list(scene_voices or [None] * n)
    dialogs = list(dialogs or [None] * n)
    name, base = (None, None)
    if cli:
        name, base = meta_spec(cli)
    elif meta:
        name, base = meta_spec(meta)
    cast = {}
    if name == "dialog":
        cast = {k: dict(v) for k, v in DIALOG["cast"].items()}
    if voices is not None:
        if not isinstance(voices, dict) or not voices:
            raise VoiceError("voices: the people of the video by name — voices: { host: 'explainer', guest: { preset: 'friendly' } }")
        for k, v in voices.items():
            cast[k] = {**(cast.get(k) or {}), **v} if isinstance(v, dict) else v
    for k, v in cast.items():
        delivery(v, f"voices.{k}", None, speakers)  # every member checked, used or not
    order = list(cast)
    marks = any(prosody.has_marks(s) for s in says)
    for i, s in enumerate(says):
        try:
            prosody.parse(s)
        except prosody.ProsodyError as e:
            raise VoiceError(f"scene {i + 1}: say: {e}")
    styled = bool(base or cast or marks or any(isinstance(v, dict) or (isinstance(v, str) and (preset(v) or v in cast)) for v in scene_voices) or any(dialogs))
    out, turn = [], 0
    for i, text in enumerate(says):
        v, parts = scene_voices[i], dialogs[i]
        where = f"scene {i + 1}: voice"
        if parts:
            if not cast:
                raise VoiceError(f"scene {i + 1}: say: [{{ who, text }}] needs the people — voices: {{ host: 'explainer', guest: 'friendly' }} next to `scenes`, or //@voice dialog")
            row = []
            for j, p in enumerate(parts):
                who = p.get("who")
                if who not in cast:
                    raise VoiceError(f"scene {i + 1}: say[{j}].who: {who!r} is not one of the video's voices{_near(who, cast)} — {', '.join(cast)}")
                row.append({"text": p["text"], "who": who, "d": delivery(who, where, cast, speakers)})
            out.append(row)
            turn = order.index(row[-1]["who"]) + 1
            continue
        if v is None and not styled:
            out.append([{"text": text, "who": None, "d": None, "legacy": None}])
        elif isinstance(v, str) and not preset(v) and v not in cast and not styled:
            out.append([{"text": text, "who": None, "d": None, "legacy": v}])  # the old `voice: 'am_michael'`: a speaker, read as ever
        elif v is None:
            if cast:  # a dialogue: the next member's turn
                who = order[turn % len(order)]
                turn += 1
                out.append([{"text": text, "who": who, "d": delivery(who, where, cast, speakers)}])
            else:
                out.append([{"text": text, "who": None, "d": delivery(base or "natural", "//@voice", None, speakers)}])
        else:
            who = v if isinstance(v, str) and v in cast else None
            if who:
                turn = order.index(who) + 1
            spec = v
            if isinstance(v, dict) and "preset" not in v and base:  # a scene that only moves a number keeps the video's preset
                spec = {**base, **v}
            out.append([{"text": text, "who": who, "d": delivery(spec, where, cast, speakers)}])
    return out, {"preset": name, "cast": cast, "styled": styled}


# ══════════════════════════ time ═════════════════════════════════════════════
class TimeMap:
    """A monotone piecewise-linear map of seconds (before → after); maps compose with then()."""

    def __init__(self, xs=(0.0, 1.0), ys=(0.0, 1.0)):
        self.xs, self.ys = np.asarray(xs, dtype=np.float64), np.asarray(ys, dtype=np.float64)

    def __call__(self, t):
        t = np.asarray(t, dtype=np.float64)
        y = np.interp(t, self.xs, self.ys)
        # past either end the map runs on at slope 1
        y = np.where(t > self.xs[-1], self.ys[-1] + (t - self.xs[-1]), y)
        y = np.where(t < self.xs[0], self.ys[0] + (t - self.xs[0]), y)
        return float(y) if y.ndim == 0 else y

    def then(self, other):
        xs = np.unique(np.concatenate([self.xs, np.interp(other.xs, self.ys, self.xs)]))
        return TimeMap(xs, other(self(xs)))

    @staticmethod
    def identity(dur):
        return TimeMap((0.0, max(dur, 1e-6)), (0.0, max(dur, 1e-6)))


def warp(x, sr, xs, ys, frame=0.03, search=0.008):
    """
    Variable-rate WSOLA: `x` re-timed so that input second xs[k] plays at output second ys[k] (monotone, the pitch kept).
    One pass, no seams: frames are laid down every half frame, each taken from near where the map says it comes from,
    at the offset that best continues the frame before. → samples of ys[-1] seconds. Pure.
    """
    x = np.asarray(x, dtype=np.float64)
    xs, ys = np.asarray(xs, dtype=np.float64), np.asarray(ys, dtype=np.float64)
    if len(x) < 8 or np.allclose(xs, ys, atol=1e-6):
        return x.copy()
    N = max(16, int(round(frame * sr)))
    N += N % 2
    Hs = N // 2
    tol = max(1, int(round(search * sr)))
    L = int(round(ys[-1] * sr))
    pad = np.concatenate([np.zeros(N + tol), x, np.zeros(2 * N + 2 * tol)])
    off = N + tol
    win = np.hanning(N)
    out, norm = np.zeros(L + 2 * N), np.zeros(L + 2 * N)
    frames = int(np.ceil(L / Hs)) + 1
    src = np.interp(np.arange(frames) * Hs / sr, ys, xs) * sr  # where each output frame comes from
    slope = np.gradient(src) / Hs if frames > 1 else np.ones(1)
    prev = None
    for k in range(frames):
        ideal = off + int(round(src[k])) - Hs
        if prev is not None and abs(slope[k] - 1) < 1e-3 and abs(prev + Hs - ideal) <= tol:
            pos = prev + Hs  # at the natural rate the samples run on untouched
        elif prev is None:
            pos = ideal
        else:
            target = pad[prev + Hs:prev + Hs + N]
            a = max(0, ideal - tol)
            region = pad[a:ideal + tol + N]
            if len(region) < N or len(target) < N or not target.any():
                pos = ideal
            else:
                pos = a + int(np.argmax(np.correlate(region, target, mode="valid")))
        seg = pad[pos:pos + N]
        if len(seg) < N:
            break
        o = k * Hs
        out[o:o + N] += seg * win
        norm[o:o + N] += win
        prev = pos
    return out[Hs:Hs + L] / np.maximum(norm[Hs:Hs + L], 1e-3)


def sinc_read(x, pos, taps=12):
    """`x` read at the fractional positions `pos` (a windowed-sinc interpolator, band-limited enough for a voice)."""
    x = np.asarray(x, dtype=np.float64)
    pos = np.asarray(pos, dtype=np.float64)
    i0 = np.floor(pos).astype(np.int64)
    fr = pos - i0
    pad = np.concatenate([np.zeros(taps), x, np.zeros(taps + 1)])
    y = np.zeros(len(pos))
    for k in range(-taps + 1, taps + 1):
        d = fr - k
        w = np.sinc(d) * (0.5 + 0.5 * np.cos(np.pi * np.clip(d / taps, -1, 1)))
        y += pad[i0 + k + taps] * w
    return y


def _stft(x, n=2048, hop=512):
    w = np.hanning(n + 1)[:-1]
    pad = np.concatenate([np.zeros(n), x, np.zeros(n + hop)])
    count = 1 + (len(pad) - n) // hop
    idx = np.arange(n)[None, :] + hop * np.arange(count)[:, None]
    return np.fft.rfft(pad[idx] * w[None, :], axis=1), w


def _istft(S, w, length, n=2048, hop=512):
    fr = np.fft.irfft(S, n, axis=1) * w[None, :]
    out, norm = np.zeros(n + hop * (len(S) - 1)), np.zeros(n + hop * (len(S) - 1))
    for k in range(len(S)):
        out[k * hop:k * hop + n] += fr[k]
        norm[k * hop:k * hop + n] += w ** 2
    return (out / np.maximum(norm, 1e-6))[n:n + length]


def _envelope(mag, lifter):
    """The spectral envelope of every frame: the log magnitude's cepstrum cut above `lifter` quefrency bins."""
    logm = np.log(np.maximum(mag, 1e-7))
    cep = np.fft.irfft(logm, axis=1)
    cep[:, lifter:cep.shape[1] - lifter + 1] = 0
    return np.fft.rfft(cep, axis=1).real


def pitch_shift(x, sr, semitones, formant=0.0):
    """
    The pitch moved by `semitones` (± 3), the length and the timing kept, the formants left where they were — or moved by
    `formant` semitones on purpose. Stretch (WSOLA), read back faster (the pitch and the formants move together), then each
    frame's spectral envelope is put back: × envelope(original, warped by `formant`) ÷ envelope(shifted). Pure.
    """
    x = np.asarray(x, dtype=np.float64)
    if abs(semitones) < 1e-3 and abs(formant) < 1e-3 or len(x) < 4096:
        return x.copy()
    r = 2.0 ** (semitones / 12.0)
    dur = len(x) / sr
    y = warp(x, sr, (0.0, dur), (0.0, dur * r)) if abs(r - 1) > 1e-4 else x
    y = sinc_read(y, np.arange(len(x)) * (len(y) / len(x)))
    n, hop = 2048, 512
    lifter = int(sr / 520)  # quefrencies shorter than a 520 Hz voice's period: the tract, not the folds
    X, w = _stft(x, n, hop)
    Y, _ = _stft(y, n, hop)
    ex, ey = _envelope(np.abs(X), lifter), _envelope(np.abs(Y), lifter)
    if abs(formant) > 1e-3:  # the original envelope read on a stretched frequency axis
        k = 2.0 ** (formant / 12.0)
        bins = np.arange(ex.shape[1])
        src = np.clip(bins / k, 0, ex.shape[1] - 1)
        lo = np.floor(src).astype(int)
        hi = np.minimum(lo + 1, ex.shape[1] - 1)
        ex = ex[:, lo] * (1 - (src - lo)) + ex[:, hi] * (src - lo)
    gain = np.exp(np.clip(ex - ey, -2.3, 2.3))  # at most ± 20 dB a bin
    out = _istft(Y * gain, w, len(x), n, hop)
    rx, ro = np.sqrt(np.mean(x ** 2)), np.sqrt(np.mean(out ** 2))
    return out * (rx / ro) if ro > 0 else out


def _level(x, sr, win=0.01):
    """RMS per `win` seconds."""
    n = max(1, int(sr * win))
    m = len(x) // n
    return np.sqrt(np.mean(x[: m * n].reshape(m, n) ** 2, axis=1)) if m else np.zeros(0)


def _quiet_point(x, sr, lo, hi):
    """The sample of least energy between `lo` and `hi` seconds (5 ms windows)."""
    a, b = max(0, int(lo * sr)), min(len(x), int(hi * sr))
    n = max(1, int(0.005 * sr))
    if b - a <= n:
        return min(len(x), max(0, int(hi * sr)))
    e = np.convolve(x[a:b] ** 2, np.ones(n), mode="valid")
    return a + int(np.argmin(e)) + n // 2


def silences(x, sr, floor_db=-38.0, least=0.06):
    """The silent stretches inside a chunk: [(t0, t1)] where the level stays `floor_db` under its loudest for `least` s."""
    lv = _level(x, sr)
    if not len(lv) or lv.max() <= 0:
        return []
    quiet = lv < lv.max() * 10 ** (floor_db / 20)
    out, a = [], None
    for i, q in enumerate(list(quiet) + [False]):
        if q and a is None:
            a = i
        elif not q and a is not None:
            if (i - a) * 0.01 >= least and a > 0 and i < len(lv):
                out.append((a * 0.01, i * 0.01))
            a = None
    return out


def repause(x, sr, edits, fade=0.012):
    """
    Silences laid into (or taken out of) a chunk: `edits` [(t, seconds)] — seconds > 0 inserts that much silence at t
    (the cut faded on both sides), < 0 removes that much around t (only ever from inside a silence). → (samples, TimeMap).
    """
    x = np.asarray(x, dtype=np.float64)
    dur = len(x) / sr
    edits = sorted((float(t), float(s)) for t, s in edits if abs(s) > 1e-4)
    if not edits:
        return x.copy(), TimeMap.identity(dur)
    f = max(1, int(fade * sr))
    up = np.sin(np.linspace(0, np.pi / 2, f)) ** 2
    pieces, xs, ys, pos, shift = [], [0.0], [0.0], 0, 0.0
    for t, s in edits:
        at = min(len(x), max(pos, int(round(t * sr))))
        if s > 0:
            head = x[pos:at].copy()
            if len(head) >= f and head[-f:].any():
                head[-f:] *= up[::-1]
            pieces += [head, np.zeros(int(round(s * sr)))]
            xs += [at / sr - 1e-6, at / sr]  # the instant of the cut is after the silence: a word that starts there starts after it
            ys += [at / sr - 1e-6 + shift, at / sr + shift + s]
            shift += s
            pos = at
            tail_fade = True
        else:
            cut = min(int(round(-s * sr)), max(0, len(x) - at))
            a = max(pos, at - cut // 2)
            b = min(len(x), a + cut)
            pieces.append(x[pos:a])
            xs += [a / sr, b / sr]
            ys += [a / sr + shift, a / sr + shift + 1e-6]
            shift -= (b - a) / sr
            pos = b
            tail_fade = False
        if tail_fade and len(x) - pos >= f and x[pos:pos + f].any():
            x = x.copy()
            x[pos:pos + f] *= up
    pieces.append(x[pos:])
    xs.append(dur + 1e-6 if dur <= xs[-1] else dur)
    ys.append(xs[-1] + shift)
    return np.concatenate(pieces), TimeMap(xs, ys)


# ══════════════════════════ the chain ════════════════════════════════════════
def _fft_len(n):
    return 1 << int(np.ceil(np.log2(max(2, n))))


def _shelf(f, f0, db, width=0.9):
    return db * 0.5 * (1 + np.tanh(np.log2(np.maximum(f, 1e-3) / f0) / width))


def _bell(f, f0, db, width=0.9):
    return db * np.exp(-(np.log2(np.maximum(f, 1e-3) / f0) / width) ** 2)


def eq_curve(f, c):
    """The chain's equaliser in dB at the frequencies f."""
    g = np.zeros_like(f)
    hp = c.get("hp", 0)
    if hp:
        g += -24.0 * np.clip(np.log2(hp / np.maximum(f, 1e-3)), 0, 4)  # 24 dB an octave under the corner
    g += _shelf(f, 180.0, -c.get("warmth", 0.0)) + c.get("warmth", 0.0)  # a low shelf
    g += _bell(f, 320.0, c.get("mud", 0.0), 0.7)
    g += _bell(f, 3400.0, c.get("presence", 0.0), 0.9)
    g += _shelf(f, 9000.0, c.get("air", 0.0), 0.7)
    g += c.get("tilt", 0.0) * np.clip(np.log2(np.maximum(f, 1e-3) / 1000.0), -3, 3)  # dB an octave about 1 kHz
    return g


def _smooth_gain(db, sr_blocks, attack, release):
    """A gain reduction in dB per block (≤ 0), smoothed: it falls at `attack` s and recovers at `release` s."""
    a, r = np.exp(-1 / (attack * sr_blocks)), np.exp(-1 / (release * sr_blocks))
    out, y = np.zeros(len(db)), 0.0
    for i, v in enumerate(db):
        k = a if v < y else r
        y = k * y + (1 - k) * v
        out[i] = y
    return out


def _per_sample(blocks, n, block):
    centres = (np.arange(len(blocks)) + 0.5) * block
    return np.interp(np.arange(n), centres, blocks) if len(blocks) else np.zeros(n)


def chain(x, sr, c, seed=1):
    """One chunk through a broadcast chain (CHAINS): equaliser → de-esser → compressor → breath. No delay: timings hold."""
    x = np.asarray(x, dtype=np.float64)
    if len(x) < 64 or not x.any():
        return x.copy()
    n = len(x)
    size = _fft_len(n + sr // 10)
    X = np.fft.rfft(x, size)
    f = np.fft.rfftfreq(size, 1 / sr)
    X = X * 10 ** (eq_curve(f, c) / 20)
    block = max(1, int(0.004 * sr))
    y = np.fft.irfft(X, size)[:n]
    ds = c.get("deess", 0)
    if ds:  # the sibilant band (5–10 kHz) turned down while it stands out of the voice
        band = np.exp(-(np.log2(np.maximum(f, 1e-3) / 7000.0) / 0.55) ** 2)
        s = np.fft.irfft(X * band, size)[:n]
        m = n // block
        es = np.sqrt(np.mean(s[: m * block].reshape(m, block) ** 2, axis=1)) + 1e-9
        ea = np.sqrt(np.mean(y[: m * block].reshape(m, block) ** 2, axis=1)) + 1e-9
        over = 20 * np.log10(es / ea) + 9.0  # the band within 9 dB of the whole voice: an s
        red = -np.clip(over, 0, ds) * (ea > ea.max() * 0.02)
        g = _per_sample(_smooth_gain(red, sr / block, 0.002, 0.04), n, block)
        y = y + s * (10 ** (g / 20) - 1)
    ratio = c.get("comp", 1.0)
    if ratio > 1:
        m = n // block
        lv = np.sqrt(np.mean(y[: m * block].reshape(m, block) ** 2, axis=1)) + 1e-9
        loud = np.sort(lv)[int(0.9 * (len(lv) - 1))]  # the chunk's own level: its loud tenth
        db = 20 * np.log10(lv / loud)
        over = np.maximum(db - c.get("thresh", -6.0), 0)
        red = -over * (1 - 1 / ratio)
        g = _per_sample(_smooth_gain(red, sr / block, 0.004, 0.12), n, block)
        y = y * 10 ** (g / 20)
    br = c.get("breath", 0)
    if br:  # breath in the voice: noise in the breathy band, as loud as the voice is at each instant
        r = np.random.default_rng(np.uint64(abs(int(seed)) % (2 ** 63)))
        nz = np.fft.rfft(r.standard_normal(n), size)
        nz = np.fft.irfft(nz * np.exp(-(np.log2(np.maximum(f, 1e-3) / 4200.0) / 1.0) ** 2), size)[:n]
        m = n // block
        lv = np.sqrt(np.mean(y[: m * block].reshape(m, block) ** 2, axis=1))
        env = _per_sample(_smooth_gain(-lv, sr / block, 0.01, 0.05), n, block) * -1
        y = y * (1 - 0.25 * br) + nz / (np.sqrt(np.mean(nz ** 2)) + 1e-9) * env * br * 0.55
    return y


def loudness(x, sr):
    """Integrated loudness in LUFS (BS.1770-4: K-weighting, 400 ms blocks, the −70 and −10 LU gates); −inf for silence."""
    x = np.asarray(x, dtype=np.float64)
    if len(x) < int(0.4 * sr):
        x = np.concatenate([x, np.zeros(int(0.4 * sr) - len(x))])
    size = _fft_len(len(x))
    f = np.fft.rfftfreq(size, 1 / sr)
    z = np.exp(-2j * np.pi * f / 48000.0)  # the standard's 48 kHz biquads, read as analogue shapes at their frequencies

    def H(b, a):
        return (b[0] + b[1] * z + b[2] * z * z) / (1 + a[0] * z + a[1] * z * z)
    k = H((1.53512485958697, -2.69169618940638, 1.19839281085285), (-1.69065929318241, 0.73248077421585)) * H((1.0, -2.0, 1.0), (-1.99004745483398, 0.99007225036621))
    k = np.where(f < 22000, k, 0)
    y = np.fft.irfft(np.fft.rfft(x, size) * k, size)[: len(x)]
    n, hop = int(0.4 * sr), int(0.1 * sr)
    c = np.concatenate([[0.0], np.cumsum(y ** 2)])
    starts = np.arange(0, len(y) - n + 1, hop)
    p = (c[starts + n] - c[starts]) / n
    lk = -0.691 + 10 * np.log10(np.maximum(p, 1e-12))
    keep = p[lk > -70]
    if not len(keep):
        return float("-inf")
    rel = -0.691 + 10 * np.log10(keep.mean()) - 10
    keep = keep[-0.691 + 10 * np.log10(np.maximum(keep, 1e-12)) > rel]
    return float(-0.691 + 10 * np.log10(keep.mean())) if len(keep) else float("-inf")


# ══════════════════════════ a chunk, delivered ═══════════════════════════════
def deliver(x, sr, tokens, spans, d, seed=1, native_pitch=False):
    """
    One spoken chunk in a delivery: `tokens` (prosody.parse()'s, this chunk's), `spans` [(t0, t1)] where each is said in
    `x` (seconds from the chunk's start), `d` a delivery. → (samples, TimeMap chunk-before → chunk-after). The chain is
    applied; the level is not (level_gain() does that per voice, over all of its chunks). `native_pitch`: the engine
    already speaks at the delivery's pitch (espeak-ng's -p).
    """
    x = np.asarray(x, dtype=np.float64)
    dur = len(x) / sr
    tmap = TimeMap.identity(dur)
    spans = [(max(0.0, min(dur, a)), max(0.0, min(dur, b))) for a, b in spans]
    n = len(tokens)
    emph = d.get("emph", 1.0)
    # 1 · the pace: [slow] / [fast] words and a starred word's length — one map, one WSOLA pass
    factors = [tok["rate"] * (1 + EMPH["length"] * emph if tok["em"] else 1.0) for tok in tokens]
    if n and any(abs(f - 1) > 1e-3 for f in factors) and len(spans) == n:
        edges = [0.0] + [0.5 * (spans[i][1] + spans[i + 1][0]) if spans[i + 1][0] >= spans[i][1] else spans[i + 1][0] for i in range(n - 1)] + [dur]
        edges = np.maximum.accumulate(np.asarray(edges))
        xs, ys = [0.0], [0.0]
        for i in range(n):
            if edges[i + 1] - edges[i] > 1e-4:
                xs.append(edges[i + 1])
                ys.append(ys[-1] + (edges[i + 1] - edges[i]) * factors[i])
        if len(xs) > 1:
            x = warp(x, sr, xs, ys)
            tmap = tmap.then(TimeMap(xs, ys))
    # 2 · the pitch (the formants kept, or moved on purpose)
    st = 0.0 if native_pitch else d.get("pitch", 0.0)
    if abs(st) > 1e-3 or abs(d.get("formant", 0.0)) > 1e-3:
        x = pitch_shift(x, sr, st, d.get("formant", 0.0))
    # 3 · emphasis and [soft] / [loud]: a gain per word, eased over 30 ms
    gains = [tok["level"] + (EMPH["gain"] * emph if tok["em"] else 0.0) for tok in tokens]
    if n and any(abs(g) > 1e-3 for g in gains) and len(spans) == n:
        t = np.arange(len(x)) / sr
        env = np.zeros(len(x))
        for (a, b), g in zip(spans, gains):
            if abs(g) > 1e-3:
                a2, b2 = tmap(a), tmap(b)
                env += g * np.clip((t - a2 + 0.03) / 0.03, 0, 1) * np.clip((b2 + 0.03 - t) / 0.03, 0, 1)
        x = x * 10 ** (env / 20)
    # 4 · the pauses: the voice's own silences scaled, a beat before a starred word, a [pause] where it is written
    edits = []
    k = d.get("pause", 1.0)
    quiet = silences(x, sr)
    if abs(k - 1) > 1e-3:
        for a, b in quiet:
            edits.append((0.5 * (a + b), (b - a) * (k - 1) if k > 1 else -min((b - a) * (1 - k), max(0.0, (b - a) - 0.05))))
    in_quiet = lambda t: next((0.5 * (a + b) for a, b in quiet if a - 0.05 <= t <= b + 0.05), None)  # noqa: E731
    if len(spans) == n:
        for i, tok in enumerate(tokens):
            if i > 0 and tok["em"] and not tokens[i - 1]["em"] and d.get("beat", 0) > 0:
                t = tmap(spans[i][0])
                q = in_quiet(t)
                # the cut never falls inside the word: in the silence before it, or the quietest instant of the 30 ms before it
                edits.append((min(q, t) if q is not None else _quiet_point(x, sr, t - 0.03, t) / sr, d["beat"] * (0.6 if q is not None else 1.0)))
            extra = (tok["pause"] or 0.0) + (DOTS * k if tok["dots"] and i < n - 1 else 0.0)
            if extra > 0 and i < n - 1:  # after the chunk's last word the gap carries it
                e, nx = tmap(spans[i][1]), tmap(spans[i + 1][0])
                q = in_quiet(0.5 * (e + nx))
                edits.append((min(q, nx) if q is not None else _quiet_point(x, sr, min(e, nx) - 0.03, max(nx, min(e, nx) - 0.02)) / sr, extra))
    if edits:
        merged = {}
        for t, s in edits:
            key = round(t, 3)
            merged[key] = merged.get(key, 0.0) + s
        x, m2 = repause(x, sr, list(merged.items()))
        tmap = tmap.then(m2)
    # 5 · the chain
    x = chain(x, sr, d["chain"], seed)
    return x, tmap


def gap_after(tok, base, d, last=False):
    """The silence after a chunk that ends on `tok`: the classic gap × the delivery's pause, more after a question, a sentence, an ellipsis, a [pause]."""
    g = base * d.get("pause", 1.0)
    if tok["question"]:
        g += d.get("question", 0.0)
    if tok["end"] and not last:
        g += d.get("sentence", 0.0)
    if tok["dots"]:
        g += DOTS * d.get("pause", 1.0)
    return round(g + (tok["pause"] or 0.0), 4)


def level_gain(chunks, sr, d):
    """The gain that brings a voice (all of its chunks, in order) to TARGET_LUFS + its energy, its peak under −1.5 dBFS."""
    if not chunks:
        return 1.0
    allx = np.concatenate([np.asarray(c, dtype=np.float64) for c in chunks])
    lu = loudness(allx, sr)
    if not np.isfinite(lu):
        return 1.0
    g = 10 ** ((TARGET_LUFS + d.get("energy", 0.0) - lu) / 20)
    return float(g)


def limit(x, ceiling=PEAK):
    """A soft knee under the ceiling: samples above 70 % of it bend, none passes it."""
    x = np.asarray(x, dtype=np.float64)
    knee = 0.7 * ceiling
    over = np.abs(x) > knee
    if not over.any():
        return x
    y = x.copy()
    a = np.abs(x[over]) - knee
    y[over] = np.sign(x[over]) * (knee + (ceiling - knee) * np.tanh(a / (ceiling - knee)))
    return y


def sentence_speed(d, index, seed=0):
    """`vary`: the pace of sentence `index` (a seeded wander around the delivery's speed, never the same twice in a row)."""
    v = d.get("vary", 0.0)
    if not v:
        return 1.0
    h = int(hashlib.sha1(f"{seed}:{index}".encode()).hexdigest()[:8], 16) / 0xFFFFFFFF
    return 1.0 + v * (1 if index % 2 else -1) * (0.4 + 0.6 * h)


# ══════════════════════════ measuring a voice ════════════════════════════════
def measure(x, sr, words=None):
    """
    What a read sounds like, in numbers: rate (words a minute over the speech, pauses included), articulation (syllable
    nuclei a second while speaking), f0 median (Hz) and its spread (semitones, p10–p90), loudness (LUFS), the pause ratio
    (silence inside the read ÷ its length), the spectral tilt (dB: 2–8 kHz against 100–800 Hz) and centroid (Hz).
    """
    from tools import _voice
    x = np.asarray(x, dtype=np.float64)
    if sr != _voice.SR:
        m = sinc_read(x, np.arange(int(len(x) * _voice.SR / sr)) * (sr / _voice.SR)) if sr < _voice.SR else _decimate(x, sr, _voice.SR)
    else:
        m = x
    half = np.asarray(_voice.pitch_track(m, sr=_voice.SR), dtype=np.float64)
    voiced = half[half > 0]
    hz = 440.0 * 2 ** ((voiced / 2 - 69) / 12) if len(voiced) else np.zeros(0)
    lv = _level(x, sr)
    peak = lv.max() if len(lv) else 0.0
    speech = lv > peak * 10 ** (-38 / 20) if peak > 0 else np.zeros(len(lv), dtype=bool)
    on = np.nonzero(speech)[0]
    span = (on[-1] - on[0] + 1) * 0.01 if len(on) else 0.0
    pause = float(1 - speech[on[0]:on[-1] + 1].mean()) if len(on) else 0.0
    size = _fft_len(len(x))
    P = np.abs(np.fft.rfft(x, size)) ** 2
    f = np.fft.rfftfreq(size, 1 / sr)
    band = lambda a, b: P[(f >= a) & (f < b)].sum() + 1e-18  # noqa: E731
    out = {
        "seconds": round(len(x) / sr, 3),
        "f0": round(float(np.median(hz)), 1) if len(hz) else 0.0,
        "f0_range": round(float(12 * np.log2(np.percentile(hz, 90) / np.percentile(hz, 10))), 2) if len(hz) > 4 else 0.0,
        "lufs": round(loudness(x, sr), 2),
        "pause_ratio": round(pause, 3),
        "tilt": round(float(10 * np.log10(band(2000, 8000) / band(100, 800))), 2),
        "centroid": round(float((P * f).sum() / (P.sum() + 1e-18)), 0),
        "peak": round(float(20 * np.log10(np.abs(x).max() + 1e-12)), 2),
    }
    if words:
        n = len([w for w in words if re.sub(r"[^\w]", "", w)])
        out["words"] = n
        out["rate"] = round(60.0 * n / span, 1) if span > 0 else 0.0
        out["articulation"] = round(60.0 * n / (span * (1 - pause)), 1) if span > 0 and pause < 1 else 0.0
    return out


def _decimate(x, sr, to):
    size = _fft_len(len(x))
    X = np.fft.rfft(x, size)
    f = np.fft.rfftfreq(size, 1 / sr)
    X[f > 0.45 * to] = 0
    y = np.fft.irfft(X, size)[: len(x)]
    return np.interp(np.arange(int(len(x) * to / sr)) * (sr / to), np.arange(len(x)), y)


DIFFER = {"rate": 0.08, "f0": 1.0, "tilt": 2.0, "pause_ratio": 0.08, "lufs": 1.5}  # what counts as a different read


def distance(a, b):
    """How two measured reads differ: { rate: share, f0: semitones, tilt: dB, pause_ratio, lufs: LU } and how many clear DIFFER."""
    out = {
        "rate": abs(a["rate"] - b["rate"]) / max(a["rate"], b["rate"], 1e-9) if "rate" in a and "rate" in b else 0.0,
        "f0": abs(12 * np.log2(a["f0"] / b["f0"])) if a["f0"] > 0 and b["f0"] > 0 else 0.0,
        "tilt": abs(a["tilt"] - b["tilt"]),
        "pause_ratio": abs(a["pause_ratio"] - b["pause_ratio"]),
        "lufs": abs(a["lufs"] - b["lufs"]),
    }
    out = {k: round(float(v), 3) for k, v in out.items()}
    out["clear"] = sum(1 for k, v in DIFFER.items() if out[k] >= v)
    return out
