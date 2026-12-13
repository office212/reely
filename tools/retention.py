"""
retention.py — the predicted-retention curve of `reely judge`: what share of the viewers who start the video is still
watching at each second, from what the judge measured. A HEURISTIC, not a forecast: no viewer data went into it. Its
constants are round numbers chosen so a typical short loses most of its viewers in the first seconds and a few percent
a second after — the shape every retention graph of the platforms shows — and so each measured weakness costs viewers
where it happens. Use it to compare two versions of one video (which scene bleeds viewers, did the edit help), never as
a number of views.

THE MODEL — per second s of the video, a hazard h(s) (the share of the remaining viewers who leave during it):

    h(s) = ( BASE                                      a constant drift away (0.8 % a second)
           + hook(s)                                   the swipe-away of the opening: over the first HOOK_SECONDS s,
                                                       HOOK_MIN … HOOK_MIN + HOOK_SPAN in all, by the hook's weakness
           + STILL · still(s)                          nothing directed moves: 1 − ramp(motion, 0.15, 1.5) levels a frame
           + SILENT · silent(s)                        the voice is silent outside a cut (share of the second)
           + LONG · max(0, since the last cut − 6 s)   a shot that outstays its welcome (at most LONG_MAX)
           ) × (1.2 − 0.4 · tension(s))                the designed tension holds viewers (0.5 when there is no curve)

    R(0) = 1,  R(s + 1) = R(s) · (1 − h(s))

The hook's strength (0…1) is half the share of its checks that passed (frame 0 a picture, change, no still run, a
title, the first word) and half its opening motion (ramp(mean change, 0.5, 3.0)).

    model(D, starts, motion, hook, gaps, tension) → {t, r, hazard, drivers, at3, half, end, avg, causes, ...}
                                                   (causes: each part's hazard summed over the video — what costs the most)
                                                   (motion: the directed motion measured in each second, None where unknown)
    plot(path, rep, starts, title)                 → out/<name>/retention.latest.png
"""

BASE = 0.008
HOOK_SECONDS = 3.0
HOOK_MIN, HOOK_SPAN = 0.06, 0.10
STILL = 0.025
SILENT = 0.03
LONG, LONG_AFTER, LONG_MAX = 0.004, 6.0, 0.02
FORMAT = "reely-retention/1"
ABOUT = ("a heuristic model of the share of viewers still watching at each second, from the judge's measures (hook, "
         "motion, dead air, cut rhythm, tension) — not trained on viewer data: compare versions of one video with it, never read it as views")


def ramp(v, lo, hi):
    return 0.0 if v <= lo else 1.0 if v >= hi else (v - lo) / (hi - lo)


