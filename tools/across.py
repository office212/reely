#!/usr/bin/env python3
"""
across.py — narration across a loop's wrap: the last scene's sentence runs on into scene 1.

A //@loop on video whose file writes `loop: { narration: 'across' }` (or `{ narration: { across: '@word' } }`) is narrated
as usual, then laid out again here (pure, deterministic: tests/unit/across_test.py):

  the cut    the picture cuts from the last scene into scene 1 INSIDE the last sentence — in the first word of its last
             phrase (words more than 0.2 s apart, or after a comma), else of its last third of words; or in the word the
             file names (`across: '@word'`). The cut falls inside the word, on a whole frame, so the voice runs through the
             wrap: no pause on the seam (where the music would sit ducked under nothing) and the same caption either side.
             The speech from that word on is the overhang, at most MAX_OVER seconds (later words are taken until it fits)
  the room   scene 1 opens with the overhang: its first word comes at least GAP seconds after the overhang ends, so
             silence is inserted at the head of the audio (every word moves by it) when scene 1's own lead is too short
  the wrap   the last scene ends at the cut, rounded to a whole frame (the loop's length is a whole number of frames);
             its words past that end stay in the manifest at their times on the timeline (> the video's length) and the
             manifest says `loop: { across: <overhang s>, … }`: the bounce renders past the end and folds that tail onto
             the head (audio.js), the captions and the word anchors wrap with it (engine.js), `reely loopqa` checks the room.
             A word that starts after the cut is heard in scene 1's head: a block of the last scene cannot be anchored on it
"""
import math
import re

MAX_OVER = 2.5  # seconds of speech at most after the wrap (the loop bounce folds 4 s; the rest rings out)
GAP = 0.4  # seconds between the overhang's last word and scene 1's first
PHRASE_GAP = 0.2  # words further apart than this are two phrases
FPS = 24
GRID = 0.125  # the loop's length is a whole number of frames written in milliseconds: 3 frames at 24 fps


class AcrossError(ValueError):
    """The layout cannot be made (the message says why and what to change)."""


def key(w):
    return re.sub(r"[^\w]", "", str(w).lower())


def ask_of(spec):
    """The file's `loop.narration` → None (not across) or { at: '@word' | None }; anything else raises."""
    if spec is None or spec is False:
        return None
    if spec == "across":
        return {"at": None}
    if isinstance(spec, dict) and set(spec) <= {"across"} and isinstance(spec.get("across"), str):
        at = spec["across"].strip()
        if at == "auto":
            return {"at": None}
        if not at.startswith("@") or not key(at[1:]):
            raise AcrossError(f"loop.narration: {{ across: '@word' }} names the first word heard after the wrap — got {spec['across']!r}")
        return {"at": at}
    raise AcrossError(f"loop.narration: 'across' or {{ across: '@word' }} — got {spec!r}")


def split_index(words, at=None, max_over=MAX_OVER):
    """
    The index of the first word heard after the wrap in the last scene's words [[w, t0, t1], …] (pure): `at` ('@word',
    '@two words') names it; otherwise the start of the last phrase, else the last third of the words. The overhang is
    then shortened, a word at a time, until it lasts at most `max_over` seconds. Never 0: a word stays before the cut.
    """
    n = len(words)
    if n < 2:
        raise AcrossError("the last scene says one word: a sentence that runs across the wrap needs two or more (one before the cut, one after)")
    if at:
        want = [key(x) for x in at[1:].split() if key(x)]
        hits = [i for i in range(1, n - len(want) + 1) if [key(w[0]) for w in words[i:i + len(want)]] == want]
        if not hits:
            said = [key(w[0]) for w in words]
            raise AcrossError(f"loop.narration.across: the last scene does not say {at!r} after its first word (it says: {' '.join(said)})")
        k = hits[-1]
    else:
        breaks = [i for i in range(1, n) if words[i][1] - words[i - 1][2] >= PHRASE_GAP or re.search(r"[,;:—–]$", str(words[i - 1][0]))]
        k = breaks[-1] if breaks else n - max(1, round(n / 3))
    k = max(1, min(k, n - 1))
    if not at:
        while k < n - 1 and words[-1][2] - cut_at(words, k) > max_over:
            k += 1
    return k


