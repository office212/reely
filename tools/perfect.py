#!/usr/bin/env python3
"""
perfect.py — `reely perfect`: render the proxy, judge it, apply the safe mechanical fixes, again — until the video
clears the bar or nothing safe is left. Then it prints what only a human (or an agent) can fix.

    reely perfect videos/x.scene.js              loop: proxy → judge → fix → proxy … (at most --passes times, default 4)
    reely perfect videos/x.scene.js --dry-run    judge once and print the diffs it would apply, without writing them
    reely perfect videos/x.scene.js --score 95   go on past the bar until the score is 95 too (or nothing safe is left)
    reely perfect videos/x.scene.js --undo       put back the files as they were before the last run's first edit

The fixes — each a small edit of the scene file, printed as a diff and logged with the measure that caused it:
  //@texture static      cost: "texture boils … for no directed motion" (the video's or the style's live texture)
  pace: 'tight'          dead air: the voice is silent too long after a scene's last word (its tail); then re-narrate
                         taste: the scenes are all about one length (the cut rhythm) — a short beat on the scenes
                         judge.tighten_plan picks (at most a third), so the lengths vary; then re-narrate
  land: '@word'          sync: a block whose `at: '@word'` makes it arrive after its word lands on the word instead
  mix.lanes.music        tension: the measured tension does not follow the designed curve (r under the bar's `r`) —
                         the music's level written as lanes that follow the curve (−6 dB in the calmest stretch, +2 dB
                         at the peak, a few eased keys per scene)
  mix.lanes.master       loudness: a wall (the short-term range under the bar's) in a video with a tension curve — the
                         whole mix a little with the curve (−3 dB in the calm, +1.5 dB at the peak), beside the music's lane
  mix.breathe.add        either of those on a bus whose lane the video writes itself (a loop's lift at the wrap, a dip
                         under a reveal): the authored lane is kept and the engine lays the curve's own lane over it
                         (`mix: { breathe: { add: ['master'] } }`, added in dB) — once; a `breathe` it cannot extend is left to you
  reely narrate          the build refuses a stale narration manifest: narrate again, the way the manifest was made
                         (--estimate, the espeak voice, a --tts-cmd, --lead / --tail / --grid as it records them)
Template drift (a scene ≥ 80 % like a delivered one in videos/.ledger.json, `reely fingerprint`) is listed for a person
with the re-layout tools/relayout.py measured under the bar, as a diff (--no-layout skips it; `reely fingerprint … --fix`
writes it after you have looked at its frame).
A pass whose edits fail a required measure the video passed before (a music lane that thins a loop's wrap) is taken
back. It never edits narration text, titles or what a block shows. An edit it cannot place unambiguously (a scene built by a
helper function, two blocks with the same anchor), an authored value it would override (a scene that writes `tail:`, a
scene's own `texture:`) or a fix that did not help the first time is left to you, with the reason. Every edit is
logged in out/<name>/perfect.latest.json; the files as they were before the first edit are kept in out/<name>/perfect.undo/.

Exit codes: 0 the video clears the bar (and --score) · 1 it does not (the list says what is left) · 2 cannot run.
"""
import argparse
import difflib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

HELP = "render the proxy → judge → apply the safe mechanical fixes → again, until the bar passes; then what only you can fix (--dry-run: the diffs)"


# ── reading the scene file (pure: tests/unit/perfect_test.py) ──────────────
def scan(src):
    """
    The scene file's text, classified → (code, strings): `code[i]` is True where character i is code (not inside a
    string or a comment); `strings` maps the index of every string literal's opening quote to (end index past the
    closing quote, its text). Template literals count as strings; a regular-expression literal is not recognised, so an
    unbalanced quote inside one makes the scan wrong — every edit is checked by a build afterwards.
    """
    n, i = len(src), 0
    code, strings = [True] * n, {}
    while i < n:
        c = src[i]
        if c == "/" and src.startswith("//", i):
            j = src.find("\n", i)
            j = n if j < 0 else j
            code[i:j] = [False] * (j - i)
            i = j
        elif c == "/" and src.startswith("/*", i):
            j = src.find("*/", i + 2)
            j = n if j < 0 else j + 2
            code[i:j] = [False] * (j - i)
            i = j
        elif c in "'\"`":
            j, out = i + 1, []
            while j < n and src[j] != c:
                if src[j] == "\\" and j + 1 < n:
                    nxt = src[j + 1]
                    out.append({"n": "\n", "t": "\t", "r": "\r"}.get(nxt, nxt))
                    j += 2
                    continue
                if c != "`" and src[j] == "\n":
                    break
                out.append(src[j])
                j += 1
            j = min(n, j + 1)
            code[i:j] = [False] * (j - i)
            strings[i] = (j, "".join(out))
            i = j
        else:
            i += 1
    return code, strings


def enclosing(src, code, pos):
    """(a, b): the innermost `{ … }` of code that contains pos (a at '{', b past '}'), or None."""
    depth, a = 0, None
    for k in range(pos - 1, -1, -1):
        if not code[k]:
            continue
        if src[k] == "}":
            depth += 1
        elif src[k] == "{":
            if depth == 0:
                a = k
                break
            depth -= 1
    if a is None:
        return None
    depth = 0
    for k in range(a, len(src)):
        if not code[k]:
            continue
        if src[k] == "{":
            depth += 1
        elif src[k] == "}":
            depth -= 1
            if depth == 0:
                return a, k + 1
    return None


KEY = re.compile(r"([A-Za-z_$][\w$]*)\s*:")


