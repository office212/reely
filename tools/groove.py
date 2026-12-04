"""
groove.py — the narration grooves to the beat grid (`reely narrate … --groove beat|half`, or the scene file's
`voicescore: { groove: 'beat' }`; modules/voicescore.js is the other half: the score that listens to the voice).

A phrase is a run of words the voice says without a breath (a chunk the voice spoke, or, in a finished recording, words
closer than PHRASE_GAP). Every phrase is placed on its own, in order:

  stressed onsets   the onset of every stressed word: a content word (not a FUNCTION word, 3+ letters) whose peak level
                    is at least STRESS × the median content word's of the phrase; the onset is the steepest rise of the
                    level near the word's start (the vowel's attack — where a listener hears the word land)
  place             a start inside [lo, hi] (the silence before the phrase: never closer than MIN_GAP to the phrase
                    before it — words never overlap) and a time-stretch factor within 1 ± MAX_STRETCH (0.94…1.06) that
                    put the most stressed onsets within TOL (40 ms) of a grid line; ties go to less stretch, then to
                    less movement
  stretch           WSOLA (waveform-similarity overlap-add) in numpy: the duration changes, the pitch does not

The manifest's word timings move with their phrase (and scale with its stretch), so anchors and captions follow.
`fraction()` is the measure `reely narrate` prints: the share of stressed onsets within TOL of a grid line.
Every function here is pure (tests/unit/groove_test.py).
"""
import bisect
import re

TOL = 0.04  # a stressed onset within 40 ms of a line is on the beat
MAX_STRETCH = 0.06  # ±6 %: speech stretched further starts to sound processed
MIN_GAP = 0.08  # the shortest silence left between two phrases
PHRASE_GAP = 0.15  # in a finished recording, words further apart than this are two phrases
STRESS = 0.6
FUNCTION = set("""a an the and or but nor so yet for of to in on at by with from as is are was were be been being am do does did
has have had it its it's this that these those there their they them he she his her him we our us you your i me my mine
not no if then than into onto over under up out off about just very can could will would shall should may might must
which who whom whose what when where why how all any some each every such own same too also only""".split())

_norm = lambda w: re.sub(r"[^\w']", "", str(w).lower())  # noqa: E731


def content(word):
    """A word that can carry the sentence's stress: not a function word, three letters or more."""
    n = _norm(word)
    return len(n.replace("'", "")) >= 3 and n not in FUNCTION


