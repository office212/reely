"""
_fixes.py — a fix for every measure `reely judge` fails: one instruction line and, where the scene file can say it, the
edit as a unified diff of the scene file (tools/perfect.py's text edits: //@texture static, pace: 'tight', land:,
mix.lanes.music from the tension curve, `transition: { intro: false }`, a title `at: 0`, a camera move, another
camera size or light rig on a realistic shot).

    suggest(measure, ctx) → {"text": one line, "diff": unified diff | None, "edits": [what the diff does]}

`ctx` = {src (the scene file's text), name (its file name), says (every scene's say, or None), scenes (the judge's
per-scene facts), shots (realism.SHOTS_JS), style, starts, scene (the path, for commands)}. Pure: nothing is written —
`reely perfect` applies the safe ones itself; the rest are for a person to read and apply.
"""
from tools import perfect as P

REALISM_ADVICE = {
    "lens": "a portrait lens on the face: `camera: { lens: 85 }` (never under 50 mm on a close-up)",
    "focus": "the focus on the near eye: `focus: 'subject'` on the shot",
    "key": "a portrait rig with a soft key at three quarters: `light: 'loop'`, `'rembrandt'` or `'window'`",
    "modeling": "a key / fill ratio of 2…6 across the face: a portrait rig (`light: 'loop'`) and `camera.angle: '3/4'`",
    "catchlight": "a light the eyes can mirror: a portrait rig or `light: 'window'`, the face toward the key",
    "skin": "no colour cast on the face: a `look` with `protect` (0.65) or `look: 'natural'`",
    "flush": "the person's own complexion: drop `options.complexion: false`, or give them another `seed`",
    "flyaway": "hair that is not a helmet: a head style with flyaways (`hair: 'long'`, `'curly'`), not `quality` under 0.5",
    "texture": "the skin's fine relief: a closer size (`headshot`) or the full tier when recording",
    "eyes": "natural eyes: no `scale` on a person; the child is `child`, not a small adult",
    "asymmetry": "a face a little off a mirror: drop `complexion: { asymmetry: 0 }`",
    "pupils": "pupils that differ a little: the default eyes (do not override `pupil`)",
    "clean": "no speckle on the head: the full tier, hair `quality` 0.5 or more",
    "life": "a head that wanders: drop `micro: false` / a static `gaze` track",
    "drift": "a drift that is not one sine: drop a looping `gaze` track or `face` keys on a cycle",
    "blinks": "irregular blinks: drop `blink: false`",
    "saccades": "eyes that jump: the default gaze (`'camera'`) or `'conversation'`",
    "micro": "a face that drifts between blinks: drop `micro: false`",
    "idle": "a body that breathes and shifts its weight: drop a held `pose`",
    "cloth": "clothes that fold and swing: the outfit's own sleeves and skirt (no `shells: true`)",
    "ground": "a person standing on the floor: drop `contact: false` and keep the feet in a set",
    "operator": "a moving shot held by hands: `camera.handheld` 0.25 (not 0) on a moving shot of a person",
    "gamut": "no clipped channel in the subject: `exposure` lower by a third of a stop, or a softer `look`",
    "exposure": "the subject neither clipped nor crushed: `exposure` ± a third of a stop",
    "presence": "the subject against its background: a rim light (`light: 'loop'`), haze behind, a darker set",
}


def _apply(src, edits):
    """Apply edit functions (src → (new, why)) in turn → (new text, [what was applied], [why not])."""
    done, refused, new = [], [], src
    for label, fn in edits:
        out, why = fn(new)
        if out is None:
            refused.append(f"{label}: {why}")
        else:
            new = out
            done.append(label)
    return new, done, refused


def _scenes(m):
    """The 1-based scenes a measure's `where` names, in order, once each."""
    return list(dict.fromkeys(w["scene"] for w in m.get("where") or [] if w.get("scene")))


def _writes(src, says, scene, key):
    """Does scene `scene` of the file write `key`?"""
    if not src:
        return False
    obj = P.scene_obj(src, says, scene)
    if not obj:
        return False
    code, strings = P.scan(src)
    return key in P.keys_of(src, code, strings, obj)


