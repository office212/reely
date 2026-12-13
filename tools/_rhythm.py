"""
_rhythm.py — the director's arc as scene lengths, for the Python scaffolds (`reely concepts --scaffold`, `reely series
episode`). director.js gives every beat a `hold`: its share of the talking (1 = an average scene). The hook and the turn
are short beats, the mechanism and the payoff hold longest — so a scaffold's scenes are never all one length (the judge's
taste measure: the lengths' coefficient of variation, all of its credit from 0.15) and never only grow or only shrink.

    roles(n)            the beat ids of director.js `arc(n)`, in order (tests/unit/rhythm_test.py checks them against node)
    holds(n)            each beat's hold
    words(n, per=15)    a word budget per scene, `per` words for an average one
    spoken(n, seconds)  the budgets that fill `seconds` when the neural voice speaks them (WPM: Kokoro's measured pace)
    durations(n, mean)  //@durations for a scaffold without narration: seconds per scene, `mean` on average (0.25 s steps)
    cv(lengths)         the coefficient of variation (the judge's rhythm_part)
Pure.
"""

# director.js ARC / MORE: the beat → its hold (keep in step: the unit test reads director.js)
HOLD = {"hook": 0.6, "curiosity": 1.0, "explain-setup": 0.9, "explain-mechanism": 1.35, "explain-proof": 1.1,
        "explain-consequence": 0.85, "turn": 0.55, "reframe": 1.05, "payoff": 1.4, "closer": 0.65,
        "explain-example": 1.15, "explain-detail": 0.8}
RUNS = [[], ["mechanism"], ["setup", "mechanism"], ["setup", "mechanism", "consequence"], ["setup", "mechanism", "proof", "consequence"],
        ["setup", "mechanism", "example", "proof", "consequence"], ["setup", "mechanism", "example", "proof", "detail", "consequence"]]


def roles(n):
    """director.js arc(n) → [beat id] (a second `detail` is `explain-detail-2`, …)."""
    n = max(1, int(n))
    opening = ["hook", "curiosity"] if n >= 6 else ["hook"]
    closing = (["turn", "reframe", "payoff", "closer"] if n >= 9 else ["turn", "payoff", "closer"] if n >= 5
               else ["payoff", "closer"] if n == 4 else ["closer"] if n >= 2 else [])
    k = max(0, n - len(opening) - len(closing))
    run = list(RUNS[min(k, len(RUNS) - 1)])
    while len(run) < k:
        run.insert(len(run) - 1, "detail")
    middle, details = [], 0
    for name in run:
        rid = "explain-" + name
        if name == "detail":
            details += 1
            if details > 1:
                rid += f"-{details}"
        middle.append(rid)
    return opening + middle + closing


def holds(n):
    return [HOLD.get(r, HOLD.get(r.rsplit("-", 1)[0], 1.0)) for r in roles(n)]


def words(n, per=15):
    """A word budget per scene: `per` words for an average beat, ≥ 4."""
    h = holds(n)
    m = sum(h) / len(h)
    return [max(4, round(per * x / m)) for x in h]


# words a minute: the neural voice (`reely narrate --engine kokoro`, measured on the delivered videos' manifests between
# each scene's first and last word: 178 story · 204–225 af_heart / am_michael · 253 hype) and the espeak-ng draft voice
WPM = {"kokoro": 210, "espeak": 155}
LEAD_TAIL = 1.35  # the default lead (0.9 s) and tail (0.45 s) a narrated scene adds around its sentence


def spoken(n, seconds=80.0, voice="kokoro"):
    """Word budgets (the arc's holds) that fill `seconds` with `voice` speaking: 15 words a scene filled only ~65 s with
    the neural voice — a scaffolded Short came in under its 70 s."""
    talk = max(1.0 * n, seconds - n * LEAD_TAIL)
    return words(n, per=talk * WPM[voice] / 60.0 / max(1, n))


def durations(n, mean=4.0, floor=2.5):
    """Seconds per scene (0.25 s steps, at least `floor`) that average `mean`."""
    h = holds(n)
    m = sum(h) / len(h)
    return [max(floor, round(mean * x / m * 4) / 4) for x in h]


def cv(lengths):
    n = len(lengths)
    if not n:
        return 0.0
    mean = sum(lengths) / n
    return (sum((d - mean) ** 2 for d in lengths) / n) ** 0.5 / mean if mean > 0 else 0.0