def stressed_onsets(words, amp, hop):
    """
    The stressed onsets of a phrase: `words` [[w, t0, t1], …] in seconds on the clock of `amp` (a level per `hop` s, amp[0]
    at 0 — tools/_voice.measure). → sorted onset times on the same clock. Without a level (amp empty) every content
    word's start counts.
    """
    cands = [(w, t0, t1) for w, t0, t1 in words if content(w)]
    if not cands:
        return []
    if not amp:
        return sorted(round(t0, 4) for _, t0, _ in cands)
    n = len(amp)
    sm = [(amp[max(0, k - 1)] + 2 * amp[k] + amp[min(n - 1, k + 1)]) / 4 for k in range(n)]
    idx = lambda t: min(n - 1, max(0, int(round(t / hop))))  # noqa: E731
    peaks = [max(sm[idx(t0):idx(t1) + 1] or [0]) for _, t0, t1 in cands]
    ref = sorted(peaks)[len(peaks) // 2]
    out = []
    for (w, t0, t1), p in zip(cands, peaks):
        if p <= 0 or p < STRESS * ref:
            continue
        a, b = idx(t0 - 0.04), idx(t0 + 0.5 * max(0.02, t1 - t0))
        best, at = -1e9, t0
        for k in range(max(1, a), max(a + 1, b) + 1):
            if k >= n:
                break
            rise = sm[k] - sm[k - 1] + 0.5 * (sm[min(n - 1, k + 1)] - sm[k - 1])
            if rise > best:
                best, at = rise, k * hop
        out.append(round(at, 4))
    return sorted(out)


def nearest(lines, t):
    """The distance from t to the nearest line (lines sorted)."""
    i = bisect.bisect_left(lines, t)
    return min(abs(t - lines[j]) for j in (i - 1, i) if 0 <= j < len(lines)) if lines else float("inf")


def fraction(onsets, lines, tol=TOL):
    """The share of onsets (absolute seconds) within tol of a line — None without onsets."""
    if not onsets:
        return None
    return sum(nearest(lines, t) <= tol + 1e-9 for t in onsets) / len(onsets)


def place(onsets, start, lo, hi, lines, unit, stretch=MAX_STRETCH, tol=TOL):
    """
    Where one phrase goes. `onsets`: its stressed onsets in seconds from its own start at natural speed; `start`: where it
    would go without the groove; [lo, hi]: where its start may go. → (start, factor, hits): the phrase starts at `start`,
    lasts factor × its length, and its onset o lands at start + factor · o. |factor − 1| ≤ stretch (≤ MAX_STRETCH).
    """
    stretch = max(0.0, min(MAX_STRETCH, stretch))
    if hi < lo:
        hi = lo
    steps = int(round(stretch / 0.005))
    factors = [round(1 + k * 0.005, 4) for k in range(-steps, steps + 1)] or [1.0]
    clip = lambda s: min(hi, max(lo, s))  # noqa: E731
    span = max(unit, 1e-3)

    def score(s, f):
        dist = [nearest(lines, s + f * o) for o in onsets]
        hits = sum(d <= tol + 1e-9 for d in dist)
        resid = sum(min(d, tol) for d in dist) / (tol * max(1, len(dist)))
        return hits - 0.3 * abs(f - 1) / MAX_STRETCH - 0.2 * abs(s - start) / span - 0.05 * resid, hits

    best = (score(clip(start), 1.0), clip(start), 1.0)
    if not onsets or not lines:
        return best[1], 1.0, best[0][1]
    for f in factors:
        for o in onsets:
            a = bisect.bisect_left(lines, lo + f * o - tol)
            b = bisect.bisect_right(lines, hi + f * o + tol)
            for line in lines[a:b]:
                s = clip(line - f * o)
                sc = score(s, f)
                if sc[0] > best[0][0] + 1e-9:
                    best = (sc, s, f)
    return best[1], best[2], best[0][1]


def wsola(x, factor, sr, frame=0.03, search=0.006):
    """
    `x` (mono samples) time-stretched to factor × its length, the pitch unchanged: windowed frames are laid down every
    half frame; each one is taken from near where the stretch says it should come from, at the offset that best continues
    the frame before it (waveform similarity). factor 1 returns the samples as they are. Pure (numpy).
    """
    import numpy as np
    x = np.asarray(x, dtype=np.float64)
    if abs(factor - 1) < 1e-6 or len(x) < 4:
        return x.copy()
    N = max(16, int(round(frame * sr)))
    N += N % 2
    Hs = N // 2
    Ha = Hs / factor
    tol = max(1, int(round(search * sr)))
    L = int(round(len(x) * factor))
    pad = np.concatenate([np.zeros(N + tol), x, np.zeros(2 * N + 2 * tol)])
    off = N + tol  # x[0] is pad[off]
    win = np.hanning(N)
    out = np.zeros(L + 2 * N)
    norm = np.zeros(L + 2 * N)
    frames = int(np.ceil(L / Hs)) + 1
    prev = None
    for k in range(frames):
        ideal = off + int(round(k * Ha)) - Hs
        if prev is None:
            pos = ideal
        else:
            target = pad[prev + Hs:prev + Hs + N]
            a = max(0, ideal - tol)
            region = pad[a:ideal + tol + N]
            if len(region) < N or not target.any():
                pos = ideal
            else:
                c = np.correlate(region, target, mode="valid")
                pos = a + int(np.argmax(c))
        o = k * Hs
        seg = pad[pos:pos + N]
        if len(seg) < N:
            break
        out[o:o + N] += seg * win
        norm[o:o + N] += win
        prev = pos
    y = out[Hs:Hs + L] / np.maximum(norm[Hs:Hs + L], 1e-3)
    return y


def phrases_of(timed, gap=PHRASE_GAP):
    """A finished recording's words [(w, t0, t1)] → phrases [[first index, last index]]: a breath (> gap) splits them."""
    out = []
    for i, (_, t0, _) in enumerate(timed):
        if out and t0 - timed[out[-1][1]][2] <= gap:
            out[-1][1] = i
        else:
            out.append([i, i])
    return out