def keys_of(src, code, strings, obj):
    """The top-level keys of the object literal src[a:b] → {key: (key index, value index, string text or None)}."""
    a, b = obj
    out, depth, k = {}, 0, a
    while k < b:
        if not code[k]:
            k = strings[k][0] if k in strings else k + 1
            continue
        c = src[k]
        if c in "{[(":
            depth += 1
        elif c in "}])":
            depth -= 1
        elif depth == 1 and (c.isalpha() or c in "_$") and (k == 0 or not (src[k - 1].isalnum() or src[k - 1] in "_$")):
            m = KEY.match(src, k)
            j = k - 1  # the code before the key, past whitespace and comments
            while j >= a and (src[j].isspace() or not code[j]):
                j -= 1
            prev = src[j] if j >= a else ""
            if m and prev in ("{", ","):
                v = m.end()
                while v < b and src[v] in " \t\r\n":
                    v += 1
                out.setdefault(m.group(1), (k, v, strings[v][1] if v in strings else None))
                k = m.end()
                continue
            k = (m.end() if m else k + 1)
            continue
        k += 1
    return out


def tidy(text):
    return " ".join(str(text or "").split())


def scenes_array(src):
    """
    The elements of the video's `scenes: [ … ]` array, in order → [(a, b) | None]: the span of each element that is an
    object literal, None for one that is not (a helper's call, a variable). [] when no such array is written.
    """
    code, strings = scan(src)
    m = next((m for m in re.finditer(r"\bscenes\s*:\s*\[", src) if code[m.start()]), None)
    if not m:
        return []
    out, depth, start, k = [], 0, m.end(), m.end()
    while k < len(src):
        if not code[k]:
            k = strings[k][0] if k in strings else k + 1
            continue
        c = src[k]
        if c in "{[(":
            depth += 1
        elif c in "}])":
            if depth == 0:  # the array's own ']'
                piece = src[start:k]
                if piece.strip():
                    out.append(start + (len(piece) - len(piece.lstrip())))
                break
            depth -= 1
        elif c == "," and depth == 0:
            piece = src[start:k]
            if piece.strip():
                out.append(start + (len(piece) - len(piece.lstrip())))
            start = k + 1
        k += 1
    spans = []
    for a in out:
        obj = enclosing(src, code, a + 1) if src[a] == "{" else None
        spans.append(obj if obj and obj[0] == a else None)
    return spans


def scene_objects(src, says):
    """
    The object literal of every scene, found by its `say` → [(a, b) | None]: the i-th scene is the object whose
    top-level `say` is a string equal to says[i] (whitespace aside), when exactly one object says it. A scene that says
    nothing (None) is the i-th element of the `scenes` array when that array has one element per scene.
    """
    code, strings = scan(src)
    found = []
    for m in re.finditer(r"\bsay\s*:\s*", src):
        k, v = m.start(), m.end()
        if code[k] and v in strings:
            obj = enclosing(src, code, k)
            if obj and keys_of(src, code, strings, obj).get("say", (None,))[0] == k:
                found.append((tidy(strings[v][1]), obj))
    out = []
    for text in says:
        hits = [obj for t, obj in found if text is not None and t == tidy(text)]
        out.append(hits[0] if len(hits) == 1 else None)
    if any(t is None for t in says):
        arr = scenes_array(src)
        if len(arr) == len(says):
            out = [arr[i] if says[i] is None else o for i, o in enumerate(out)]
    return out


def diff(old, new, name):
    """A unified diff of one file's two texts (3 lines of context)."""
    return "".join(difflib.unified_diff(old.splitlines(True), new.splitlines(True), f"a/{name}", f"b/{name}", n=2))


# ── the fixes (pure: text in → text out, or None and the reason) ──────────
def fix_texture(src):
    """//@texture static: replace the video's //@texture line, or add one under //@style."""
    lines = src.split("\n")
    meta = [k for k, ln in enumerate(lines) if ln.startswith("//@")]
    for k in meta:
        m = re.match(r"//@texture\s+(\S+)", lines[k])
        if m:
            if m.group(1) == "static":
                return None, "the video already says //@texture static"
            lines[k] = re.sub(r"(//@texture\s+)\S+", r"\1static", lines[k], count=1)
            return "\n".join(lines), None
    if not meta:
        return None, "the file has no //@ meta block to add //@texture static to"
    at = next((k for k in meta if lines[k].startswith("//@style")), meta[-1])
    lines.insert(at + 1, "//@texture static")
    return "\n".join(lines), None


def fix_pace(src, says, scene):
    """pace: 'tight' on scene `scene` (1-based), written in front of its `say`."""
    objs = scene_objects(src, says)
    obj = objs[scene - 1] if 0 < scene <= len(objs) else None
    if not obj:
        return None, f"scene {scene}'s object cannot be found by its `say` text (a scene built by a function, or the same sentence twice)"
    code, strings = scan(src)
    keys = keys_of(src, code, strings, obj)
    if "tail" in keys:
        return None, f"scene {scene} writes its own `tail:` — an authored length; shorten it yourself"
    if "pace" in keys:
        return None, f"scene {scene} already says pace: {src[keys['pace'][1]:keys['pace'][1] + 12].split(',')[0].strip()}"
    k = keys["say"][0]
    return src[:k] + "pace: 'tight', " + src[k:], None


def fix_land(src, says, scene, at, block_type):
    """land: instead of at: on the block of type `block_type` in scene `scene` whose `at` is the string `at`."""
    objs = scene_objects(src, says)
    obj = objs[scene - 1] if 0 < scene <= len(objs) else None
    if not obj:
        return None, f"scene {scene}'s object cannot be found by its `say` text (a scene built by a function, or the same sentence twice)"
    code, strings = scan(src)
    hits = []
    for m in re.finditer(r"\bat\s*:\s*", src[obj[0]:obj[1]]):
        k, v = obj[0] + m.start(), obj[0] + m.end()
        if not code[k] or v not in strings or strings[v][1] != at:
            continue
        own = enclosing(src, code, k)
        keys = keys_of(src, code, strings, own) if own else {}
        if keys.get("at", (None,))[0] == k and keys.get("type", (None, None, None))[2] == block_type and "land" not in keys:
            hits.append(k)
    if len(hits) != 1:
        return None, (f"no {block_type} block with at: {at!r} is written in scene {scene}'s object" if not hits
                      else f"{len(hits)} {block_type} blocks in scene {scene} start at {at!r} — which one is meant cannot be told from the text")
    k = hits[0]
    return src[:k] + "land" + src[k + 2:], None


