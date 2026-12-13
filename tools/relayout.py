#!/usr/bin/env python3
"""
relayout.py — another composition for a scene that repeats a delivered layout (`reely fingerprint --propose / --fix`,
`reely perfect`'s list), and block arrangements for a new scaffold that the ledger has not seen much of.

    reely fingerprint videos/x.scene.js --propose     each scene ≥ 80 % like a delivered one: the measured best re-layout, as a diff
    reely fingerprint videos/x.scene.js --fix         …and write it (only one that clears the bar and the layout QA)

A proposal never changes what a scene says or shows — its title, say, object, label, numbers stay — only where its
blocks sit: two blocks swap their slots or turn from a stack into a row; one block moves to one side of the stage or
lower and smaller (`box:`), or a counter's icon becomes a figure of its own above the number (`blocks: [figure, counter]`).
Every candidate is built and measured in the browser exactly as `reely fingerprint` measures (the same frames, the
same 90 px cells), its layout QA run on the same frames; the one taken is the candidate with the least likeness to any
delivered scene that is under the bar (WARN, 80 %) and has no layout error — a centred one before one pushed to a side
of the stage (`choose`), ties to the earlier, plainer edit.

Arrangements (pure; `reely concepts --scaffold` and `reely new` use them): ARRANGEMENTS is a small library of block
compositions written as scene-file text; `arrangements(n, ledger, roles)` deals one per scene, the ones the ledger's
delivered scenes use least first, never the same one twice in a row.

Tests: tests/unit/relayout_test.py (the candidates and the dealing, no browser); tests/browser/relayout.py (trees s10
measured, proposed, below the bar).
"""
import difflib
import re
import sys
import tempfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tools import _scenesrc as S  # noqa: E402
from tools import fingerprint as F  # noqa: E402

# the stage (Reel.ZONES.stage at 9:16): x 120–960, y 540–1330
STAGE = {"x": 120, "y": 540, "w": 840, "h": 790}
BOXES = [  # one block alone, placed off the template's centre: lower and smaller, to one side
    ("left", "{ x: 120, y: 640, w: 560, h: 690 }"),
    ("right", "{ x: 400, y: 640, w: 560, h: 690 }"),
    ("low", "{ x: 210, y: 760, w: 660, h: 570 }"),
    ("left", "{ x: 120, y: 600, w: 680, h: 730 }"),  # wider: a long label keeps its size
    ("right", "{ x: 280, y: 600, w: 680, h: 730 }"),
    ("low", "{ x: 120, y: 820, w: 840, h: 510 }"),  # the whole width, low: the label keeps one line
    ("high", "{ x: 120, y: 540, w: 840, h: 560 }"),  # the whole width, high: air between it and the captions
]
# The compositions of blocks.js (`compose:`, Reel.blocks.compositions() — tests/unit/compose.test.js keeps the two equal):
# the same parts in another arrangement across the whole stage, the hero at least as large as in the default layout.
# Each: (name, what it needs of the block: a key that must be there, or a key: value it must not have).
COMPOSITIONS = {
    "figure": [("hero-left", None), ("hero-right", None), ("thirds", None)],
    "counter": [("number", None), ("hero-left", "object")],
    "comparison": [("diagonal", None)],
    "flow": [("stairs", "!direction=right")],
    "timeline": [("zigzag", "!direction=right")],
    "graph": [("rows", "!kind=line")],
    "zoom": [("mirror", None)],
}
SWAP = {"top": "bottom", "bottom": "top", "left": "right", "right": "left"}
TURN = {"top": "left", "bottom": "right", "left": "top", "right": "bottom"}


class RelayoutError(Exception):
    """The scene cannot be re-laid out from its text (the reason is the message)."""


# ── candidates (pure: the scene file's text in, edited texts out) ──────────
def _str(node):
    return node.value if node is not None and node.kind == "str" else None


def _scene_node(src, index):
    nodes, why = S.scene_nodes(src)
    if why:
        raise RelayoutError(why)
    if not 0 <= index < len(nodes):
        raise RelayoutError(f"there is no scene {index + 1} (the file has {len(nodes)})")
    node, why = nodes[index]
    if node is None:
        raise RelayoutError(f"scene {index + 1}: {why}")
    return node


