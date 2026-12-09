#!/usr/bin/env python3
"""
across_test.py — tools/across.py (a loop's last sentence run on across the wrap) and loopqa's voice check for it.

  ask        'across', { across: '@word' }, None / False; anything else raises with the forms
  split      the last phrase (a pause, a comma), else the last third; a named word (its last occurrence after the first
             word); the overhang shortened to MAX_OVER; a one-word sentence refused
  layout     the cut falls inside a word on the 0.125 s grid (a whole number of frames, written in milliseconds); scene 1
             gets the room (silence at the head, every word and phone moved by it) for the overhang + GAP; the last
             scene ends at the cut; the words past the end stay on the timeline; deterministic; the input untouched;
             a last scene too short, a word too short to cut inside, one scene — refused with the remedy
  wrapped    the words heard after the wrap, at their time in the head
  loopqa     voice_across: the region that crosses the wrap, its end in the head and the gap to the next speech

Run: python3 tests/unit/across_test.py   (reely selftest runs it). Exit code 0 = pass; one ✗ line per failure.
"""
import copy
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from tools import across as A  # noqa: E402
from tools import loopqa as LQ  # noqa: E402

FAILS = []


def check(ok, msg):
    if not ok:
        FAILS.append(msg)
        print(f"✗ {msg}")


def raises(fn, part):
    try:
        fn()
    except A.AcrossError as e:
        return part in str(e)
    return False


# ── ask ──
check(A.ask_of("across") == {"at": None} and A.ask_of(None) is None and A.ask_of(False) is None, "the plain forms")
check(A.ask_of({"across": "@starts again"}) == {"at": "@starts again"} and A.ask_of({"across": "auto"}) == {"at": None}, "{ across: '@word' }")
check(raises(lambda: A.ask_of("round"), "'across' or { across: '@word' }"), "an unknown form raises with the forms")
check(raises(lambda: A.ask_of({"across": "starts"}), "names the first word"), "a word without its @ raises")


def words(spec, t=0.0):
    """'Rivers:0.3 carry:0.3 ,:0.25 …' → [[w, t0, t1]]: a word and its length; '|0.3' is a pause."""
    out = []
    for tok in spec.split():
        if tok.startswith("|"):
            t += float(tok[1:])
            continue
        w, d = tok.rsplit(":", 1)
        out.append([w, round(t, 3), round(t + float(d), 3)])
        t += float(d)
    return out


LAST = words("Rivers:0.4 carry:0.35 it:0.15 home,:0.4 |0.22 and:0.24 then:0.21 it:0.2 starts:0.45 again.:0.5", 10.5)
# ── split ──
check(A.split_index(LAST) == 4, f"the last phrase starts after the comma: {A.split_index(LAST)}")
plain = [[w[0].rstrip(","), w[1], w[2]] for w in LAST]
check(A.split_index(plain) == 4, "a pause of ≥ 0.2 s splits the phrases too")
tight = words("one:0.3 two:0.3 three:0.3 four:0.3 five:0.3 six:0.3")
check(A.split_index(tight) == 4, f"one phrase: the last third of its words: {A.split_index(tight)}")
check(A.split_index(LAST, "@starts") == 7 and A.split_index(LAST, "@it") == 6, "a named word: its last occurrence after the first word")
check(raises(lambda: A.split_index(LAST, "@ocean"), "does not say '@ocean'"), "a word the scene does not say raises with what it says")
check(raises(lambda: A.split_index(LAST[:1]), "one word"), "a one-word sentence cannot run across")
long_tail = words("a:0.3 b,:0.3 |0.3 " + " ".join(f"w{i}:0.4" for i in range(9)))
k = A.split_index(long_tail)
check(long_tail[-1][2] - long_tail[k][1] <= A.MAX_OVER + 1e-9 and k > 2, f"a long last phrase is shortened to {A.MAX_OVER} s: from word {k}")

