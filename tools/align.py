"""
align.py — word and phoneme timings for any voice (stage 13 of PROGRAM.md).

espeak-ng is asked for the text's phonemes through its own library (libespeak-ng, ctypes): it speaks the text and reports
every word and every phoneme with the sample it starts on. Those timings are exact for espeak's own audio. For another
voice (the neural voice, a --tts-cmd engine) the same text is spoken by espeak at a matching pace and the two recordings
are aligned frame by frame (MFCC features, dynamic time warping): every word and phoneme is carried across the warp onto
the voice. A finished recording comes with its words already timed (--words): each word's phonemes share its span in
espeak's proportions.

    timings(tokens, samples, sr)           → (words [[w, t0, t1]], phones [[p, t0, t1]]) in seconds from the chunk's start
    phones_in_words(words)                 → phones [[p, t0, t1]] inside words that are already timed (a recording)
    espeak(text, rate)                     → (samples, sr, words [(char, length, t)], phones [(p, t)])
    available()                            → whether libespeak-ng could be loaded (without it: no phones, words spread)

Phonemes are espeak-ng's ASCII mnemonics (`p b m f v T D s z S Z tS dZ t d n l r w j h k g N` and the vowels `a A: aI aU @
3: e E eI i i: I O: OI oU u: U V 0 …`); modules/kinetic.js reads them into visemes (Reel.kinetic.PHONES). A pause is not a
phoneme here. Pure and deterministic: the same text and audio give the same timings. numpy only; Python 3.10.
"""
import ctypes
import ctypes.util
import re
import threading

import numpy as np

HOP = 0.01  # s: the feature frame
FS = 16000  # Hz: the features' rate
PAUSE = re.compile(r"^_")
_LOCK = threading.Lock()
_LIB = None
_SR = None


class _Id(ctypes.Union):
    _fields_ = [("number", ctypes.c_int), ("name", ctypes.c_char_p), ("string", ctypes.c_char * 8)]


class _Event(ctypes.Structure):
    # espeak_EVENT (speak_lib.h): type, unique_identifier, text_position (1-based), length, audio_position (ms), sample, user_data, id
    _fields_ = [("type", ctypes.c_int), ("uid", ctypes.c_uint), ("text_position", ctypes.c_int), ("length", ctypes.c_int),
                ("audio_position", ctypes.c_int), ("sample", ctypes.c_int), ("user_data", ctypes.c_void_p), ("id", _Id)]


_CALLBACK = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.POINTER(ctypes.c_short), ctypes.c_int, ctypes.POINTER(_Event))
_EV_WORD, _EV_PHONEME = 1, 7
_STATE = {"audio": [], "events": []}


def _on_audio(wav, n, ev):
    if wav and n > 0:
        _STATE["audio"].append(np.ctypeslib.as_array(wav, shape=(n,)).copy())
    k = 0
    while ev[k].type != 0:
        e = ev[k]
        if e.type == _EV_WORD:
            _STATE["events"].append(("W", e.text_position, e.length, e.sample))
        elif e.type == _EV_PHONEME:
            # some espeak-ng builds prefix the phoneme's stress (' primary, , secondary): the name alone
            _STATE["events"].append(("P", e.id.string.decode("ascii", "replace").lstrip("',%="), e.sample))
        k += 1
    return 0


_HOLD = _CALLBACK(_on_audio)  # kept alive for the library's lifetime


def _lib():
    """libespeak-ng, initialised once (synchronous, phoneme events on); None where it is not installed."""
    global _LIB, _SR
    if _LIB is None:
        names = [ctypes.util.find_library("espeak-ng"), "libespeak-ng.so.1", "libespeak-ng.so", "libespeak-ng.dylib",
                 "/opt/homebrew/lib/libespeak-ng.dylib", "/usr/local/lib/libespeak-ng.dylib", "libespeak-ng.dll"]
        for n in names:
            if not n:
                continue
            try:
                lib = ctypes.CDLL(n)
            except OSError:
                continue
            sr = lib.espeak_Initialize(2, 0, None, 1)  # AUDIO_OUTPUT_SYNCHRONOUS, espeakINITIALIZE_PHONEME_EVENTS
            if sr <= 0:
                continue
            lib.espeak_SetSynthCallback(_HOLD)
            _LIB, _SR = lib, sr
            break
        else:
            _LIB = False
    return _LIB or None