def hook(m, ctx):
    checks = {f["check"]: f["pass"] for f in m.get("findings") or []}
    src, says = ctx["src"], ctx["says"]
    texts, edits = [], []
    if checks.get("frame 0") is False:
        texts.append("start on the composed scene: `transition: { intro: false }` on scene 1, with the block `at: 0` and the title `at: 0`")
        edits.append(("transition: { intro: false } on scene 1", lambda s: P.fix_scene_key(s, says, 1, "transition", "{ intro: false }")))
    if checks.get("title") is False:
        texts.append("scene 1's headline on screen by 1.5 s: `title: { text: '…', at: 0 }`")
        edits.append(("the title at: 0 on scene 1", lambda s: P.fix_title_at0(s, says, 1)))
    if checks.get("change") is False or checks.get("still") is False:
        if _writes(src, says, 1, "camera"):
            # a named move eases in from rest (ioSine): its first half-second barely moves, and the hook is still
            texts.append("scene 1's camera eases in from rest, so the opening barely moves: give its move an ease that starts at speed "
                         "(`camera: { move: 'push-in', ease: 'outCubic' }`) or a block that enters at once")
        else:
            texts.append("make the opening move from the first frame: a camera move on scene 1 (`camera: 'push-in'`) or a block that enters at once")
            if ctx.get("style") != "realistic":
                edits.append(("camera: 'push-in' on scene 1", lambda s: P.fix_scene_key(s, says, 1, "camera", "'push-in'")))
    if checks.get("first word") is False:
        texts.append("the voice inside the hook: `pace: 'tight'` on scene 1, then `reely narrate`")
        edits.append(("pace: 'tight' on scene 1", lambda s: P.fix_pace(s, says, 1)))
    return " · ".join(texts) or (m.get("advice") or ""), edits


def motion(m, ctx):
    says, out = ctx["says"], []
    scenes = _scenes(m)
    if ctx.get("style") == "realistic":
        return ("give scene(s) " + ", ".join(map(str, scenes)) + " a moving shot (`camera: { move: 'push-in' }` on the shot, not 'static'), a block that enters "
                "on a word, or cut the scene shorter"), []
    for n in scenes:
        out.append((f"camera: 'push-in' on scene {n}", lambda s, n=n: P.fix_camera_move(s, says, n, "push-in")))
    return "give the still stretch a directed move: `camera: 'push-in'` on scene(s) " + ", ".join(map(str, scenes)) + " (or a block that enters on a word, or a shorter scene)", out


def dead_air(m, ctx):
    says = ctx["says"]
    gaps = m.get("findings") or []
    tails = list(dict.fromkeys(g["scene"] for g in gaps if g["kind"] == "tail"))
    leads = list(dict.fromkeys(g["scene"] for g in gaps if g["kind"] == "lead"))
    mids = [g for g in gaps if g["kind"] == "gap"]
    texts, edits = [], []
    if tails:
        texts.append("`pace: 'tight'` on scene(s) " + ", ".join(map(str, tails)) + ", then `reely narrate` (`reely perfect` does both)")
        edits += [(f"pace: 'tight' on scene {n}", lambda s, n=n: P.fix_pace(s, says, n)) for n in tails]
    if leads:
        texts.append("a shorter `lead:` (seconds) on scene(s) " + ", ".join(map(str, leads)) + ", then `reely narrate`")
    if mids:
        g = mids[0]
        texts.append(f"re-record scene {g['scene']}'s sentence without the {g['seconds']:.1f} s pause after “{g.get('after', '…')}” — or give the pause a picture: a block that enters there")
    return " · ".join(texts), edits


def cost(m, ctx):
    boil = any((f.get("fix") or {}).get("type") == "texture" for f in m.get("findings") or [])
    if boil:
        return "//@texture static: the texture boils for no directed motion (`reely perfect` writes it)", [("//@texture static", P.fix_texture)]
    return ("fewer moving pixels in the dearest scene — hold the camera, calm the background, shorten the transitions; then `reely encode` "
            "(read `reely check`'s cost lines)"), []