def _without(src, obj, keys):
    """The object's text with `keys` taken out (the source text of the object node alone)."""
    text = src[obj.start:obj.end]
    for k in keys:
        sub = S.parse_value(S.lex(text), 0)[0]
        if sub.prop(k) is not None:
            text = S.remove_prop(text, sub, k)
    return text


def _with(text, key, value_text):
    """An object's text with `key: value_text` set (replaced, or inserted where its neighbours sit)."""
    node = S.parse_value(S.lex(text), 0)[0]
    p = node.prop(key)
    if p is not None:
        return S.replace_node(text, p.value, value_text)
    return S.insert_prop(text, node, key, value_text)


def _replace_prop(src, obj, key, new_key, value_text):
    """The scene object `obj` with its property `key` replaced by `new_key: value_text` (same place) → new source."""
    p = obj.prop(key)
    end = p.value.end
    return src[:p.start] + f"{new_key}: {value_text}" + src[end:]


def candidates(src, index):
    """
    The other compositions of scene `index` (0-based) → [(label, new source)], plainest first. Refused (RelayoutError):
    a scene built by code, a block list written as an expression, a block without a literal `type`, or a scene with no block.
    """
    obj = _scene_node(src, index)
    one, many = obj.prop("block"), obj.prop("blocks")
    out = []
    if many is not None:
        arr = many.value
        if arr.kind != "array" or any(it.kind != "object" for it in arr.items):
            raise RelayoutError(f"scene {index + 1}: its `blocks` is not a list of objects written in the file")
        items = arr.items
        if len(items) == 1:
            return _single(src, obj, "blocks", items[0], index)
        slots = [(_str(it.prop("slot").value) if it.prop("slot") else "full") for it in items]
        if len(items) == 2 and all(s in SWAP for s in slots):
            for label, table in (("swap the two blocks' slots", SWAP), ("turn the stack into a row", TURN)):
                new = src
                for it, s in sorted(zip(items, slots), key=lambda x: -x[0].start):  # from the end: offsets stay valid
                    new = S.replace_node(new, it.prop("slot").value, S.js_string(table[s], it.prop("slot").value.quote or "'"))
                out.append((f"{label} ({' + '.join(slots)} → {' + '.join(table[s] for s in slots)})", new))
        return out
    if one is None:
        raise RelayoutError(f"scene {index + 1} has no block: there is no composition to move")
    if one.value.kind != "object":
        raise RelayoutError(f"scene {index + 1}: its block is not an object written in the file")
    return _single(src, obj, "block", one.value, index)


def _single(src, obj, key, blk, index):
    typ = _str(blk.prop("type").value) if blk.prop("type") else None
    if not typ:
        raise RelayoutError(f"scene {index + 1}: its block has no literal `type`")
    plain = _without(src, blk, ["slot", "box", "compose"])
    out = []
    have = _str(blk.prop("compose").value) if blk.prop("compose") else None
    for name, need in COMPOSITIONS.get(typ, []):
        if name == have or not _fits(blk, need):
            continue
        new_blk = _with(plain, "compose", S.js_string(name, "'"))
        value = new_blk if key == "block" else f"[{new_blk}]"
        out.append((f"the {typ} composed '{name}' (compose: '{name}')", _replace_prop(src, obj, key, key, value)))
    if typ == "cutaway":  # its own mirror: the section on the other side, the labels on this one (the same sizes)
        side = "right" if (_str(blk.prop("side").value) if blk.prop("side") else "right") == "left" else "left"
        new_blk = _with(plain, "side", S.js_string(side, "'"))
        value = new_blk if key == "block" else f"[{new_blk}]"
        out.append((f"the cutaway mirrored, its labels on the {side} (compose: side '{side}')", _replace_prop(src, obj, key, key, value)))
    obj_name = _str(blk.prop("object").value) if blk.prop("object") else None
    if typ == "counter" and obj_name:
        # the counter's icon as a figure of its own above the number: the hero gets the upper half, the count the lower
        time = next((f", {k}: {src[blk.prop(k).value.start:blk.prop(k).value.end]}" for k in ("at", "land") if blk.prop(k)), "")
        fig = f"{{ type: 'figure', object: {S.js_string(obj_name)}, slot: 'top'{time} }}"
        rest = re.sub(r"\s+", " ", _with(_without(src, blk, ["object", "box", "slot"]), "slot", "'bottom'"))
        out.append((f"the {obj_name} becomes a figure above the counter (blocks: figure top + counter bottom)",
                    _replace_prop(src, obj, key, "blocks", f"[{fig}, {rest}]")))
    for name, box in BOXES:
        new_blk = _with(plain, "box", box)
        value = new_blk if key == "block" else f"[{new_blk}]"
        where = {"left": "to the left of the stage", "right": "to the right of the stage", "low": "lower and smaller", "high": "higher and smaller"}[name]
        out.append((f"the {typ} {where} (box: {box})",
                    _replace_prop(src, obj, key, key, value)))
    return out