NOT_FOUND = "scene {n}'s object cannot be found by its `say` text (a scene built by a function, or the same sentence twice)"


def scene_obj(src, says, scene):
    """The object literal of scene `scene` (1-based) → (a, b) or None."""
    objs = scene_objects(src, says)
    return objs[scene - 1] if 0 < scene <= len(objs) else None


def insert_key(src, obj, key, value):
    """`key: value, ` written into the object literal src[a:b]: in front of its `say` when it has one, else first."""
    code, strings = scan(src)
    keys = keys_of(src, code, strings, obj)
    if "say" in keys:
        k = keys["say"][0]
        return src[:k] + f"{key}: {value}, " + src[k:]
    a = obj[0]
    return src[:a + 1] + f" {key}: {value}," + src[a + 1:]


def fix_scene_key(src, says, scene, key, value):
    """A key the scene does not write yet (`transition: { intro: false }`, `camera: 'push-in'`), on scene `scene`."""
    obj = scene_obj(src, says, scene)
    if not obj:
        return None, NOT_FOUND.format(n=scene)
    code, strings = scan(src)
    if key in keys_of(src, code, strings, obj):
        return None, f"scene {scene} already writes `{key}:` — change it there"
    return insert_key(src, obj, key, value), None


def quote(text):
    """A JS string literal for text, in single quotes."""
    return "'" + str(text).replace("\\", "\\\\").replace("'", "\\'") + "'"


def fix_title_at0(src, says, scene):
    """Scene `scene`'s title written as a plain string → `{ text: …, at: 0 }`: on screen from the first frame."""
    obj = scene_obj(src, says, scene)
    if not obj:
        return None, NOT_FOUND.format(n=scene)
    code, strings = scan(src)
    keys = keys_of(src, code, strings, obj)
    if "title" not in keys:
        return None, f"scene {scene} writes no title"
    _, v, text = keys["title"]
    if text is None:
        return None, f"scene {scene}'s title is not a plain string — give it `at: 0` there"
    if not text.strip():
        return None, f"scene {scene} has no headline (title: '') — write one, with `at: 0`"
    end = strings[v][0]
    return src[:v] + "{ text: " + src[v:end] + ", at: 0 }" + src[end:], None


SIZE_WORDS = r"extreme close-up|close-up|closeup|wide shot|full shot|medium shot|head and shoulders|head shot|close|medium|wide|full|macro|portrait|headshot"
LIGHT_ALIAS = {"loop": "loop light", "rembrandt": "rembrandt light", "window": "window light"}  # REAL.parse's aliases


def literal_at(src, code, strings, v):
    """What the value at index v is: ('string', text) · ('object', (a, b)) · ('other', None)."""
    if v in strings:
        return "string", strings[v][1]
    if v < len(src) and src[v] == "{" and code[v]:
        obj = enclosing(src, code, v + 1)
        if obj and obj[0] == v:
            return "object", obj
    return "other", None


def replace_value(src, strings, v, new_literal):
    """The string literal at index v replaced by new_literal (already quoted)."""
    return src[:v] + new_literal + src[strings[v][0]:]


def fix_shot(src, says, scene, field, value):
    """
    A realistic scene's shot with another `light` (field 'light') or camera size (field 'size'): the shot object's key
    (written or added), or the sentence's word replaced (or appended).
    """
    obj = scene_obj(src, says, scene)
    if not obj:
        return None, NOT_FOUND.format(n=scene)
    code, strings = scan(src)
    keys = keys_of(src, code, strings, obj)
    if "shot" not in keys:
        return None, f"scene {scene} writes no shot"
    v = keys["shot"][1]
    kind, what = literal_at(src, code, strings, v)
    if kind == "string":
        text = what
        if field == "size":
            m = re.search(rf"\b({SIZE_WORDS})\b", text)
            new = text[:m.start()] + value + text[m.end():] if m else f"{text}, {value}"
        else:
            m = re.search(r"\b([a-z]+) light(ing)?\b", text)
            word = LIGHT_ALIAS.get(value, value)
            new = text[:m.start()] + word + text[m.end():] if m else f"{text}, {word}"
        return replace_value(src, strings, v, quote(new)), None
    if kind != "object":
        return None, f"scene {scene}'s shot is not written in place (a variable or a call) — change its {field} where it is made"
    skeys = keys_of(src, code, strings, what)
    if field == "light":
        if "light" in skeys and skeys["light"][2] is not None:
            return replace_value(src, strings, skeys["light"][1], quote(value)), None
        if "light" in skeys:
            return None, f"scene {scene}'s shot light is not a plain name — change it there"
        return src[:what[0] + 1] + f" light: {quote(value)}," + src[what[0] + 1:], None
    if "camera" not in skeys:
        return src[:what[0] + 1] + f" camera: {{ size: {quote(value)} }}," + src[what[0] + 1:], None
    cv = skeys["camera"][1]
    ck, cwhat = literal_at(src, code, strings, cv)
    if ck == "string":
        return src[:cv] + f"{{ move: {src[cv:strings[cv][0]]}, size: {quote(value)} }}" + src[strings[cv][0]:], None
    if ck != "object":
        return None, f"scene {scene}'s shot camera is not written in place — change its size where it is made"
    ckeys = keys_of(src, code, strings, cwhat)
    if "size" in ckeys and ckeys["size"][2] is not None:
        return replace_value(src, strings, ckeys["size"][1], quote(value)), None
    if "size" in ckeys:
        return None, f"scene {scene}'s camera size is not a plain name (a range?) — change it there"
    return src[:cwhat[0] + 1] + f" size: {quote(value)}," + src[cwhat[0] + 1:], None


