#!/usr/bin/env python3
"""
analytics.py — `reely analytics`: what viewers did with the delivered videos (views, retention), imported from a file the
platform exports, and the judge's bar reweighted by what kept them watching.

    reely analytics import stats.csv          per video: views and retention per second → videos/.analytics.json
    reely analytics show                      the videos, their retention and the bar's weights as the data moves them
    reely analytics weights [--json]          just the weights

The file (no network, nothing guessed):
  · CSV, long: a row per video and second — `video,second,retention[,views]` (retention 0…1 or a percentage);
  · CSV, wide: a row per video — `video,views,0,1,2,…` (or `r0,r1,…`): the retention at each second;
  · JSON: `[{ "video": "ice", "views": 1200, "retention": [1, 0.92, …] }, …]` (or `{ "videos": [ … ] }`; `retention`
    may be `[[second, share], …]`).
A video is named by its scene file's stem (`ice`, `ice.mp4`, `videos/ice.scene.js` and `out/ice/ice.whatsapp.mp4` are all
`ice`). An import merges into videos/.analytics.json (`reely-analytics/1`; a video imported again is replaced) and
snapshots, per video, the credit each bar measure earned in its last `reely judge` (out/<name>/judge.latest.json): the
analytics are tied to what the judge saw.

**The reweighting** (`reely judge` reads the file; `--no-analytics` ignores it). For every measure of the bar, over the
videos that have a judge snapshot in which it applies: r = Pearson's correlation between the measure's credit (0…1)
and the video's retention (the mean share of viewers still watching, the area under the curve over its length). With
n ≥ 3 such videos and a credit that varies, the measure's weight is multiplied by

    factor = clamp(1 + 0.5 · r · n / (n + 5), 0.5, 1.5)

— a measure that went with retention weighs more, one that went against it less, by at most half its weight either way,
and only as far as the number of videos supports (n / (n + 5): 3 videos move it at most ≈ 0.19, 20 videos ≈ 0.4).
A measure without data keeps its weight; nothing else about the bar changes (its thresholds, what is required, the
score to clear). The same file gives the same weights; no analytics file, the bar as written.
"""
import argparse
import csv
import io
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "analytics: import views and retention (CSV / JSON) → videos/.analytics.json; `reely judge` reweights the bar by what kept viewers watching"

FORMAT = "reely-analytics/1"
FILE = ROOT / "videos" / ".analytics.json"
MIN_VIDEOS = 3
PULL = 0.5          # the largest share of a weight the data can move it by, at full confidence
PRIOR = 5           # n / (n + PRIOR): the confidence of n videos
LO, HI = 0.5, 1.5


class AnalyticsError(Exception):
    pass


# ── reading ────────────────────────────────────────────────────────────────
def video_name(v):
    """'videos/ice.scene.js', 'ice.mp4', 'out/ice/ice.whatsapp.mp4', 'Ice' → 'ice'."""
    s = Path(str(v).strip()).name.lower()
    for suf in (".mp4", ".mov", ".webm", ".js"):
        if s.endswith(suf):
            s = s[: -len(suf)]
    s = re.sub(r"\.(scene|proxy|whatsapp|tiktok|reels|shorts|youtube|\d+mb)$", "", s)
    s = re.sub(r"\.(scene|proxy|whatsapp|tiktok|reels|shorts|youtube|\d+mb)$", "", s)
    return s


def share(x):
    """A retention value: 0…1, or a percentage (anything above 1.5) → 0…1."""
    v = float(str(x).strip().rstrip("%"))
    if not math.isfinite(v) or v < 0:
        raise ValueError(f"retention {x!r} is not a share")
    return v / 100.0 if (v > 1.5 or str(x).strip().endswith("%")) else v


def number(x):
    s = str(x).strip().replace(",", "").replace("_", "")
    if not s:
        return None
    m = re.fullmatch(r"(\d+(?:\.\d+)?)\s*([kKmM]?)", s)
    if not m:
        raise ValueError(f"views {x!r} is not a number")
    return int(round(float(m.group(1)) * {"": 1, "k": 1e3, "m": 1e6}[m.group(2).lower()]))


