#!/usr/bin/env python3
"""
topics.py — `reely topics`: a library of topics, ranked — what to make next.

    reely topics                               the built-in library (TOPICS below), best first
    reely topics ideas.txt --top 10            your own: one topic a line (# comments), a JSON list, or a CSV with a `topic` column
    reely topics --series kitchen              also new against the series' episodes; the scaffold becomes its next episode
    reely topics ideas.txt --scaffold bread --pick 2    write videos/bread.scene.js from topic 2's best concept (`reely concepts`)
    reely topics --json

The score (0…100) of a topic, each part 0…1 with its reason:
  novelty  40 %  1 − the largest overlap (Jaccard of content words) with a delivered video's title (videos/.ledger.json:
                 the //@title of each file) or a series episode's topic — the same question twice scores 0
  fit      30 %  the best concept `reely concepts` draws for it (seed 0, against the ledger): its fit part — how well a
                 style, a mood and an angle suit the topic's words
  hook     15 %  a question (why how what does can is …) 0.5, a number or a superlative 0.25, 3–9 words 0.25
  demand   15 %  with analytics (videos/.analytics.json): the retention of the delivered videos whose titles share words
                 with it, weighted by the words shared, against the mean of all (0.5: as good as the average; no analytics or
                 no overlap: 0.5 for every topic, so it never reorders a library on its own)
Ties keep the library's order. Deterministic: the same file, ledger and analytics give the same ranking.
"""
import argparse
import csv
import io
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "a ranked topic library: novelty against what was delivered (the ledger, a series' episodes), fit, hook and — with analytics — demand; --scaffold writes the chosen one"

FORMAT = "reely-topics/1"
WEIGHTS = {"novelty": 0.40, "fit": 0.30, "hook": 0.15, "demand": 0.15}
STOP = set("a an the of to in on at for and or but is are was were be been do does did why how what when where who which can could "
           "would should will it its this that these those you your we our they their there than then so if as by with from into "
           "make makes made get gets really just".split())
QUESTION = re.compile(r"^(why|how|what|when|where|who|which|does|do|did|can|could|is|are|would|should|will)\b", re.I)
SUPERLATIVE = re.compile(r"\b(\d+|most|least|fastest|slowest|biggest|smallest|coldest|hottest|oldest|longest|first|last|never|always)\b|est\b", re.I)

# The built-in library: everyday science questions, each one sentence a viewer would type.
TOPICS = [
    "Why is the sky blue?", "Why does ice float?", "How do bees make honey?", "Why do onions make you cry?",
    "How does a microwave heat food?", "Why does bread rise?", "Why do cats purr?", "How do magnets work?",
    "Why is the ocean salty?", "How does a rainbow form?", "Why do we yawn?", "How do birds fly in a V?",
    "Why does popcorn pop?", "How does a fridge stay cold?", "Why do leaves change colour?", "How does lightning start?",
    "Why do stars twinkle?", "How do plants drink water?", "Why is the moon always the same face?", "How does soap clean?",
    "Why do we dream?", "How do octopuses change colour?", "Why does metal feel cold?", "How does a battery store energy?",
    "Why do we get goosebumps?", "How do tides work?", "Why does coffee keep you awake?", "How do fireflies glow?",
    "Why is snow white?", "How fast does a sneeze travel?", "What is the hottest planet?", "How do noise-cancelling headphones work?",
]


def content(text):
    """The content words of a text: lower case, no stop words, a plural's singular."""
    w = [x for x in re.findall(r"[a-z]+", str(text).lower()) if x not in STOP and len(x) > 2]
    return {x[:-1] if x.endswith("s") and len(x) > 4 and not x.endswith("ss") else x for x in w}


def jaccard(a, b):
    return len(a & b) / len(a | b) if a and b else 0.0