# ── layout ──
S1 = {"text": "s1", "duration": 4.0, "words": words("The:0.15 sun:0.3 warms:0.4 the:0.13 sea.:0.4", 0.5), "phones": [["D", 0.5, 0.55]]}
S2 = {"text": "s2", "duration": 6.0, "words": words("Up:0.2 it:0.2 goes.:0.4", 4.5)}
S3 = {"text": "s3", "duration": 4.6, "words": LAST}
scenes = [S1, S2, S3]
before = copy.deepcopy(scenes)
out, info = A.layout(scenes)
check(scenes == before, "the input is not changed")
check(out == A.layout(scenes)[0], "deterministic")
D = sum(sc["duration"] for sc in out)
check(abs(D * 24 - round(D * 24)) < 1e-6 and abs(D * 1000 - round(D * 1000)) < 1e-6, f"the loop is a whole number of frames written in ms: {D}")
check(abs(info["duration"] - D) < 1e-6, f"info names the length: {info['duration']} vs {D}")
cut_word = next(w for w in out[-1]["words"] if w[1] < D < w[2])
check(cut_word[0] == "and" and info["at"] == "and", f"the cut falls inside the first word of the last phrase: {cut_word} {info}")
over = out[-1]["words"][-1][2] - D
check(abs(info["across"] - round(over, 3)) < 1e-6 and 0 < over <= A.MAX_OVER, f"the overhang: {info['across']}")
check(info["delta"] > 0 and abs(out[0]["words"][0][1] - (S1["words"][0][1] + info["delta"])) < 1e-6, f"scene 1 gets room: every word moves by {info['delta']}")
check(abs(out[0]["phones"][0][1] - (0.5 + info["delta"])) < 1e-6 and abs(out[1]["words"][0][1] - (4.5 + info["delta"])) < 1e-6, "the phones and the later scenes move with it")
check(abs(out[0]["duration"] - (4.0 + info["delta"])) < 1e-6 and out[1]["duration"] == 6.0, "only scene 1 grows")
check(info["gap"] >= A.GAP - 1e-6 and abs(info["gap"] - (out[0]["words"][0][1] - info["across"])) < 1e-6, f"scene 1's first word follows the wrapped tail by ≥ GAP: {info['gap']}")
start_last = out[0]["duration"] + out[1]["duration"]
check(all(start_last - 1e-6 <= w[1] for w in out[-1]["words"]) and out[-1]["words"][-1][2] > D, "the last scene's words stay on the timeline, past the end")
check(A.wrapped(out[-1]["words"], D) == [[w[0], round(w[1] - D, 3), round(w[2] - D, 3)] for w in out[-1]["words"] if w[1] >= D], "wrapped: the words heard in the head")
check([w[0] for w in A.wrapped(out[-1]["words"], D)] == ["then", "it", "starts", "again."], f"what is heard after the wrap: {A.wrapped(out[-1]['words'], D)}")
roomy = [dict(S1, words=words("The:0.15 sun:0.3", 2.5)), S2, S3]
_, info2 = A.layout(roomy)
check(info2["delta"] == 0, f"a scene 1 that opens late enough needs no room: {info2['delta']}")
out3, info3 = A.layout(scenes, at="@starts")
check(info3["at"] == "starts" and info3["across"] < info["across"], f"a named word: the cut inside it ({info3})")
check(raises(lambda: A.layout([S1]), "one scene"), "one scene refused")
short = [S1, S2, dict(S3, words=words("Go:0.3 on,:0.2 |0.3 and:0.3 on:0.3 again.:0.4", 10.5))]
check(raises(lambda: A.layout(short), "at least 1.5 s"), "a last scene too short up to the cut is refused with the remedy")
clipped = [S1, S2, dict(S3, words=words("Rivers:0.5 carry:0.5 it:0.5 home,:0.4 |0.3 a:0.05 b:0.05", 10.5))]
check(raises(lambda: A.layout(clipped), "long enough to cut inside"), "words too short to cut inside are refused")

# ── loopqa: the voice across the wrap ──
R = [{"t0": 0.6, "t1": 3.0}, {"t0": 14.0, "t1": 15.5}]
D = 16.0
shifted = [{"t0": r["t0"] + k * D, "t1": r["t1"] + k * D} for k in (-1, 0, 1) for r in R]
over, gap = LQ.voice_across(shifted, D)
check(over is None and gap is None, "the narration ends before the wrap: nothing crosses it")
R2 = [{"t0": 2.0, "t1": 3.0}, {"t0": 14.0, "t1": 17.2}]
shifted = [{"t0": r["t0"] + k * D, "t1": r["t1"] + k * D} for k in (-1, 0, 1) for r in R2]
over, gap = LQ.voice_across(shifted, D)
check(abs(over - 1.2) < 1e-6 and abs(gap - 0.8) < 1e-6, f"the crossing region ends 1.2 s into the head, scene 1 speaks 0.8 s later: {over} {gap}")
check(LQ.voice_across([{"t0": 1.0, "t1": 2.0}], 16.0) == (None, None), "no crossing region")
check(LQ.fixes_for({"voice": {"across": True, "ok": False}}) == [], "an across voice is not repaired by narrating with room at the seam")

sys.exit(1 if FAILS else 0)