def fix_camera_move(src, says, scene, value):
    """A 2D scene's named camera move replaced (`camera: 'drift'`, or the `move` of a camera object), or added."""
    obj = scene_obj(src, says, scene)
    if not obj:
        return None, NOT_FOUND.format(n=scene)
    code, strings = scan(src)
    keys = keys_of(src, code, strings, obj)
    if "camera" not in keys:
        return insert_key(src, obj, "camera", quote(value)), None
    v = keys["camera"][1]
    kind, what = literal_at(src, code, strings, v)
    if kind == "string":
        return replace_value(src, strings, v, quote(value)), None
    if kind == "object":
        ck = keys_of(src, code, strings, what)
        if "move" in ck and ck["move"][2] is not None:
            return replace_value(src, strings, ck["move"][1], quote(value)), None
    return None, f"scene {scene}'s camera is keyframed or not written in place — change its move there"


# ── the mix lanes from the tension curve ───────────────────────────────────
LANE_LOW, LANE_HIGH = -6.0, 2.0  # dB on the music bus: the calmest stretch of the curve, its peak
MASTER_LOW, MASTER_HIGH = -3.0, 1.5  # dB on the master bus, when the music's lane leaves a loudness wall (the voice holds it)
LANE_TOLERANCE = 0.75  # dB a dropped point may be off the line between the kept ones
LANE_KEYS = 16  # at most


def _rdp(pts, tol):
    """Ramer–Douglas–Peucker on [(t, v)]: the points a line through the kept ones misses by more than tol."""
    if len(pts) < 3:
        return list(pts)
    (t0, v0), (t1, v1) = pts[0], pts[-1]
    worst, at = -1.0, 0
    for k in range(1, len(pts) - 1):
        t, v = pts[k]
        line = v0 + (v1 - v0) * (t - t0) / (t1 - t0) if t1 > t0 else v0
        if abs(v - line) > worst:
            worst, at = abs(v - line), k
    if worst <= tol:
        return [pts[0], pts[-1]]
    return _rdp(pts[:at + 1], tol)[:-1] + _rdp(pts[at:], tol)


def lane_keys(times, designed, starts, low=LANE_LOW, high=LANE_HIGH):
    """
    The designed tension curve (values at global `times`) → `mix.lanes.music` rows [['3:1.5', dB, 'ioSine'], …]: the music
    at `high` dB where the curve peaks and `low` dB where it is calmest, a straight map between, the curve simplified to
    a few keys (each within LANE_TOLERANCE dB). Times are written per scene ('scene:seconds', counted from 1), so a re-timed
    narration moves them with their scenes. None when the curve is level (nothing to follow).
    """
    if not designed or len(designed) != len(times) or len(times) < 2:
        return None
    lo, hi = min(designed), max(designed)
    if hi - lo < 1e-3:
        return None
    pts = [(float(t), low + (high - low) * (float(d) - lo) / (hi - lo)) for t, d in zip(times, designed)]
    tol = LANE_TOLERANCE
    keep = _rdp(pts, tol)
    while len(keep) > LANE_KEYS:
        tol *= 1.5
        keep = _rdp(pts, tol)
    rows = []
    for k, (t, db) in enumerate(keep):
        i = max(0, max(j for j in range(len(starts) - 1) if t + 1e-9 >= starts[j])) if len(starts) > 1 else 0
        local = max(0.0, round(min(t, starts[i + 1] - 0.01) - starts[i], 2)) if i + 1 < len(starts) else max(0.0, round(t - starts[i], 2))
        row = [f"{i + 1}:{local:g}", round(db, 1)]
        if k:
            row.append("ioSine")
        rows.append(row)
    return rows


def lanes_literal(rows):
    """[['1:0', -6], ['4:2.5', 2, 'ioSine']] as JS."""
    return "[" + ", ".join("[" + ", ".join(quote(x) if isinstance(x, str) else f"{x:g}" for x in r) + "]" for r in rows) + "]"


def fix_lanes(src, rows, bus="music"):
    """`mix.lanes.<bus>` written next to `scenes`: into the video's `mix` (and its `lanes`) or a new `mix` above `scenes`."""
    if not rows:
        return None, "the tension curve is level: there is nothing for the music to follow"
    code, strings = scan(src)
    m = next((m for m in re.finditer(r"\bscenes\s*:", src) if code[m.start()]), None)
    video = enclosing(src, code, m.start()) if m else None
    if not video or keys_of(src, code, strings, video).get("scenes", (None,))[0] != m.start():
        return None, "the video's object (the one with `scenes:`) cannot be found in the file"
    lit = lanes_literal(rows)
    keys = keys_of(src, code, strings, video)
    if "mix" not in keys:
        k = m.start()
        line = src.rfind("\n", 0, k) + 1
        indent = src[line:k] if not src[line:k].strip() else " "
        return src[:k] + f"mix: {{ lanes: {{ {bus}: {lit} }} }},\n" + indent + src[k:], None
    kind, mix = literal_at(src, code, strings, keys["mix"][1])
    if kind != "object":
        return None, "the video's `mix` is not written in place — add lanes.music there"
    mkeys = keys_of(src, code, strings, mix)
    if "lanes" not in mkeys:
        return src[:mix[0] + 1] + f" lanes: {{ {bus}: {lit} }}," + src[mix[0] + 1:], None
    kind, lanes = literal_at(src, code, strings, mkeys["lanes"][1])
    if kind != "object":
        return None, "the video's `mix.lanes` is not written in place — add the music lane there"
    if bus in keys_of(src, code, strings, lanes):
        return fix_breathe(src, code, strings, mix, mkeys, bus)
    return src[:lanes[0] + 1] + f" {bus}: {lit}," + src[lanes[0] + 1:], None


