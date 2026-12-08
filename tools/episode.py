#!/usr/bin/env python3
"""
episode.py — `reely episode next <series> --questions q.txt`: the next episode of a series, from what viewers asked.

    reely episode next kitchen --questions comments.txt              cluster the questions, scaffold the most asked
    reely episode next kitchen --questions comments.csv --list       just the clusters, ranked
    reely episode next kitchen --questions q.json --pick 2 --dry-run   the second cluster, printed, nothing written

The questions file: one question a line (`name: question` and `- question` are fine; # comments), a CSV with a
`question` / `comment` / `text` column, or a JSON list (strings or { question | comment | text }). No network, no model:
  1. each question's content words (stop words out, a plural's singular), and every word's document frequency;
  2. clusters, greedily: the word most questions share (ties: alphabetical) takes every question not yet in a cluster
     that says it, while a word is shared by two or more; what is left stands alone;
  3. each cluster's representative is the question that shares the most words with the rest of it (ties: the shortest,
     then the first asked) — the episode's topic;
  4. the rank: the number of viewers who asked, × the topic's novelty against the series' episodes and the delivered
     videos (1 − the largest word overlap; a cluster already answered — overlap ≥ 0.5 — is listed but never picked);
     ties keep the file's order.
The picked cluster becomes `reely series episode <series> --topic "<representative>"`; the scaffold lists the questions
it answers in its header. The same file gives the same episode.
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

HELP = "episode next <series> --questions q.txt: cluster viewers' questions (deterministic, no network) and scaffold the next episode from the most asked"

ANSWERED = 0.5
COLS = ("question", "comment", "text", "message", "body")


def read_questions(path):
    """A questions file → [question] in the file's order (duplicates kept: each is a viewer)."""
    text = Path(path).read_text(encoding="utf-8", errors="replace").lstrip("﻿").strip()
    if not text:
        return []
    if text.startswith("["):
        out = [d if isinstance(d, str) else next((d.get(k) for k in COLS if d.get(k)), "") for d in json.loads(text)]
    else:
        first = text.splitlines()[0].lower()
        if "," in first and any(c in [x.strip() for x in first.split(",")] for c in COLS):
            rows = list(csv.DictReader(io.StringIO(text)))
            key = next(k for k in rows[0] if k.strip().lower() in COLS)
            out = [r.get(key, "") for r in rows]
        else:
            out = []
            for ln in text.splitlines():
                s = ln.strip()
                if not s or s.startswith("#"):
                    continue
                s = re.sub(r"^[-*•]\s*", "", s)
                s = re.sub(r"^@?[\w.]{1,30}:\s+", "", s)  # "name: question"
                out.append(s)
    return [" ".join(str(q).split()) for q in out if str(q).strip()]


def clean(q):
    """A question as a topic: one question mark, a capital first letter, no trailing chatter after the question."""
    q = re.sub(r"\s*\?+", "?", " ".join(q.split()))
    if "?" in q:
        q = q[: q.index("?") + 1]
    q = q.strip(" .!")
    return (q[:1].upper() + q[1:]) if q else q


def clusters(questions):
    """[{"word", "questions": [i…], "topic", "words"}] in the order they were formed (see the module's doc)."""
    from tools.topics import content
    words = [content(q) for q in questions]
    left = list(range(len(questions)))
    out = []
    while left:
        df = {}
        for i in left:
            for w in words[i]:
                df[w] = df.get(w, 0) + 1
        best = min((w for w, n in df.items() if n >= 2), key=lambda w: (-df[w], w), default=None)
        if best is None:
            for i in left:
                out.append({"word": None, "questions": [i]})
            break
        group = [i for i in left if best in words[i]]
        out.append({"word": best, "questions": group})
        left = [i for i in left if i not in group]
    for c in out:
        g = c["questions"]
        rep = min(g, key=lambda i: (-sum(len(words[i] & words[j]) for j in g if j != i), len(questions[i]), i))
        c["topic"] = clean(questions[rep])
        c["representative"] = rep
        c["words"] = sorted(set().union(*(words[i] for i in g)))
    return out