def loop(m, ctx):
    return f"`reely loopqa {ctx.get('scene', 'x.scene.js')}` shows the frames around the wrap and the layer that does not close: `decor: false`, or a cycle that closes over the video (S.cycle)", []


def loudness(m, ctx):
    texts, edits = [], []
    wall = any("a wall" in (w.get("what") or "") for w in m.get("where") or [])
    hole = any("a hole" in (w.get("what") or "") for w in m.get("where") or [])
    integ = any("integrated" in (w.get("what") or "") for w in m.get("where") or [])
    rows = ctx.get("lanes")
    master = next(((f.get("fix") or {}).get("keys") for f in m.get("findings") or [] if (f.get("fix") or {}).get("bus") == "master"), None)
    if wall:
        if rows:
            texts.append("a mix that moves: mix.lanes.music after the tension curve (louder at the peak, down in the calm)")
            edits.append(("mix.lanes.music from the tension curve", lambda s: P.fix_lanes(s, rows)))
        if master:
            texts.append("and the whole mix a little with it: mix.lanes.master (−3 dB in the calm, +1.5 dB at the peak) — the voice holds a music lane's level still"
                         " (beside a master lane the video writes itself: `mix: { breathe: { add: ['master'] } }` lays the curve's breath over it)")
            edits.append(("mix.lanes.master from the tension curve", lambda s: P.fix_lanes(s, master, "master")))
        else:
            texts.append("a mix that moves: `mix: { lanes: { music: [['1:0', -6], ['5:0', 2, 'ioSine'], ['7:0', -3, 'ioSine']] } }` — or a `tension` curve the score follows")
    if hole:
        texts.append("fill the hole: a bed under the silence (`sound: { beds: [{ id: 'air', synth: { type: 'roomtone' } }] }`) or the music under it")
    if integ:
        texts.append("the integrated level is record.py's: render again (it normalises to //@loudness, else −16 LUFS)")
    return " · ".join(texts) or (m.get("advice") or ""), edits


def layout(m, ctx):
    first = next((w.get("what") for w in m.get("where") or [] if w.get("what")), None)
    return f"`reely check {ctx.get('scene', 'x.scene.js')}` and follow its ✗ lines, each says what to write instead" + (f" — the first: {first}" if first else ""), []


def tension(m, ctx):
    rows = next(((f.get("fix") or {}).get("keys") for f in m.get("findings") or [] if (f.get("fix") or {}).get("type") == "lanes"), None) or ctx.get("lanes")
    text = ("let the mix follow the curve: mix.lanes.music louder at the peak and down in the calm stretches (`reely perfect` writes it)"
            + " — then `reely tension` for the spans still apart")
    return text, ([("mix.lanes.music from the tension curve", lambda s: P.fix_lanes(s, rows))] if rows else [])


def sync(m, ctx):
    says = ctx["says"]
    edits = [(f"land: {f['fix']['at']!r} on scene {f['fix']['scene']}", lambda s, x=f["fix"]: P.fix_land(s, says, x["scene"], x["at"], x["blockType"]))
             for f in m.get("findings") or [] if f.get("fix")]
    return "land: '@word' instead of at: '@word' on the late block(s): the entrance then ends on the word", edits


def eyetrace(m, ctx):
    says = ctx["says"]
    cuts = list(dict.fromkeys(f["scene"] for f in m.get("findings") or [] if f.get("kind") == "cut"))
    edits = []
    if ctx.get("style") != "realistic":
        edits = [(f"camera: 'continue' on scene {n}", lambda s, n=n: P.fix_scene_key(s, says, n, "camera", "'continue'")) for n in cuts]
    text = ("carry the eye over the cut" + (f" into scene(s) {', '.join(map(str, cuts))}" if cuts else "") +
            ": `camera: 'continue'`, a match cut 'figure' → 'figure', or the block in a slot nearer the last gaze (`reely eyetrace` shows the path)")
    return text, edits


def voice(m, ctx):
    short = max(1.0, round((m.get("threshold") or 8.0) - (m.get("value") or 0.0), 1))
    return (f"the words need {short:g} dB more over the music at the peak: `mix: {{ duckDb: {9 + short:g} }}` (the duck under every phrase), "
            f"or the peak's music lane lower under the words — the breathing mix (a tension curve, narrated) already deepens the duck at the peak"), []