def fix_breathe(src, code, strings, mix, mkeys, bus):
    """
    The video writes its own mix.lanes.<bus> (an authored automation: a loop's lift at the wrap, a dip under a reveal):
    compose with it instead of replacing it — `mix.breathe: { add: ['<bus>'] }` lays the tension curve's own lane for
    that bus over the written one (added in dB, audio.js), exact at every written key. Refused when the mix already says
    how it breathes in a form this cannot extend (`breathe: false`, a breathe that is not an object literal).
    """
    if "breathe" not in mkeys:
        return src[:mix[0] + 1] + f" breathe: {{ add: [{quote(bus)}] }}," + src[mix[0] + 1:], None
    kind, br = literal_at(src, code, strings, mkeys["breathe"][1])
    if kind != "object":
        return None, f"the video writes its own mix.lanes.{bus} and says how it breathes (`mix.breathe` is not an object) — follow the tension curve there yourself"
    bkeys = keys_of(src, code, strings, br)
    if "add" not in bkeys:
        return src[:br[0] + 1] + f" add: [{quote(bus)}]," + src[br[0] + 1:], None
    v, arr = bkeys["add"][1], None
    if src[v] == "[" and code[v]:
        depth = 0
        for k in range(v, br[1]):
            if code[k] and src[k] in "[]":
                depth += 1 if src[k] == "[" else -1
                if depth == 0:
                    arr = (v, k + 1)
                    break
    if arr is None:
        text = src[bkeys["add"][1]:bkeys["add"][1] + 4]
        return None, ("the curve's lanes are already added to the written ones (`breathe: { add: true }`) — follow the tension curve there yourself"
                      if text == "true" else "mix.breathe.add is not written in place — add the bus there yourself")
    have = re.findall(r"['\"](\w+)['\"]", src[arr[0]:arr[1]])
    if bus in have:
        return None, f"the curve's {bus} lane is already added to the written one (mix.breathe.add) — follow the tension curve there yourself"
    inner = src[arr[0] + 1:arr[1] - 1].strip()
    return src[:arr[0]] + "[" + (inner + ", " if inner else "") + quote(bus) + "]" + src[arr[1]:], None


def narrate_args(manifest):
    """The `reely narrate` options that made this manifest → (argv, None), or (None, why it cannot be repeated by itself)."""
    voice = str(manifest.get("voice") or "")
    args = []
    m = re.match(r"estimate (\d+) wpm", voice)
    if m:
        args = ["--estimate", "--rate", m.group(1)]
    elif voice.startswith("custom: "):
        args = ["--tts-cmd", voice[len("custom: "):]]
    elif re.match(r"(espeak-ng|espeak) (\S+) (\d+) wpm$", voice):
        _, v, rate = voice.split()[:3]
        args = ["--voice", v, "--rate", rate]
    elif voice.startswith("recording "):
        return None, f"the narration is a finished recording ({voice[len('recording '):]}): `reely narrate … --audio <file> --words <timestamps>` needs its word timestamps"
    else:
        return None, f"the manifest does not say how it was made (voice {voice!r})"
    for k in ("lead", "tail"):
        if isinstance(manifest.get(k), (int, float)) and not isinstance(manifest.get(k), bool):
            args += [f"--{k}", f"{manifest[k]:g}"]
    if isinstance(manifest.get("grid"), dict) and manifest["grid"].get("unit") in ("beat", "bar"):
        args += ["--grid", manifest["grid"]["unit"]]
    return args, None


def stale_narration(problems):
    """True when every build problem is one `reely narrate` fixes (the text, the pace or the grid moved since the manifest)."""
    said = [p for p in problems if "`reely narrate" in p and "no narration manifest" not in p]
    return bool(problems) and len(said) == len(problems)


def plan(report):
    """The judge's findings that carry a mechanical fix → [{measure, fix, finding}] in the order they are applied."""
    out = []
    for m in report["measures"]:
        if m["pass"] is not False:
            continue
        for f in m.get("findings") or []:
            if f.get("fix"):
                out.append({"measure": m["id"], "fix": f["fix"], "finding": f})
    if any(p["fix"]["type"] == "lanes" and p["fix"].get("bus") == "master" for p in out):
        # the whole mix's breath first: it moves what the curve shapes too, so the music's own lane waits for the next
        # judgement (written beside it in one pass, it can thin the music where no one speaks — a loop's wrap)
        out = [p for p in out if not (p["fix"]["type"] == "lanes" and p["fix"].get("bus", "music") == "music")]
    seen, uniq = set(), []
    for p in out:  # one //@texture static serves every scene the boil was found in
        key = json.dumps({"type": "texture"} if p["fix"]["type"] == "texture" else p["fix"], sort_keys=True)
        if key not in seen:
            seen.add(key)
            uniq.append(p)
    return uniq


def describe(fix):
    t = fix["type"]
    if t == "texture":
        return "//@texture static"
    if t == "pace":
        return f"pace: 'tight' on scene {fix['scene']}"
    if t == "land":
        return f"land: {fix['at']!r} on scene {fix['scene']}'s {fix['blockType']} block"
    if t == "lanes":
        return f"mix.lanes.{fix.get('bus', 'music')} from the tension curve ({len(fix.get('keys') or [])} keys)"
    return t