def available():
    return _lib() is not None


def espeak(text, rate=155, voice="en-us"):
    """
    espeak-ng speaks `text` → (samples float64, sample rate, words [(char offset 0-based, length, seconds)],
    phones [(name, seconds)] — pauses included as '_…').
    """
    lib = _lib()
    if lib is None:
        raise RuntimeError("libespeak-ng is not installed: no phoneme timings")
    with _LOCK:
        _STATE["audio"], _STATE["events"] = [], []
        lib.espeak_SetVoiceByName(voice.encode())
        lib.espeak_SetParameter(1, int(max(80, min(450, round(rate)))), 0)  # espeakRATE, absolute
        raw = text.encode("utf-8")
        lib.espeak_Synth(raw, len(raw) + 1, 0, 1, 0, 0, None, None)  # POS_CHARACTER, espeakCHARS_AUTO
        lib.espeak_Synchronize()
        audio = np.concatenate(_STATE["audio"]) if _STATE["audio"] else np.zeros(0, np.int16)
        events = list(_STATE["events"])
    # a text offset is in bytes of the UTF-8 text: back to characters
    starts = {}
    pos = 0
    for ci, ch in enumerate(text):
        starts[pos + 1] = ci
        pos += len(ch.encode("utf-8"))
    words = [(starts.get(e[1], max(0, e[1] - 1)), e[2], e[3] / _SR) for e in events if e[0] == "W"]
    phones = [(e[1], e[2] / _SR) for e in events if e[0] == "P"]
    return audio.astype(np.float64) / 32768.0, _SR, words, phones


# ── features and the warp ─────────────────────────────────────────────────
def _resample(x, sr, to=FS):
    x = np.asarray(x, dtype=np.float64)
    if sr == to or not len(x):
        return x
    n = int(round(len(x) * to / sr))
    return np.interp(np.arange(n) * sr / to, np.arange(len(x)), x)


_FB = {}