def per_second(values, D):
    """[(t, value)] samples → the mean value in each second [s, s + 1) of a D-second video (None where nothing was measured)."""
    n = max(1, int(-(-D // 1)))
    acc = [[0.0, 0] for _ in range(n)]
    for t, v in values:
        k = int(t)
        if 0 <= k < n and v is not None:
            acc[k][0] += v
            acc[k][1] += 1
    return [a / c if c else None for a, c in acc]


def hook_strength(passed, total, opening):
    """The hook's checks (passed of total) and its opening motion (mean diff a frame) → 0…1."""
    share = passed / total if total else 1.0
    return 0.5 * share + 0.5 * ramp(opening, 0.5, 3.0)


def model(D, starts, motion, hook, gaps=(), tension=None):
    """
    The retention curve of a D-second video. `starts`: the scenes' starts and the end; `motion`: the mean directed motion
    per second (None where unknown: treated as moving); `hook`: 0…1; `gaps`: [(from, to)] silences in the voice outside
    a cut; `tension`: the designed tension per second (None: 0.5). → the report (see the module's docstring).
    """
    n = max(1, int(-(-D // 1)))
    cuts = list(starts[:-1]) or [0.0]
    r, out_r, hazard, drivers = 1.0, [1.0], [], []
    for s in range(n):
        width = min(1.0, D - s)
        parts = {"drift": BASE}
        if s < HOOK_SECONDS:
            parts["hook"] = (HOOK_MIN + HOOK_SPAN * (1 - hook)) / HOOK_SECONDS
        m = motion[s] if s < len(motion) else None
        if m is not None:
            parts["still"] = STILL * (1 - ramp(m, 0.15, 1.5))
        silent = sum(max(0.0, min(s + 1, b) - max(s, a)) for a, b in gaps or ())
        if silent > 0:
            parts["silence"] = SILENT * min(1.0, silent)
        since = s + 0.5 - max(c for c in cuts if c <= s + 0.5 + 1e-9) if any(c <= s + 0.5 for c in cuts) else 0.0
        if since > LONG_AFTER:
            parts["long shot"] = min(LONG_MAX, LONG * (since - LONG_AFTER))
        k = tension[s] if tension and s < len(tension) and tension[s] is not None else 0.5
        mult = 1.2 - 0.4 * k
        h = min(0.95, sum(parts.values()) * mult) * width
        hazard.append(round(h, 5))
        main = max((v, name) for name, v in parts.items() if name != "drift") if len(parts) > 1 else (0.0, "drift")
        drivers.append({"t": s, "hazard": round(h, 5), "why": main[1], "parts": {k2: round(v * mult * width, 5) for k2, v in parts.items()}})
        r *= 1 - h
        out_r.append(round(r, 5))
    ts = list(range(n)) + [round(D, 3)]
    avg = sum((out_r[k] + out_r[k + 1]) / 2 * (ts[k + 1] - ts[k]) for k in range(n)) / D if D > 0 else 1.0

    def at(t):
        t = max(0.0, min(D, t))
        k = min(n - 1, int(t))
        span = ts[k + 1] - ts[k] or 1.0
        return out_r[k] + (out_r[k + 1] - out_r[k]) * (t - ts[k]) / span
    causes = {}
    for d in drivers:
        for k2, v in d["parts"].items():
            causes[k2] = causes.get(k2, 0.0) + v
    worst = sorted((d for d in drivers if d["why"] not in ("drift", "hook")), key=lambda d: -d["hazard"])[:3]
    return {"format": FORMAT, "about": ABOUT, "t": ts, "r": out_r, "hazard": hazard, "hook": round(hook, 3),
            "at3": round(at(3.0), 3), "half": round(at(D / 2), 3), "end": round(out_r[-1], 3), "avg": round(avg, 3),
            "drops": [{"t": d["t"], "why": d["why"], "hazard": d["hazard"]} for d in worst],
            "motion": [None if m is None else round(m, 3) for m in motion[:n]],
            "causes": {k2: round(v, 4) for k2, v in sorted(causes.items(), key=lambda kv: -kv[1])}}


def summary(rep):
    """One line: the curve at 3 s, half way, the end, and the average share watched."""
    line = (f"predicted retention (a heuristic): {rep['at3'] * 100:.0f} % at 3 s, {rep['half'] * 100:.0f} % half way, {rep['end'] * 100:.0f} % at the end · "
            f"the average viewer watches {rep['avg'] * 100:.0f} %")
    if rep.get("causes"):
        line += " · lost to: " + ", ".join(f"{k} {v:.2f}" for k, v in rep["causes"].items())
    if rep.get("drops"):
        line += " · steepest: " + ", ".join(f"{d['t']} s ({d['why']})" for d in rep["drops"])
    return line


def plot(path, rep, starts, title):
    """The curve over the video, scenes marked, the steepest seconds shaded."""
    from PIL import Image, ImageDraw, ImageFont
    W, Hh, L, R, T, B = 1400, 590, 80, 30, 90, 70
    im = Image.new("RGB", (W, Hh), "#14161f")
    d = ImageDraw.Draw(im)
    try:
        font = ImageFont.load_default(size=18)
    except TypeError:  # Pillow < 10.1
        font = ImageFont.load_default()
    D = rep["t"][-1] or 1.0
    X = lambda t: L + (W - L - R) * t / D  # noqa: E731
    Y = lambda v: T + (Hh - T - B) * (1 - v)  # noqa: E731
    for dr in rep.get("drops") or []:
        d.rectangle([X(dr["t"]), T, X(min(D, dr["t"] + 1)), Hh - B], fill="#3a1f26")
    for v in (0, 0.25, 0.5, 0.75, 1):
        d.line([L, Y(v), W - R, Y(v)], fill="#2a2d3a")
        d.text((L - 54, Y(v) - 9), f"{v * 100:.0f} %", fill="#8a8fa3", font=font)
    for i, s in enumerate(starts[:-1]):
        d.line([X(s), T, X(s), Hh - B], fill="#3b3f52")
        d.text((X(s) + 4, Hh - B + 8), f"S{i + 1}", fill="#8a8fa3", font=font)
    d.text((L, Hh - 30), f"0 … {D:.1f} s", fill="#8a8fa3", font=font)
    d.line([(X(t), Y(v)) for t, v in zip(rep["t"], rep["r"])], fill="#ffd84d", width=5)
    d.text((L, 16), title, fill="#f4f4f4", font=font)
    d.text((L, 48), f"{rep['at3'] * 100:.0f} % at 3 s · {rep['half'] * 100:.0f} % half way · {rep['end'] * 100:.0f} % at the end · "
                    f"average {rep['avg'] * 100:.0f} % · a heuristic model, not viewer data", fill="#c9ccd8", font=font)
    im.save(path)
    return path