def rank(questions, bible=None, ledger=None):
    """The clusters, ranked → [{rank, topic, asked, novelty, answered, like, score, questions}]."""
    from tools.topics import content, delivered, jaccard
    made = delivered(ledger, bible)
    rows = []
    for k, c in enumerate(clusters(questions)):
        w = content(c["topic"])
        near = max(made, key=lambda m: jaccard(w, m[1]), default=None)
        ov = jaccard(w, near[1]) if near else 0.0
        rows.append({"topic": c["topic"], "word": c["word"], "asked": len(c["questions"]), "novelty": round(1 - ov, 3), "answered": ov >= ANSWERED,
                     "like": near[0] if near and ov > 0 else None, "score": round(len(c["questions"]) * (1 - ov), 3),
                     "questions": [questions[i] for i in c["questions"]], "order": k})
    rows.sort(key=lambda r: (r["answered"], -r["score"], r["order"]))
    for k, r in enumerate(rows):
        r["rank"] = k + 1
        del r["order"]
    return rows


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely episode", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("next", help="the next episode of a series from viewers' questions")
    p.add_argument("series")
    p.add_argument("--questions", required=True, help="the questions file (text, CSV or JSON)")
    p.add_argument("--pick", type=int, default=1, help="the cluster's rank (default 1: the most asked that is not answered yet)")
    p.add_argument("--list", action="store_true", help="only list the clusters")
    p.add_argument("--dry-run", action="store_true", help="print the scaffold instead of writing it")
    p.add_argument("--json", action="store_true")
    p.add_argument("--force", action="store_true")
    a = ap.parse_args(argv)
    from tools import fingerprint as fpr, series as ser
    try:
        bible = ser.load(a.series)
        qs = read_questions(a.questions)
        if not qs:
            raise ValueError(f"{a.questions}: no questions in it")
        rows = rank(qs, bible, fpr.load_ledger(None))
    except (OSError, ValueError, StopIteration, ser.SeriesError, fpr.LedgerError) as e:
        print(f"reely episode: {e}", file=sys.stderr)
        return 2
    if a.json and a.list:
        print(json.dumps({"series": a.series, "questions": len(qs), "clusters": rows}, indent=1, ensure_ascii=False))
        return 0
    if not a.json:
        print(f"episode next · {a.series} · {len(qs)} question(s) in {len(rows)} cluster(s), most asked first")
        for r in rows[: 12 if not a.list else len(rows)]:
            tag = f" — answered: like “{r['like']}”" if r["answered"] else (f" (a little like “{r['like']}”)" if r["like"] else "")
            print(f"  {r['rank']:>2}. ×{r['asked']:<3} {r['topic']}{tag}")
    if a.list:
        return 0
    if not 1 <= a.pick <= len(rows):
        print(f"reely episode: --pick must be 1…{len(rows)}", file=sys.stderr)
        return 2
    r = rows[a.pick - 1]
    if r["answered"]:
        print(f"reely episode: cluster {a.pick} (“{r['topic']}”) is answered already (like “{r['like']}”) — pick another", file=sys.stderr)
        return 2
    try:
        path, n, c, text = ser.episode(a.series, r["topic"], force=a.force, asked=r["questions"], write_file=not a.dry_run)
    except ser.SeriesError as e:
        print(f"reely episode: {e}", file=sys.stderr)
        return 2
    if a.json:
        print(json.dumps({"series": a.series, "episode": n, "file": str(path), "topic": r["topic"], "cluster": r, "concept": c["angle"],
                          **({"scaffold": text} if a.dry_run else {})}, indent=1, ensure_ascii=False))
    elif a.dry_run:
        print(text)
    else:
        rel = path.relative_to(ROOT) if path.resolve().is_relative_to(ROOT) else path
        print(f"✓ {rel} — episode {n} of {a.series}: “{r['topic']}” (asked {r['asked']}×); next: write each scene, then `reely narrate {rel}`")
    return 0


if __name__ == "__main__":
    sys.exit(main())