def _fits(blk, need):
    """Whether a block written in the file can take a composition that needs `need` ('object': the key is there;
    '!direction=right': not that value)."""
    if not need:
        return True
    if need.startswith("!"):
        k, v = need[1:].split("=")
        return _str(blk.prop(k).value) != v if blk.prop(k) else True
    return blk.prop(need) is not None


def diff(old, new, name):
    return "".join(difflib.unified_diff(old.splitlines(True), new.splitlines(True), f"a/{name}", f"b/{name}", n=1))


# ── arrangements for a scaffold (pure) ─────────────────────────────────────
# Each: (the blocks as the ledger records them, the scene-file text, the roles it suits). Placeholders are <…> as the
# scaffolds write them.
ARRANGEMENTS = [
    (("figure:full",), "block: { type: 'figure', object: 'question', label: '<the question>', at: 0 }", ("hook", "closer")),
    (("figure:box",), "block: { type: 'figure', object: 'question', label: '<the question>', at: 0, box: { x: 210, y: 640, w: 660, h: 690 } }", ("hook",)),
    (("counter:bottom", "figure:top"), "blocks: [{ type: 'figure', object: 'star', slot: 'top', at: 0 }, { type: 'counter', to: 100, suffix: '%', label: '<the number>', slot: 'bottom' }]", ("turn",)),
    (("figure:left", "flow:right"), "blocks: [{ type: 'figure', object: 'drop', slot: 'left' }, { type: 'flow', steps: [{ label: '<first>' }, { label: '<then>' }], slot: 'right' }]", ("middle",)),
    (("comparison:full",), "block: { type: 'comparison', left: { object: 'sun', label: '<what we expect>' }, right: { object: 'moon', label: '<what happens>' } }", ("curiosity", "middle")),
    (("figure:box",), "block: { type: 'figure', object: 'star', label: '<what changes>', box: { x: 120, y: 640, w: 560, h: 690 } }", ("middle", "closer")),
    (("flow:full",), "block: { type: 'flow', steps: [{ label: '<first>' }, { label: '<then>' }, { label: '<so>' }] }", ("middle",)),
    (("figure:bottom", "timeline:top"), "blocks: [{ type: 'timeline', direction: 'right', events: [{ when: '<before>', label: '<it was>' }, { when: '<after>', label: '<it is>' }], slot: 'top' }, { type: 'figure', object: 'globe', slot: 'bottom' }]", ("payoff",)),
    (("graph:full",), "block: { type: 'graph', data: [{ label: '<a>', value: 1 }, { label: '<b>', value: 3 }], highlight: 1 }", ("middle", "turn")),
    (("counter:box",), "block: { type: 'counter', to: 100, suffix: '%', label: '<the number>', object: 'star', box: { x: 400, y: 640, w: 560, h: 690 } }", ("turn",)),
    (("cutaway:full",), "block: { type: 'cutaway', layers: [{ label: '<top>' }, { label: '<middle>' }, { label: '<bottom>' }] }", ("middle",)),
]


def ledger_use(ledger):
    """How often the delivered scenes used each arrangement (their block lists, sorted) → Counter."""
    use = Counter()
    for v in (ledger or {}).get("videos", []):
        for sp in v.get("scenes", []):
            if sp.get("blocks"):
                use[tuple(sorted(sp["blocks"]))] += 1
    return use


def role_of(beat):
    """A director's beat id (tools/_rhythm.roles, director.js) → the role ARRANGEMENTS name: hook curiosity turn payoff closer, else middle."""
    beat = str(beat or "")
    return beat if beat in ("hook", "curiosity", "turn", "payoff", "closer") else "middle"