def apply_fix(src, fix, says, scenes):
    """One fix on the text → (new text, None) or (None, reason it is not safe)."""
    t = fix["type"]
    if t == "texture":
        sc = fix.get("scene")
        own = scenes[sc - 1].get("texture") if sc and sc <= len(scenes) else None
        if own:
            return None, f"scene {sc} sets its own texture ({own!r}) — change it there"
        return fix_texture(src)
    if t == "pace":
        return fix_pace(src, says, fix["scene"])
    if t == "land":
        return fix_land(src, says, fix["scene"], fix["at"], fix["blockType"])
    if t == "lanes":
        return fix_lanes(src, fix.get("keys"), fix.get("bus", "music"))
    return None, f"no mechanical fix for {t!r}"


# ── the loop ───────────────────────────────────────────────────────────────
def manifest_of(scene):
    """(the narration manifest's path, the audio beside it) named by //@narration, or (None, None)."""
    import build as builder
    meta = builder.parse_meta(Path(scene).read_text(encoding="utf-8"))
    name = meta.get("narration")
    if not name:
        return None, None
    path = Path(scene).parent / name
    try:
        audio = json.loads(path.read_text(encoding="utf-8")).get("audio")
    except (OSError, ValueError):
        audio = None
    return path, (Path(scene).parent / audio if audio else None)


class Run:
    """One `reely perfect`: the scene file, its backups, the log."""

    def __init__(self, scene, out, dry, say):
        self.scene, self.out, self.dry, self.say = Path(scene), Path(out), dry, say
        self.log, self.human, self.backed = [], [], False
        self.undo = self.out / "perfect.undo"

    def backup(self):
        """Before the first write: the scene file, its manifest and its narration audio, as they are."""
        if self.backed:
            return
        shutil.rmtree(self.undo, ignore_errors=True)
        self.undo.mkdir(parents=True)
        files = [self.scene] + [f for f in manifest_of(self.scene) if f is not None and f.is_file()]
        (self.undo / "files.json").write_text(json.dumps([str(f.resolve()) for f in files], indent=1), encoding="utf-8")
        for k, f in enumerate(files):
            shutil.copyfile(f, self.undo / f"{k}.{f.name}")
        self.backed = True

    def edit(self, old, new, why, pass_no):
        """Write the scene file (unless --dry-run), print and log the diff."""
        d = diff(old, new, self.scene.name)
        self.say(f"  ✎ {why['fix_text']}  ← {why['measure']}: {why['because']}")
        for ln in d.rstrip("\n").splitlines():
            self.say("      " + ln)
        self.log.append({"pass": pass_no, "measure": why["measure"], "because": why["because"], "fix": why["fix"], "file": str(self.scene), "diff": d, "written": not self.dry})
        if not self.dry:
            self.backup()
            self.scene.write_text(new, encoding="utf-8")

    def narrate(self, why, pass_no):
        """`reely narrate` the way the manifest was made → True when it ran."""
        path, _ = manifest_of(self.scene)
        try:
            manifest = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError, AttributeError):
            self.human.append(f"the narration manifest is stale and cannot be read ({path}) — run `reely narrate {self.scene}`")
            return False
        args, reason = narrate_args(manifest)
        if args is None:
            self.human.append(f"the narration manifest is stale and {reason}")
            return False
        cmd = [sys.executable, str(ROOT / "reely.py"), "narrate", str(self.scene), *args]
        shown = "reely narrate " + " ".join([str(self.scene), *args])
        self.say(f"  ✎ {shown}  ← {why}")
        self.log.append({"pass": pass_no, "measure": "build", "because": why, "fix": {"type": "narrate", "args": args}, "command": shown, "written": not self.dry})
        if self.dry:
            return True
        self.backup()
        r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=str(ROOT))
        if r.returncode != 0:
            self.human.append(f"`{shown}` failed: " + " ".join((r.stderr or r.stdout).strip().splitlines()[-2:]))
            return False
        for ln in r.stdout.splitlines()[:3]:
            self.say("      " + ln.strip())
        return True


def cause(p):
    """Why a fix is made, in one line: the finding of its measure."""
    f = p["finding"]
    if p["measure"] == "deadAir":
        return f"{f['seconds']:.1f} s of silence after the last word of scene {p['fix']['scene']}"
    if p["measure"] == "sync":
        return f"block {f['block']} of scene {f['scene']} arrives {f['late']:.2f} s after “{f['word'].lstrip('@')}”"
    if p["measure"] == "taste":
        return f.get("message") or f.get("advice") or "the scene lengths are even"
    if p["measure"] == "tension":
        return f"the measured tension follows the curve at r = {f.get('r', 0):.2f}: the music's level does not move with it"
    msg = f.get("message") or ""
    return (f"scene {f['scene']}: " if f.get("scene") else "") + (msg if len(msg) <= 160 else msg[:157] + "…")


def can_renarrate(scene):
    """(True, None) when `reely narrate` can time the video again the way its manifest was made (or it has none), else (False, why)."""
    path, _ = manifest_of(scene)
    if path is None:
        return True, None
    try:
        args, why = narrate_args(json.loads(path.read_text(encoding="utf-8")))
    except (OSError, ValueError, AttributeError):
        return False, f"the manifest cannot be read ({path.name})"
    return (True, None) if args is not None else (False, why)


def keep(scene):
    """The scene file, its manifest and its audio as bytes, in memory → what put_back writes again."""
    files = [Path(scene)] + [f for f in manifest_of(scene) if f is not None and f.is_file()]
    return {str(f): f.read_bytes() for f in files}


def put_back(kept, say=print):
    for f, data in kept.items():
        Path(f).write_bytes(data)
        say(f"  ↺ {f}")