def read_library(path):
    """A topics file → [topic]: one a line (# comments, blank lines skipped), a JSON list (of strings or {topic}), or a CSV with a topic column."""
    text = Path(path).read_text(encoding="utf-8", errors="replace").lstrip("﻿")
    t = text.strip()
    if t.startswith("["):
        data = json.loads(t)
        out = [d if isinstance(d, str) else d.get("topic", "") for d in data]
    elif "," in t.splitlines()[0] and "topic" in t.splitlines()[0].lower():
        rows = list(csv.DictReader(io.StringIO(t)))
        key = next(k for k in rows[0] if k.strip().lower() == "topic") if rows else "topic"
        out = [r.get(key, "") for r in rows]
    else:
        out = [ln.split("#", 1)[0] if not ln.lstrip().startswith("#") else "" for ln in t.splitlines()]
    seen, lib = set(), []
    for x in out:
        x = " ".join(str(x).split())
        if x and x.lower() not in seen:
            seen.add(x.lower())
            lib.append(x)
    return lib


def delivered(ledger, series=None):
    """[(label, words)] of what was made: every ledger video's //@title (its name when the file is gone) and a series' episodes."""
    out = []
    for v in (ledger or {}).get("videos", []):
        title = v.get("name") or ""
        f = ROOT / str(v.get("file") or "")
        if v.get("file") and f.is_file():
            m = re.search(r"^//@title\s+(.+)$", f.read_text(encoding="utf-8", errors="replace"), re.M)
            title = m.group(1).strip() if m else title
        out.append((title, content(title)))
    for e in (series or {}).get("episodes") or []:
        out.append((e.get("topic", ""), content(e.get("topic", ""))))
    return out


def hook(topic):
    """(0…1, reason)."""
    n = len(topic.split())
    q = bool(QUESTION.search(topic.strip()))
    s = bool(SUPERLATIVE.search(topic))
    score = 0.5 * q + 0.25 * s + 0.25 * (3 <= n <= 9)
    return score, ", ".join(x for x in (q and "a question", s and "a number or a superlative", (3 <= n <= 9) and f"{n} words") if x) or "a statement, no number"


def demand(words, made, analytics):
    """(0…1, reason) from the retention of delivered videos that share words with the topic."""
    vids = (analytics or {}).get("videos") or {}
    if not vids:
        return 0.5, "no analytics"
    rets = {k: v["mean"] for k, v in vids.items() if v.get("mean") is not None}
    if not rets:
        return 0.5, "no retention in the analytics"
    avg = sum(rets.values()) / len(rets)
    num = den = 0.0
    why = []
    for name, mean in sorted(rets.items()):
        title = next((t for t, _ in made if t and name in content(t)), None) or name
        shared = words & (content(title) | content(name.replace("-", " ")))
        if shared:
            num += len(shared) * mean
            den += len(shared)
            why.append(f"{name} {mean * 100:.0f}%")
    if not den:
        return 0.5, "no analysed video shares its words"
    return max(0.0, min(1.0, 0.5 + (num / den - avg))), "like " + ", ".join(why) + f" (mean {avg * 100:.0f}%)"