def arrangements(n, ledger=None, roles=None):
    """
    One arrangement per scene → [(blocks key, scene-file text)]: for each scene, among those that suit its role (all when
    none suits), the one the ledger's delivered scenes used least and this video has used least so far, never the
    one before it; ties keep the library's order. Deterministic.
    """
    use, mine, out, last = ledger_use(ledger), Counter(), [], None
    for i in range(n):
        role = role_of(roles[i]) if roles and i < len(roles) else None
        pool = [a for a in ARRANGEMENTS if role in a[2]] or ARRANGEMENTS
        pool = [a for a in pool if a[0] != last] or pool
        best = min(pool, key=lambda a: (mine[a[0]], use[tuple(sorted(a[0]))], ARRANGEMENTS.index(a)))
        mine[best[0]] += 1
        last = best[0]
        out.append((best[0], best[1]))
    return out


# ── measuring (the browser) ────────────────────────────────────────────────
SCENE_JS = """(arg) => { const [i, times] = arg, out = [];
  for (const t of times) { const L = player.layout(t); if (L.scene !== i) continue; out.push(L); }
  const blocks = (player.scenes[i].blocks || []).filter(b => b && b.type).map(b => ({ type: String(b.type), slot: b.box ? 'box' : b.compose ? String(b.compose) : String(b.slot || 'full') }));
  return { blocks, looks: out }; }"""


def measure_scene(browser, scene_path, index, src=None):
    """The scene's print and its layout errors on the fingerprint's frames → (print, [error lines]). src: another text for the file."""
    import build as builder
    import sheet
    scene_path = Path(scene_path)
    tmp_scene = None
    try:
        if src is not None:  # beside the original, so its //@narration and other paths still resolve
            tmp_scene = scene_path.with_name(f".relayout-{F.name_of(scene_path)}.scene.js")
            tmp_scene.write_text(src, encoding="utf-8")
        with tempfile.TemporaryDirectory(prefix="reely-relayout-") as tmp:
            try:
                html = builder.build(tmp_scene or scene_path, out_dir=tmp, name=F.name_of(scene_path), quiet=True)
            except builder.BuildError as e:
                probs = e.args[0] if isinstance(e.args[0], list) else [str(e.args[0])]
                return None, ["does not build: " + "; ".join(map(str, probs))[:300]]
            _, starts = sheet.read_format(html)
            log = []
            page = sheet.open_player(browser, html, log)
            a, b = starts[index], starts[index + 1]
            times = sorted({round(a + (b - a) * k, 3) for k in F.LOOKS} | {round(max(a, b - 0.25), 3)})
            got = page.evaluate(SCENE_JS, [index, times])
            page.close()
    finally:
        if tmp_scene is not None and tmp_scene.exists():
            tmp_scene.unlink()
    frames, errors = [], []
    for L, t in zip(got["looks"], times):
        frames.append([{"kind": it["kind"], "text": it.get("text"), "x": it["x"], "y": it["y"], "w": it["w"], "h": it["h"], "own": it.get("own")}
                       for it in L.get("items") or [] if it.get("scene") is None or it.get("scene") == L["scene"]])
        for _key, level, msg, _box in sheet.layout_findings(L, t):
            if level == "error":
                errors.append(f"t={t:.2f}s {msg}")
    sp = F.scene_print(index, got["blocks"], frames)
    sp["hero"] = hero_area(frames)
    return sp, errors


def hero_area(frames):
    """The scene's hero: the largest figure or label it lays out once settled (px², the largest over the frames) — a
    re-layout must not make it smaller. Measured in the world, before the camera (a mark's `own` box when the camera moved
    it): the size the layout gives it, not how far the scene's push-in has come — the safe guard holds a push-in back for a
    hero set against the margin, and that is the camera's choice, not the layout's."""
    size = lambda it: (it.get("own") or it)["w"] * (it.get("own") or it)["h"]  # noqa: E731
    return round(max((size(it) for items in frames for it in items if it.get("kind") in F.MARKS), default=0.0))