def cut_at(words, k):
    """Where the overhang starts, for its length: word k's start."""
    return words[k][1]


def cut_in(words, k, grid=GRID):
    """
    The picture's cut: a time on the `grid` (whole frames that are whole milliseconds) INSIDE a word from word k on — the
    nearest to the word's middle — so the voice runs through the wrap (no pause on the seam: the duck holds the music
    down, the caption chip stays the same) → (time, index of the word it falls in); None when no word is long enough.
    """
    for j in range(k, len(words)):
        a, b = words[j][1], words[j][2]
        lo, hi = math.ceil((a + 0.03) / grid - 1e-9), math.floor((b - 0.03) / grid + 1e-9)
        if lo <= hi:
            mid = (a + b) / 2 / grid
            n = min(range(lo, hi + 1), key=lambda m: (abs(m - mid), m))
            return round(n * grid, 3), j
    return None


def layout(scenes, at=None, gap=GAP, max_over=MAX_OVER, min_scene=1.5, fps=FPS):
    """
    scenes: [{ duration, words: [[w, t0, t1]] (the video's timeline), phones?, … }] as `reely narrate` laid them out
    → (scenes laid out across the wrap, { across, delta, cut, at, gap, duration }). Pure; the input is not changed.
      delta   seconds of silence inserted at the head of the audio (every word and phone moves by it)
      across  seconds of speech after the wrap (the last word's end − the video's length)
    """
    if len(scenes) < 2:
        raise AcrossError("a loop of one scene has no cut to run the narration across — give it a second scene")
    last = scenes[-1]
    ws = list(last.get("words") or [])
    k = split_index(ws, at, max_over)
    over = ws[-1][2] - cut_at(ws, k)
    if over > max_over + 1e-9:
        raise AcrossError(f"the speech after the cut lasts {over:.2f} s — at most {max_over:g} s runs across the wrap: name a later word (loop: {{ narration: {{ across: '@…' }} }})")
    first = scenes[0].get("words") or []
    if not first:
        raise AcrossError("scene 1 has no words to come after the wrapped sentence")
    delta = round(max(0.0, over + gap - first[0][1]), 3)
    out = []
    for i, sc in enumerate(scenes):
        sc = dict(sc)
        sc["words"] = [[w[0], round(w[1] + delta, 3), round(w[2] + delta, 3)] for w in sc.get("words") or []]
        if sc.get("phones"):
            sc["phones"] = [[p[0], round(p[1] + delta, 3), round(p[2] + delta, 3)] for p in sc["phones"]]
        out.append(sc)
    out[0]["duration"] = round(out[0]["duration"] + delta, 3)
    start_last = sum(sc["duration"] for sc in out[:-1])
    got = cut_in(out[-1]["words"], k)
    if got is None:
        raise AcrossError("no word of the last sentence's tail is long enough to cut inside (an eighth of a second) — name another word (loop: { narration: { across: '@…' } })")
    D, k = got
    dur = round(D - start_last, 3)
    if dur < min_scene:
        raise AcrossError(f"the last scene would last {dur:.2f} s up to the cut — at least {min_scene:g} s: name a later word (loop: {{ narration: {{ across: '@…' }} }}) or give the scene more to say")
    out[-1]["duration"] = dur
    D = round(start_last + dur, 3)
    over = round(out[-1]["words"][-1][2] - D, 3)
    room = round(out[0]["words"][0][1] - over, 3)
    return out, {"across": over, "delta": delta, "cut": D, "at": out[-1]["words"][k][0], "word": k, "gap": room, "duration": D}


def wrapped(words, D):
    """The words heard after the wrap, at their time in the loop's head: [[w, t0 − D, t1 − D]] for t0 ≥ D (pure)."""
    return [[w[0], round(w[1] - D, 3), round(w[2] - D, 3)] for w in words if w[1] >= D - 1e-9]