VIDEO_COLS = ("video", "name", "scene", "file", "title", "id")
SECOND_COLS = ("second", "seconds", "t", "time", "sec")
RET_COLS = ("retention", "audience", "watching", "share", "audience_retention", "retained")


def pick(cols, names):
    low = {c.strip().lower(): c for c in cols}
    return next((low[n] for n in names if n in low), None)


def curve_of(points):
    """[(second, share)] → shares at whole seconds 0…N (sorted; a missing second is the straight line between)."""
    pts = sorted((float(s), float(v)) for s, v in points)
    if not pts:
        return []
    end = int(math.floor(pts[-1][0] + 1e-9))
    out, j = [], 0
    for t in range(end + 1):
        while j < len(pts) - 1 and pts[j + 1][0] <= t:
            j += 1
        a = pts[j]
        b = pts[j + 1] if j + 1 < len(pts) else a
        out.append(a[1] if b[0] == a[0] or t <= a[0] else a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]))
    return [round(min(1.0, max(0.0, v)), 4) for v in out]


def parse_rows(text, name="file"):
    """The text of an export → {video: {"views", "retention": [share per second]}}. AnalyticsError with one line on a bad file."""
    t = text.lstrip("﻿").strip()
    if not t:
        raise AnalyticsError(f"{name} is empty")
    out = {}
    try:
        if t[0] in "[{":
            data = json.loads(t)
            rows = data.get("videos") if isinstance(data, dict) else data
            if not isinstance(rows, list):
                raise AnalyticsError(f"{name}: a JSON export is a list of {{ video, views, retention }} (or {{ \"videos\": [ … ] }})")
            for i, r in enumerate(rows):
                if not isinstance(r, dict):
                    raise AnalyticsError(f"{name}: entry {i + 1} is not an object")
                v = next((r[k] for k in VIDEO_COLS if r.get(k)), None)
                if not v:
                    raise AnalyticsError(f"{name}: entry {i + 1} names no video (a `video` key)")
                ret = r.get("retention") or []
                pts = [(p[0], share(p[1])) for p in ret] if ret and isinstance(ret[0], (list, tuple)) else [(s, share(x)) for s, x in enumerate(ret)]
                out[video_name(v)] = {"views": number(r["views"]) if r.get("views") is not None else None, "retention": curve_of(pts)}
            return out
        rd = list(csv.reader(io.StringIO(t)))
        head, body = [c.strip() for c in rd[0]], [r for r in rd[1:] if any(c.strip() for c in r)]
        vc, sc, rc, wc = pick(head, VIDEO_COLS), pick(head, SECOND_COLS), pick(head, RET_COLS), pick(head, ("views", "plays", "impressions"))
        if not vc:
            raise AnalyticsError(f"{name}: no video column (one of: {', '.join(VIDEO_COLS)})")
        col = {c: i for i, c in enumerate(head)}
        if sc and rc:  # long: a row per video and second
            pts = {}
            for r in body:
                v = video_name(r[col[vc]])
                pts.setdefault(v, []).append((float(r[col[sc]]), share(r[col[rc]])))
                if wc and r[col[wc]].strip():
                    out.setdefault(v, {})["views"] = number(r[col[wc]])
            for v, p in pts.items():
                out.setdefault(v, {}).setdefault("views", None)
                out[v]["retention"] = curve_of(p)
            return out
        secs = [(c, float(re.sub(r"^[rs]", "", c.strip().lower()))) for c in head if re.fullmatch(r"[rRsS]?\d+(\.\d+)?", c.strip())]
        if not secs:
            raise AnalyticsError(f"{name}: a CSV export is long (video, second, retention) or wide (video, views, 0, 1, 2, … — the retention at each second)")
        for r in body:
            pts = [(s, share(r[col[c]])) for c, s in secs if col[c] < len(r) and r[col[c]].strip()]
            out[video_name(r[col[vc]])] = {"views": number(r[col[wc]]) if wc and r[col[wc]].strip() else None, "retention": curve_of(pts)}
        return out
    except (ValueError, IndexError, KeyError) as e:
        raise AnalyticsError(f"{name}: {e}")