def broken(prev, rep):
    """The required measures that passed in `prev` and fail in `rep` (an edit that cost the video what it had) → [label]."""
    if not prev or not rep:
        return []
    was = {m["id"]: m.get("pass") for m in prev["measures"]}
    return [m["name"] for m in rep["measures"] if m.get("required") and m.get("pass") is False and was.get(m["id"]) is True]


def build_problems(scene):
    import build as builder
    try:
        builder.build(Path(scene), quiet=True)
        return []
    except builder.BuildError as e:
        return list(e.args[0]) if isinstance(e.args[0], list) else [str(e.args[0])]


def reached(rep, a):
    """The bar cleared — and the score at the aim, when `--score` asks for more than the bar does."""
    return bool(rep["pass"]) and rep["score"] + 1e-9 >= (getattr(a, "score", None) or 0)


def perfect(a, say=print):
    """The loop → (exit code, report)."""
    from tools import judge as J
    scene = Path(a.scene)
    if not scene.is_file():
        raise J.JudgeError(f"no such file {scene}")
    name = re.sub(r"\.scene$", "", scene.stem)
    out = Path(a.out) if a.out else ROOT / "out" / name
    run = Run(scene, out, a.dry_run, say)
    bar = J.load_bar(a.bar)
    applied, rep, passes = set(), None, 0
    last = None  # (the report before the last pass's edits, the files then)

    def undo_if_broken(rep):
        """Template drift (a scene ≥ 80 % like a delivered one in videos/.ledger.json, `reely fingerprint`) is listed for a person
with the re-layout tools/relayout.py measured under the bar, as a diff (--no-layout skips it; `reely fingerprint … --fix`
writes it after you have looked at its frame).
A pass whose edits fail a required measure that passed before is taken back → the report to keep."""
        lost = broken(last and last[0], rep)
        if not lost:
            return None
        put_back(last[1], say)
        for e in run.log:
            if e["pass"] == passes - 1:
                e["reverted"] = True
        run.human.append(f"the last pass's edits cost the video a required measure it passed ({', '.join(lost)}) and were taken back — they need a decision")
        return last[0]

    for passes in range(1, a.passes + 1):
        say(f"── pass {passes} ──")
        probs = build_problems(scene)
        if probs and stale_narration(probs):
            if not run.narrate("the build refuses the narration manifest: " + probs[0], passes) or a.dry_run:
                break
            probs = build_problems(scene)
        if probs:
            run.human.append("the video does not build:\n    " + "\n    ".join(probs))
            break
        rep = J.judge(scene, bar, None, True, a.out, a.chrome, a.workers, False, say, source="proxy")
        for m in rep["measures"]:
            say(J.line(m))
        say(f"  score {rep['score']:.0f}/100 · " + ("✓ clears the bar" if rep["pass"] else "✗ below the bar")
            + (f" · under the aim of {a.score:g}" if rep["pass"] and not reached(rep, a) else ""))
        back = undo_if_broken(rep)
        if back is not None:
            rep = back
            break
        if reached(rep, a):
            break
        says = [s.get("say") for s in rep["scenes"]]
        wrote, narrate_after = False, False
        src = scene.read_text(encoding="utf-8")
        kept = keep(scene)  # this pass's starting point: what an edit that breaks the build goes back to
        last = (rep, kept)
        renarrate = can_renarrate(scene)
        for p in plan(rep):
            key, label, because = json.dumps(p["fix"], sort_keys=True), describe(p["fix"]), cause(p)
            if key in applied:
                run.human.append(f"{label} was applied and the {J.LABEL[p['measure']]} measure still fails there ({because}) — it needs a decision")
                continue
            new, reason = apply_fix(src, p["fix"], says, rep["scenes"])
            if new is not None and p["fix"]["type"] == "pace" and not renarrate[0]:
                new, reason = None, f"the pace is an input of the narration and {renarrate[1]}"
            if new is None:
                run.human.append(f"{J.LABEL[p['measure']]}: {because} — {label} is not safe here: {reason}")
                continue
            applied.add(key)
            run.edit(src, new, {"fix_text": label, "measure": J.LABEL[p["measure"]], "because": because, "fix": p["fix"]}, passes)
            src, wrote = new, True
            narrate_after |= p["fix"]["type"] == "pace"
        if not wrote:
            break
        if a.dry_run:
            if narrate_after:
                say("  (then `reely narrate` again: a scene's pace is an input of the narration)")
            break
        probs = build_problems(scene)
        if probs and stale_narration(probs) and run.narrate("the pace changed: " + probs[0], passes):
            probs = build_problems(scene)
        if probs:  # an edit that breaks the build (or a narration that could not follow it) is taken back
            put_back(kept, say)
            run.human.append("this pass's edits broke the build and were taken back:\n    " + "\n    ".join(probs))
            for e in run.log:
                if e["pass"] == passes:
                    e["reverted"] = True
            break
    else:
        if not a.dry_run:
            passes += 1  # the judging after the last pass's edits
            rep = J.judge(scene, bar, None, True, a.out, a.chrome, a.workers, False, say, source="proxy")
            rep = undo_if_broken(rep) or rep
            passes -= 1
    if getattr(a, "layout", True) and rep is not None:
        run.human += layout_left(scene, a.chrome, say)
    return finish(run, rep, passes, out, say, getattr(a, "score", None))