def mfcc(x, sr):
    """12 cepstra and their slopes per 10 ms frame, each normalised over the utterance (a voice's colour cancels out)."""
    x = _resample(x, sr)
    if len(x) < 2:
        return np.zeros((1, 24))
    x = np.append(x[0], x[1:] - 0.97 * x[:-1])
    h, w, nfft, n_mels = int(FS * HOP), int(FS * 0.025), 512, 40
    n = max(1, 1 + (len(x) - w) // h)
    idx = np.arange(w)[None, :] + h * np.arange(n)[:, None]
    fr = np.pad(x, (0, w))[idx] * np.hamming(w)
    p = np.abs(np.fft.rfft(fr, nfft)) ** 2
    if "fb" not in _FB:
        mel = lambda f: 2595 * np.log10(1 + f / 700)  # noqa: E731
        imel = lambda m: 700 * (10 ** (m / 2595) - 1)  # noqa: E731
        bins = np.floor((nfft + 1) * imel(np.linspace(mel(60), mel(7600), n_mels + 2)) / FS).astype(int)
        fb = np.zeros((n_mels, nfft // 2 + 1))
        for m in range(1, n_mels + 1):
            a, b, c = bins[m - 1], bins[m], bins[m + 1]
            fb[m - 1, a:b] = (np.arange(a, b) - a) / max(1, b - a)
            fb[m - 1, b:c] = (c - np.arange(b, c)) / max(1, c - b)
        k = np.arange(n_mels)
        _FB["fb"] = fb
        _FB["dct"] = np.cos(np.pi / n_mels * (k[None, :] + 0.5) * np.arange(13)[:, None])
    e = np.log(p @ _FB["fb"].T + 1e-8)
    c = e @ _FB["dct"].T
    c = c - c.mean(0)
    f = np.hstack([c[:, 1:], 2 * np.gradient(c, axis=0)[:, 1:]]) if len(c) > 1 else np.hstack([c[:, 1:], 0 * c[:, 1:]])
    return f / (f.std(0) + 1e-6)


def warp(A, B):
    """
    The dynamic time warp of frames A onto frames B: steps (1,1), (1,2), (2,1) — a pace between half and twice the
    other's, so each row needs only the two before it (vectorised). → [(i, j), …] from (0, 0) to the last frames.
    """
    n, m = len(A), len(B)
    an = A / (np.linalg.norm(A, axis=1, keepdims=True) + 1e-9)
    bn = B / (np.linalg.norm(B, axis=1, keepdims=True) + 1e-9)
    cost = 1 - an @ bn.T
    INF = 1e18
    D = np.full((n, m), INF)
    P = np.zeros((n, m), np.int8)
    D[0, 0] = cost[0, 0]
    cols = np.arange(m)
    for i in range(1, n):
        c = cost[i]
        cand = np.full((3, m), INF)
        cand[0, 1:] = D[i - 1, :-1] + c[1:]
        if m > 2:
            cand[1, 2:] = D[i - 1, :-2] + c[2:] + c[1:-1]
        if i >= 2:
            cand[2, 1:] = D[i - 2, :-1] + c[1:] + cost[i - 1, 1:]
        k = np.argmin(cand, 0)
        D[i] = cand[k, cols]
        P[i] = k
    if D[n - 1, m - 1] >= INF:  # the paces are too far apart for the slope limits: a straight line
        return [(round(j * (n - 1) / max(1, m - 1)), j) for j in range(m)]
    i, j, path = n - 1, m - 1, [(n - 1, m - 1)]
    while i > 0 or j > 0:
        k = P[i, j]
        if k == 0:
            i, j = i - 1, j - 1
        elif k == 1:
            path.append((i - 1, j - 1))
            i, j = i - 1, j - 2
        else:
            path.append((i - 1, j - 1))
            i, j = i - 2, j - 1
        if i < 0 or j < 0:
            break
        path.append((i, j))
    return path[::-1]


def time_map(path, na, nb):
    """A monotone map from A's seconds to B's along the warp path."""
    p = np.asarray(path, dtype=np.float64)
    a, b = p[:, 0] * HOP, p[:, 1] * HOP
    ua, inv = np.unique(a, return_inverse=True)
    ub = np.maximum.accumulate(np.bincount(inv, b) / np.bincount(inv))
    ua = np.append(ua, na * HOP)
    ub = np.append(ub, max(ub[-1], nb * HOP))
    return lambda t: float(np.interp(t, ua, ub))


def _trim(x, floor=0.012, keep=0.01, sr=22050):
    """The same trim as reely.py's: silence off both ends, 10 ms of air kept. → (samples, seconds cut at the head)."""
    loud = np.nonzero(np.abs(x) >= floor)[0]
    if not len(loud):
        return x, 0.0
    a = max(0, loud[0] - int(sr * keep))
    b = min(len(x), loud[-1] + 1 + int(sr * keep))
    return x[a:b], a / sr


# ── words and phonemes ───────────────────────────────────────────────────
def _spans(tokens):
    """The character span of every token in ' '.join(tokens)."""
    out, pos = [], 0
    for t in tokens:
        out.append((pos, pos + len(t)))
        pos += len(t) + 1
    return out


def reference(tokens, rate=155, voice="en-us"):
    """
    espeak's own timing of a chunk, trimmed like a spoken chunk is: (samples, sr, words [[w, t0, t1]], phones [[p, t0, t1]])
    in seconds from the trimmed start. A token espeak says nothing for (a dash) gets an empty span at the one before's end.
    """
    text = " ".join(tokens)
    x, sr, wev, pev = espeak(text, rate, voice)
    x, cut = _trim(x, sr=sr)
    spans = _spans(tokens)
    tok_of = lambda c: next((n for n, (a, b) in enumerate(spans) if a <= c < b + 1), None)  # noqa: E731
    seq = []  # (time, kind, value) in order
    for c, _, t in wev:
        seq.append((t, 0, tok_of(c)))
    for k, (p, t) in enumerate(pev):
        seq.append((t, 1, p, k))
    seq.sort(key=lambda e: (e[0], e[1]))
    end = len(x) / sr
    phones, owner, cur = [], [], None
    for e in seq:
        if e[1] == 0:
            cur = e[2]
        else:
            phones.append([e[2], e[0] - cut])
            owner.append(None if PAUSE.match(e[2]) else cur)
    for k in range(len(phones)):
        phones[k].append(phones[k + 1][1] if k + 1 < len(phones) else end)
    first, last = {}, {}
    for (p, t0, t1), o in zip(phones, owner):
        if o is None:
            continue
        first.setdefault(o, t0)
        last[o] = t1
    words, prev = [], 0.0
    for n, tok in enumerate(tokens):
        t0 = max(0.0, first.get(n, prev))
        t1 = max(t0, last.get(n, t0))
        words.append([tok, t0, t1])
        prev = t1
    clean = [[p, max(0.0, t0), max(0.0, t1)] for (p, t0, t1), o in zip(phones, owner) if o is not None and t1 > t0]
    return x, sr, words, clean, owner


def timings(tokens, samples, sr, voice="en-us"):
    """
    Words and phonemes of a spoken chunk (`samples` at `sr`, trimmed like reely.py trims it) whose text is `tokens`:
    espeak speaks the same text at the chunk's pace and the warp carries its timings across.
    → (words [[w, t0, t1]], phones [[p, t0, t1]]) in seconds from the chunk's start, rounded to the millisecond.
    """
    samples = np.asarray(samples, dtype=np.float64)
    dur = len(samples) / sr
    x, xsr, words, phones, _ = reference(tokens, 155, voice)
    ref_dur = len(x) / xsr
    if dur > 0.05 and ref_dur > 0.05 and abs(ref_dur / dur - 1) > 0.08:  # the pace of the voice, so the warp stays inside its slopes
        x, xsr, words, phones, _ = reference(tokens, 155 * ref_dur / dur, voice)
    A, B = mfcc(x, xsr), mfcc(samples, sr)
    m = time_map(warp(A, B), len(A), len(B))
    fit = lambda t: round(float(min(dur, max(0.0, m(t)))), 3)  # noqa: E731
    out_w = [[w, fit(t0), fit(t1)] for w, t0, t1 in words]
    out_p = [[p, fit(t0), fit(t1)] for p, t0, t1 in phones]
    return out_w, [p for p in out_p if p[2] > p[1]]


def phones_in_words(words, voice="en-us"):
    """
    Phonemes for words that are already timed ([[w, t0, t1]], a recording's): espeak's phonemes of each word, sharing the
    word's span in the proportions espeak gives them. → [[p, t0, t1]].
    """
    tokens = [w for w, _, _ in words]
    if not tokens:
        return []
    _, _, ref, phones, _ = reference(tokens, 155, voice)
    out = []
    for (w, a, b), (_, r0, r1) in zip(words, ref):
        inside = [p for p in phones if p[1] >= r0 - 1e-6 and p[2] <= r1 + 1e-6]
        if not inside or r1 <= r0:
            continue
        k = (b - a) / (r1 - r0)
        out += [[p, round(float(a + (t0 - r0) * k), 3), round(float(a + (t1 - r0) * k), 3)] for p, t0, t1 in inside]
    return [p for p in out if p[2] > p[1]]