def summary(ret):
    """A retention curve → {"mean", "hold3", "end"}: the area under it over its length, the share at 3 s, at the end."""
    if not ret:
        return {"mean": None, "hold3": None, "end": None}
    area = sum((ret[i] + ret[i + 1]) / 2 for i in range(len(ret) - 1)) / (len(ret) - 1) if len(ret) > 1 else ret[0]
    return {"mean": round(area, 4), "hold3": ret[min(3, len(ret) - 1)], "end": ret[-1]}


def judge_snapshot(name, out_root=None):
    """The credit each measure earned in the video's last `reely judge` → {"score", "measures": {id: credit}} or None."""
    p = Path(out_root or ROOT / "out") / name / "judge.latest.json"
    try:
        rep = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    ms = {}
    for m in rep.get("measures") or []:
        if m.get("pass") is None:
            continue
        c = m.get("credit")
        ms[m["id"]] = round(float(c), 4) if c is not None else (1.0 if m["pass"] else 0.0)
    return {"score": rep.get("score"), "page": rep.get("page"), "measures": ms}


# ── the store ──────────────────────────────────────────────────────────────
def load(path=None):
    """videos/.analytics.json → dict, or None when there is none. AnalyticsError on a broken one."""
    p = Path(path or FILE)
    if not p.is_file():
        return None
    try:
        data = json.loads(p.read_text(encoding="utf-8"))
    except ValueError as e:
        raise AnalyticsError(f"{p} is not JSON ({e})")
    if data.get("format") != FORMAT or not isinstance(data.get("videos"), dict):
        raise AnalyticsError(f"{p}: not a {FORMAT} file")
    return data


def merge(data, rows, source, out_root=None):
    """Import `rows` (parse_rows) into `data` (or a new store) → the store. Pure apart from reading the judge reports."""
    data = data or {"format": FORMAT, "videos": {}, "sources": []}
    for v in sorted(rows):
        r = rows[v]
        entry = {"views": r.get("views"), "retention": r.get("retention") or [], **summary(r.get("retention") or [])}
        snap = judge_snapshot(v, out_root)
        if snap:
            entry["judge"] = snap
        data["videos"][v] = entry
    if source not in data["sources"]:
        data["sources"].append(source)
    data["videos"] = dict(sorted(data["videos"].items()))
    return data


def save(data, path=None):
    p = Path(path or FILE)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    return p


# ── the weights ────────────────────────────────────────────────────────────
def pearson(a, b):
    n = len(a)
    if n < 2:
        return None
    ma, mb = sum(a) / n, sum(b) / n
    va, vb = sum((x - ma) ** 2 for x in a), sum((y - mb) ** 2 for y in b)
    if va <= 1e-12 or vb <= 1e-12:
        return None
    return sum((x - ma) * (y - mb) for x, y in zip(a, b)) / math.sqrt(va * vb)


def factor(r, n):
    """The weight multiplier of a correlation r over n videos (see the module's doc)."""
    return max(LO, min(HI, 1.0 + PULL * r * n / (n + PRIOR)))


def weights(data, measures):
    """{measure id: {"r", "n", "factor"}} for every measure id in `measures` (a factor of 1 and r None without enough data)."""
    out = {}
    vids = [v for v in (data or {}).get("videos", {}).values() if v.get("mean") is not None and isinstance(v.get("judge"), dict)]
    for mid in measures:
        pairs = [(v["judge"]["measures"][mid], v["mean"]) for v in vids if mid in v["judge"]["measures"]]
        r = pearson([p[0] for p in pairs], [p[1] for p in pairs]) if len(pairs) >= MIN_VIDEOS else None
        out[mid] = {"r": None if r is None else round(r, 4), "n": len(pairs), "factor": 1.0 if r is None else round(factor(r, len(pairs)), 4)}
    return out


def reweight(bar, data):
    """
    The bar with each measure's weight multiplied by its factor → (new bar, report). The report is None when the data
    moves nothing (no analytics, or no measure with enough videos): then the bar is returned as it is.
    """
    if not data:
        return bar, None
    w = weights(data, list(bar["measures"]))
    moved = {k: v for k, v in w.items() if v["factor"] != 1.0}
    if not moved:
        return bar, {"videos": len(data.get("videos", {})), "moved": {}, "note": f"fewer than {MIN_VIDEOS} judged videos per measure, or no variation: the bar as written"}
    nb = dict(bar, measures={k: dict(m) for k, m in bar["measures"].items()})
    rep = {}
    for k, v in moved.items():
        before = nb["measures"][k].get("weight", 0)
        nb["measures"][k]["weight"] = round(before * v["factor"], 2)
        rep[k] = {"r": v["r"], "n": v["n"], "factor": v["factor"], "from": before, "to": nb["measures"][k]["weight"]}
    return nb, {"videos": len(data.get("videos", {})), "moved": rep}