def rewind(m, ctx):
    return "build the moment where it is named: a freeze (`time`), a mute of all (`mix.mute`), a whip or a stinger there — or move `rewind` to the beat that carries one", []


def realism(m, ctx):
    weak = []
    for f in m.get("frames") or []:
        if f.get("grade") is None or f["grade"] >= m["threshold"]:
            continue
        worst = sorted(f.get("parts", {}).items(), key=lambda kv: kv[1]["score"])[:1]
        if worst:
            k = worst[0][0]
            weak.append(f"scene {f.get('scene', '?')} ({f.get('subject')}, {f['grade']:.0f}): {k} — {REALISM_ADVICE.get(k, 'see `reely frames`')}")
    return ("; ".join(weak[:3]) or "`reely frames` shows every part's line") + " — `reely preview` the scene, then judge again", []


def taste(m, ctx):
    says = ctx["says"]
    texts, edits = [], []
    for f in m.get("findings") or []:
        if f["kind"] == "size" and f.get("to"):
            texts.append(f"scene {f['change']}: a {f['to']} shot between the {f['value']} ones")
            edits.append((f"camera size '{f['to']}' on scene {f['change']}", lambda s, x=f: P.fix_shot(s, says, x["change"], "size", x["to"])))
        elif f["kind"] == "rig" and f.get("to"):
            texts.append(f"scene {f['change']}: `light: '{f['to']}'` — three scenes in a row under one rig ({f['value']})")
            edits.append((f"light '{f['to']}' on scene {f['change']}", lambda s, x=f: P.fix_shot(s, says, x["change"], "light", x["to"])))
        elif f["kind"] == "move" and f.get("to"):
            texts.append(f"scene {f['change']}: `camera: '{f['to']}'` — three {f['value']} moves in a row")
            edits.append((f"camera '{f['to']}' on scene {f['change']}", lambda s, x=f: P.fix_camera_move(s, says, x["change"], x["to"])))
        elif f["kind"] == "rhythm":
            texts.append(f["advice"])
            if (f.get("fix") or {}).get("type") == "pace":  # even lengths: a short beat among the long scenes, then `reely narrate`
                edits.append((f"pace: 'tight' on scene {f['scene']}", lambda s, x=f: P.fix_pace(s, says, x["scene"])))
    return " · ".join(dict.fromkeys(texts)), edits


def fill(m, ctx):
    weak = [f"scene {w['scene']}: {w['what']}" for w in (m.get("where") or [])[:3]]
    return ("; ".join(weak) or "`reely framefill` shows each scene's parts") + " — `reely framefill --per-scene` measures it again", []


SUGGEST = {"hook": hook, "motion": motion, "deadAir": dead_air, "cost": cost, "loop": loop, "loudness": loudness, "layout": layout,
           "tension": tension, "voice": voice, "sync": sync, "eyetrace": eyetrace, "rewind": rewind, "realism": realism, "taste": taste, "fill": fill}


def suggest(m, ctx):
    """A failed measure → {text, diff, edits, refused}: one instruction line, and the scene file's edit as a diff when it can be written."""
    fn = SUGGEST.get(m["id"])
    text, edits = fn(m, ctx) if fn else (m.get("advice") or "", [])
    text = text or m.get("advice") or "see the measure's lines above"
    diff, done, refused = None, [], []
    if edits and ctx.get("src"):
        new, done, refused = _apply(ctx["src"], edits)
        if new != ctx["src"]:
            diff = P.diff(ctx["src"], new, ctx.get("name") or "scene.js")
    return {"text": text, "diff": diff, "edits": done, "refused": refused}


def attach(measures, ctx):
    """Every failed measure gets its `fix` ({text, diff, edits, refused}) → the measures."""
    for m in measures:
        if m.get("pass") is False:
            try:
                m["fix"] = suggest(m, ctx)
            except Exception as e:  # noqa: BLE001 — a suggestion never stops a verdict
                m["fix"] = {"text": m.get("advice") or f"(no suggestion: {type(e).__name__})", "diff": None, "edits": [], "refused": []}
    return measures
