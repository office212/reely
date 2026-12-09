#!/usr/bin/env python3
"""
tools/density.py — is a scene sparse, is it dead? (`reely check`'s density warnings)

A block-built scene should be dense and alive. Two measures on what `reely check` already samples, each a warning with
a one-line fix — never an error:

  sparse   the scene's figures and labels, on its fullest sampled frame, cover less than SPARSE of the place its blocks
           were given (the union of the blocks' boxes: the stage, or their slots). A lone 300 px icon in an 840 × 790
           stage covers 14 %.
  dead     nothing directed moves for more than DEAD_SECONDS: the encoding-cost estimate's sampled runs (the texture
           held still) stay under DEAD_MAD levels a frame — the judge's own threshold for a dead stretch.

A hand-drawn scene (no block) is not judged: its draw() marks only what it chooses to.
"""
SPARSE = 0.22  # the share of the blocks' place their figures and labels must cover
DEAD_MAD = 0.15  # mean absolute difference of adjacent frames under which nothing is moving (judge.bar.json's motion floor)
DEAD_SECONDS = 2.0
CELL = 10  # px of the coverage raster


def _cells(box, cell=CELL):
    x0, y0 = int(box["x"] // cell), int(box["y"] // cell)
    x1, y1 = int(-(-(box["x"] + box["w"]) // cell)), int(-(-(box["y"] + box["h"]) // cell))
    return {(x, y) for x in range(x0, x1) for y in range(y0, y1)}


def frame_density(items):
    """
    One frame's layout items → {"figures", "labels", "cover"} or None when the frame has no block. `cover`: the share of
    the blocks' boxes that figures and labels (title, captions, tracks and particles left out) lie on.
    """
    live = [it for it in items if it.get("w", 0) > 0 and it.get("h", 0) > 0]
    place = set()
    for it in live:
        if it.get("kind") == "block" and it.get("block") not in ("particles", "pin", "kinetic"):
            place |= _cells(it)
    if not place:
        return None
    content = [it for it in live if it.get("kind") in ("text", "figure") and not it.get("track") and it.get("layer") != "hud"]
    on = set()
    for it in content:
        on |= _cells(it)
    return {"figures": sum(1 for it in content if it["kind"] == "figure"), "labels": sum(1 for it in content if it["kind"] == "text"),
            "cover": round(len(on & place) / len(place), 3), "hero": any(it.get("block") == "figure" for it in content)}


def scene_density(frames):
    """A scene's sampled frames (each a list of layout items) → the density of its fullest one, or None (no block in any)."""
    got = [d for d in (frame_density(f) for f in frames) if d]
    return max(got, key=lambda d: (d["cover"], d["figures"] + d["labels"])) if got else None


def dead_spans(run_mads, slices, limit=DEAD_MAD, least=DEAD_SECONDS):
    """Stretches of a scene where every sampled run stays under `limit`: [(from, to)] in scene-local seconds, `least` long or more.
    Run j stands for slices[j] = (from, to)."""
    out, a = [], None
    n = min(len(run_mads), len(slices))
    for j in range(n + 1):
        still = j < n and run_mads[j] < limit
        if still and a is None:
            a = j
        if not still and a is not None:
            t0, t1 = slices[a][0], slices[j - 1][1]
            if t1 - t0 > least:
                out.append((round(t0, 2), round(t1, 2)))
            a = None
    return out


def _n(count, word):
    return f"{count} {word}{'' if count == 1 else 's'}"


def findings(layouts, cost=None, sparse=SPARSE):
    """
    layouts: {scene index (0-based): [items of a sampled frame, …]}; cost: the encoding-cost report (its scenes' `runs`), or None.
    → [{"level": "warning", "kind": "sparse" | "dead", "scene": n (from 1), "message", …}] in scene order.
    """
    out = []
    judged = set()
    for i in sorted(layouts):
        d = scene_density(layouts[i])
        if not d:
            continue
        judged.add(i + 1)
        if d["cover"] < sparse:
            out.append({"level": "warning", "kind": "sparse", "scene": i + 1, **d,
                        "message": f"scene {i + 1} · its blocks cover {d['cover'] * 100:.0f} % of their place ({_n(d['figures'], 'figure')}, {_n(d['labels'], 'label')}) — "
                                   + ("let the figure fill the stage (take `size` away: the default is two thirds of its width) or add a note, a badge or a second block"
                                      if d.get("hero") else "give its items an `object` or a note, or add a second block beside it (`slot`)")})
    for sc in (cost or {}).get("scenes", []) if isinstance(cost, dict) else []:
        runs = sc.get("runs") or []
        if sc.get("scene") not in judged or not runs:
            continue
        for t0, t1 in dead_spans([r["mad"] for r in runs], [(r["from"], r["to"]) for r in runs]):
            out.append({"level": "warning", "kind": "dead", "scene": sc["scene"], "from": t0, "to": t1,
                        "message": f"scene {sc['scene']} · nothing moves for {t1 - t0:.1f} s (from {t0:.1f} s into the scene) — "
                                   "add camera: 'push-in' or a particles layer, or take `ambient: false` away"})
    return sorted(out, key=lambda f: (f["scene"], f["kind"] != "sparse"))