# ── the command ────────────────────────────────────────────────────────────
def show(data, bar, say=print):
    vids = data.get("videos", {})
    say(f"analytics · {len(vids)} video(s) · from {', '.join(data.get('sources') or []) or '—'}")
    say(f"  {'video':<22} {'views':>9}  {'retention':>9}  {'at 3 s':>6}  {'end':>5}  judge")
    for k, v in vids.items():
        j = v.get("judge")
        say(f"  {k:<22} {v.get('views') if v.get('views') is not None else '—':>9}  {v['mean'] * 100 if v.get('mean') is not None else 0:>8.0f}%  "
            f"{(v.get('hold3') or 0) * 100:>5.0f}%  {(v.get('end') or 0) * 100:>4.0f}%  {('score ' + format(j['score'], '.0f')) if j and j.get('score') is not None else 'not judged'}")
    w = weights(data, list(bar["measures"]))
    say("  the bar's weights, as retention moves them (`reely judge` uses these; --no-analytics: the bar as written):")
    for k, v in w.items():
        base = bar["measures"][k].get("weight", 0)
        r = "  r —   " if v["r"] is None else f"  r {v['r']:+.2f}"
        say(f"    {k:<10} {base:>5g} → {base * v['factor']:>6.2f}  ×{v['factor']:.2f}{r}  over {v['n']} video(s)")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely analytics", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("import", help="read an export (CSV or JSON) into videos/.analytics.json")
    p.add_argument("file")
    p.add_argument("--into", help=f"the store (default {FILE.relative_to(ROOT)})")
    p.add_argument("--replace", action="store_true", help="start the store afresh instead of merging")
    for name in ("show", "weights"):
        p = sub.add_parser(name)
        p.add_argument("--into", help="the store")
        p.add_argument("--bar", help="the bar (default judge.bar.json)")
        p.add_argument("--json", action="store_true")
    a = ap.parse_args(argv)
    from tools import judge
    try:
        if a.cmd == "import":
            src = Path(a.file)
            if not src.is_file():
                raise AnalyticsError(f"no such file {src}")
            rows = parse_rows(src.read_text(encoding="utf-8", errors="replace"), src.name)
            data = merge(None if a.replace else load(a.into), rows, src.name)
            p = save(data, a.into)
            judged = sum(1 for v in rows if isinstance(data["videos"][v].get("judge"), dict))
            print(f"✓ {len(rows)} video(s) from {src.name} → {p.relative_to(ROOT) if p.resolve().is_relative_to(ROOT) else p} "
                  f"({judged} with a judge report to weigh against; {len(data['videos'])} in all)")
            for v in sorted(rows):
                e = data["videos"][v]
                print(f"  {v:<22} views {e['views'] if e['views'] is not None else '—'} · retention {e['mean'] * 100 if e['mean'] is not None else 0:.0f}%"
                      + ("" if e.get("judge") else f" · no out/{v}/judge.latest.json (`reely judge` it, then import again)"))
            return 0
        data = load(a.into)
        if not data:
            raise AnalyticsError("no analytics yet — `reely analytics import <file.csv|json>`")
        bar = judge.load_bar(a.bar)
        if a.json:
            print(json.dumps(weights(data, list(bar["measures"])) if a.cmd == "weights" else data, indent=1))
        elif a.cmd == "weights":
            for k, v in weights(data, list(bar["measures"])).items():
                print(f"  {k:<10} ×{v['factor']:.2f}  r {'—' if v['r'] is None else format(v['r'], '+.2f')}  n {v['n']}")
        else:
            show(data, bar)
        return 0
    except (AnalyticsError, judge.JudgeError) as e:
        print(f"reely analytics: {e}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