def closest(sp, ledger, own):
    """The delivered scene most like the print `sp` (other videos than `own`) → (shared, video, scene) or (0, None, None)."""
    best = (0.0, None, None)
    for v in ledger.get("videos", []):
        if v.get("name") == own:
            continue
        for other in v.get("scenes", []):
            if F.judged(other):
                shared, _ = F.likeness(sp, other)
                if shared > best[0]:
                    best = (shared, v["name"], other["scene"])
    return best


def propose(scene, index, ledger, browser, say=print):
    """
    The re-layouts of scene `index` (0-based), each measured → {before, tried: [{label, shared, video, scene, errors, hero}],
    best, diff, src}. best is None when no candidate clears the bar without a layout error and keeps the hero. The candidates
    are measured rank by rank (`rank`): once a rank has an eligible one, the lower ranks are not measured.
    """
    scene = Path(scene)
    src = scene.read_text(encoding="utf-8")
    own = F.name_of(scene)
    sp0, err0 = measure_scene(browser, scene, index)
    before = closest(sp0, ledger, own)
    tried, rows = [], []
    cands = sorted(candidates(src, index), key=lambda c: rank(c[0]))  # stable: the plainer edit first within a rank
    for n, (label, new) in enumerate(cands):
        if n and rank(cands[n - 1][0]) != rank(label) and choose(rows, sp0.get("hero", 0)):
            break  # a better rank already has an eligible re-layout: the rest would never be taken
        sp, errs = measure_scene(browser, scene, index, new)
        if sp is None:
            tried.append({"label": label, "shared": None, "errors": errs})
            continue
        shared, video, other = closest(sp, ledger, own)
        row = {"label": label, "shared": round(shared, 3), "video": video, "scene": other, "errors": errs[:3], "cells": len(F.tagged(sp)), "hero": sp.get("hero", 0)}
        tried.append(row)
        hero = row["hero"] / sp0["hero"] if sp0.get("hero") else 1.0
        say(f"    tried: {label} — {shared:.0%} like {video} s{other} · hero {hero:.0%}" + (f" · {len(errs)} layout error(s): {errs[0]}" if errs else ""))
        rows.append((row, new))
    best = choose(rows, sp0.get("hero", 0))
    out = {"scene": index + 1, "before": {"shared": round(before[0], 3), "video": before[1], "scene": before[2], "errors": err0[:3], "hero": sp0.get("hero", 0)}, "tried": tried,
           "best": best[0] if best else None, "src": best[1] if best else None,
           "diff": diff(src, best[1], scene.name) if best else None}
    return out


OFF_CENTRE = ("to the left of the stage", "to the right of the stage")
HERO_KEEP = 0.97  # a re-layout keeps the scene's hero (its largest figure or label) at least this share of its size


def rank(label):
    """The order re-layouts are preferred in: 0 a composition (compose: — the parts rearranged, the hero as large),
    1 the slots of two blocks or a split counter, 2 a box lower / higher, 3 a box pushed to a side of the stage."""
    if "(compose: " in label:
        return 0
    if any(w in label for w in OFF_CENTRE):
        return 3
    return 2 if "(box: " in label else 1


def choose(rows, hero=0):
    """
    The re-layout to take from the measured candidates [(row, src)] (row: label, shared, errors, hero) → (row, src) or None.
    Eligible: no layout error, under the bar (WARN), and a hero at least HERO_KEEP of the scene's own (`hero`, px²; 0:
    not measured). By `rank` — a composition before slots, slots before a box, a box pushed to a side of the stage
    (a block off the frame's axis reads as a mistake at full size) last; within a rank the least likeness (ties of 2
    points or less go to the earlier, plainer edit).
    """
    ok = [r for r in rows if r[0].get("shared") is not None and not r[0].get("errors") and r[0]["shared"] < F.WARN
          and not (hero and r[0].get("hero") is not None and r[0]["hero"] < hero * HERO_KEEP)]
    for level in range(4):
        best = None
        for r in ok:
            if rank(r[0]["label"]) != level:
                continue
            if best is None or r[0]["shared"] < best[0]["shared"] - 0.02:
                best = r
        if best is not None:
            return best
    return None


def drift_scenes(findings):
    """The scenes (0-based) a fingerprint's findings flag as drift or equal."""
    return sorted({f["scene"] - 1 for f in findings})