def rank(library, ledger=None, series=None, analytics=None, cat=None):
    """[{topic, score, parts, reasons, concept, rank}] best first. Deterministic."""
    from tools import concepts
    cat = cat or concepts.catalog()
    made = delivered(ledger, series)
    out = []
    for i, topic in enumerate(library):
        w = content(topic)
        near = max(made, key=lambda m: jaccard(w, m[1]), default=None)
        overlap = jaccard(w, near[1]) if near else 0.0
        nov = 1.0 - overlap
        c = concepts.concepts(topic, 1, 0, ledger, None, cat)[0]
        ft = c["parts"]["fit"]
        hk, hk_why = hook(topic)
        dm, dm_why = demand(w, made, analytics)
        score = round(100 * (WEIGHTS["novelty"] * nov + WEIGHTS["fit"] * ft + WEIGHTS["hook"] * hk + WEIGHTS["demand"] * dm), 1)
        out.append({"topic": topic, "score": score, "order": i,
                    "parts": {"novelty": round(nov, 3), "fit": round(ft, 3), "hook": round(hk, 3), "demand": round(dm, 3)},
                    "reasons": {"novelty": (f"{overlap * 100:.0f}% like “{near[0]}”" if near and overlap > 0 else "nothing like it delivered"),
                                "fit": f"{c['angle']} in {c['style']} ({'; '.join(c['reasons']['fit'][:1])})", "hook": hk_why, "demand": dm_why},
                    "concept": {"angle": c["angle"], "style": c["style"], "palette": c["palette"], "tension": c["tension"], "score": c["score"]}})
    out.sort(key=lambda r: (-r["score"], r["order"]))
    for k, r in enumerate(out):
        r["rank"] = k + 1
        del r["order"]
    return out


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely topics", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("file", nargs="?", help="a topics file (default: the built-in library)")
    ap.add_argument("--top", type=int, default=0, help="only the best N")
    ap.add_argument("--series", help="a series: novelty also against its episodes; --scaffold writes its next episode")
    ap.add_argument("--ledger", help="the ledger (default videos/.ledger.json)")
    ap.add_argument("--analytics", help="the analytics (default videos/.analytics.json when there is one)")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--scaffold", metavar="NAME", help="write videos/NAME.scene.js from the picked topic's best concept (with --series: its next episode; NAME is ignored)")
    ap.add_argument("--pick", type=int, default=1, help="with --scaffold: the topic's rank (default 1)")
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args(argv)
    from tools import analytics as an, concepts, fingerprint as fpr, series as ser
    try:
        lib = read_library(a.file) if a.file else list(TOPICS)
        if not lib:
            raise ValueError(f"{a.file}: no topics in it")
        ledger = fpr.load_ledger(a.ledger)
        bible = ser.load(a.series) if a.series else None
        data = an.load(a.analytics)
    except (OSError, ValueError, StopIteration, fpr.LedgerError, ser.SeriesError, an.AnalyticsError) as e:
        print(f"reely topics: {e}", file=sys.stderr)
        return 2
    rows = rank(lib, ledger, bible, data)
    shown = rows[: a.top] if a.top > 0 else rows
    if a.json:
        print(json.dumps({"format": FORMAT, "source": a.file or "built-in", "series": a.series, "weights": WEIGHTS, "topics": shown}, indent=1, ensure_ascii=False))
    else:
        print(f"topics · {len(rows)} from {a.file or 'the built-in library'}" + (f" · series {a.series}" if a.series else "") + " · best first")
        for r in shown:
            p = r["parts"]
            print(f"  {r['rank']:>2}. {r['score']:>5.1f}  {r['topic']}")
            print(f"        novelty {p['novelty']:.2f} ({r['reasons']['novelty']}) · fit {p['fit']:.2f} ({r['concept']['angle']}, {r['concept']['style']}) · "
                  f"hook {p['hook']:.2f} · demand {p['demand']:.2f} ({r['reasons']['demand']})")
    if a.scaffold or (a.series and a.scaffold is not None):
        if not 1 <= a.pick <= len(rows):
            print(f"reely topics: --pick must be 1…{len(rows)}", file=sys.stderr)
            return 2
        topic = rows[a.pick - 1]["topic"]
        try:
            if a.series:
                path, n, c, _ = ser.episode(a.series, topic, force=a.force)
                print(f"✓ {path.relative_to(ROOT)} — episode {n} of {a.series}: “{topic}”", file=sys.stderr if a.json else sys.stdout)
                return 0
            name = re.sub(r"[^\w-]+", "-", a.scaffold.lower()).strip("-")
            path = ROOT / "videos" / f"{name}.scene.js"
            if path.exists() and not a.force:
                raise ser.SeriesError(f"{path.relative_to(ROOT)} already exists (--force overwrites it)")
            c = concepts.concepts(topic, 3, 0, ledger)[0]
            path.write_text(concepts.scaffold(topic, c), encoding="utf-8")
            print(f"✓ {path.relative_to(ROOT)} — “{topic}”, concept {c['angle']}; next: fill every <…>, then `reely narrate` and `reely direct`",
                  file=sys.stderr if a.json else sys.stdout)
        except ser.SeriesError as e:
            print(f"reely topics: {e}", file=sys.stderr)
            return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