def layout_left(scene, chrome=None, say=print):
    """
    Template drift (`reely fingerprint`): every scene ≥ 80 % like a delivered one, with the re-layout tools/relayout.py
    measured under the bar, as a diff → lines for the human list. Never written here: another composition changes the
    picture, so a person looks at its frame first (`reely fingerprint … --fix` writes it).
    """
    from tools import fingerprint as F
    try:
        led = F.load_ledger()
        if not any(v.get("name") != F.name_of(scene) for v in led.get("videos", [])):
            return []
        fp = F.measure([scene], chrome, lambda s: None)[0]
        findings = F.compare(fp, led)
        if not findings:
            return []
        say("── layout ──")
        props = F.propose_all(fp, findings, led, chrome, False, say)
    except Exception as e:  # noqa: BLE001 - the layout check is advice: a failure of it is one line, never the run's end
        return [f"layout: the fingerprint could not be measured ({str(e).splitlines()[0][:160]})"]
    out = []
    for f, p in zip(sorted(findings, key=lambda f: f["scene"]), props):
        if p.get("best"):
            out.append(f"layout: {f['message']}\n      → {p['best']['label']} ({p['best']['shared']:.0%} like any delivered scene; "
                       f"`reely fingerprint {scene} --fix` writes it):\n      " + p["diff"].rstrip().replace("\n", "\n      "))
        else:
            out.append(f"layout: {f['message']}" + (f" ({p['refused']})" if p.get("refused") else " — no measured re-layout goes under the bar"))
    return out


def finish(run, rep, passes, out, say, aim=None):
    """The verdict, what is left for a human, the log → exit code."""
    from tools import judge as J
    left = []
    if rep:
        fixable = {json.dumps(p["fix"], sort_keys=True) for p in plan(rep)}
        for m in rep["measures"]:
            if m["pass"] is False:
                where = "; ".join((J.at_text(w) if w.get("scene") else "the whole video") + f" — {w.get('what', '')}" for w in m["where"][:3])
                mech = all(json.dumps(f["fix"], sort_keys=True) in fixable for f in m.get("findings") or [] if f.get("fix")) and any(f.get("fix") for f in m.get("findings") or [])
                if not (mech and run.dry):
                    how = (m.get("fix") or {}).get("text") or m.get("advice")
                    left.append(f"{m['name']}: {m['text']}" + (f"\n      {where}" if where else "") + (f"\n      → {how}" if how else ""))
    ok = bool(rep and rep["pass"] and rep["score"] + 1e-9 >= (aim or 0))
    report = {"scene": str(run.scene), "passes": passes, "dryRun": run.dry, "pass": ok, "score": rep and rep["score"], "aim": aim, "edits": run.log,
              "human": run.human + left, "undo": str(run.undo) if run.backed else None}
    out.mkdir(parents=True, exist_ok=True)
    (out / "perfect.latest.json").write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding="utf-8")
    say("── result ──")
    wrote = [e for e in run.log if e["written"] and not e.get("reverted")]
    say(f"  {len(wrote)} edit(s) written" + (f", {len(run.log)} proposed (--dry-run)" if run.dry else "") + f" in {passes} pass(es)"
        + (f" · score {rep['score']:.0f}/100 · " + ("✓ clears the bar" if rep["pass"] else "✗ below the bar")
           + (f" · {'✓' if ok else '✗'} the aim of {aim:g}" if aim and rep["pass"] else "") if rep else ""))
    if report["human"]:
        say("  only you can fix:" if not run.dry else "  left after these edits (judge again once they are written):")
        for h in report["human"]:
            say(f"  • {h}")
    if run.backed:
        say(f"  undo: reely perfect {run.scene} --undo   (the files before the first edit are in {run.undo})")
    say(f"  → {out / 'perfect.latest.json'}")
    return (0 if ok else 1), report


def restore(undo, say=print):
    """Put back the files a run backed up → the number restored."""
    try:
        files = json.loads((Path(undo) / "files.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return 0
    for k, f in enumerate(files):
        src = Path(undo) / f"{k}.{Path(f).name}"
        if src.is_file():
            shutil.copyfile(src, f)
            say(f"  ↺ {f}")
    return len(files)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely perfect", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("scene", help="a scene file")
    ap.add_argument("--dry-run", action="store_true", help="judge once and print the diffs, without writing anything")
    ap.add_argument("--score", type=float, help="go on past the bar until the headline score is at least this (e.g. 95)")
    ap.add_argument("--passes", type=int, default=4, help="render → judge → fix rounds at most (default 4)")
    ap.add_argument("--undo", action="store_true", help="put back the scene file, its manifest and its audio as they were before the last run's first edit")
    ap.add_argument("--bar", help="the bar (default judge.bar.json)")
    ap.add_argument("--workers", type=int, default=2, help="browsers for the proxy render (default 2)")
    ap.add_argument("--out", help="where the reports go (default: out/<name>/)")
    ap.add_argument("--chrome", help="the Chromium to use (default: $REELY_CHROME, then record.py's search)")
    ap.add_argument("--no-layout", dest="layout", action="store_false", help="skip the template-drift check against videos/.ledger.json and its re-layout diffs")
    a = ap.parse_args(argv)
    try:
        import build as builder
        builder.console()
    except Exception:  # noqa: BLE001
        pass
    if a.passes < 1:
        print("reely perfect: --passes must be 1 or more", file=sys.stderr)
        return 2
    if a.undo:
        name = re.sub(r"\.scene$", "", Path(a.scene).stem)
        undo = (Path(a.out) if a.out else ROOT / "out" / name) / "perfect.undo"
        n = restore(undo)
        if not n:
            print(f"reely perfect: nothing to undo — {undo} holds no backup", file=sys.stderr)
            return 2
        print(f"✓ {n} file(s) put back as they were before the last `reely perfect` of {a.scene}")
        return 0
    from tools import judge as J
    try:
        code, _ = perfect(a)
    except J.JudgeError as e:
        print(f"reely perfect: {e}", file=sys.stderr)
        return 2
    return code


if __name__ == "__main__":
    sys.exit(main())
