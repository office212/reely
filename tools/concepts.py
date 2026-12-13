#!/usr/bin/env python3
"""
concepts.py — `reely concepts "topic"`: three competing concepts for a video, scored.

    reely concepts "Why does ice float?"                three concepts (--n 3), best first
    reely concepts "Why does ice float?" --seed 2       another draw of angles for the same topic
    reely concepts "…" --deliver tiktok --json          scored against another delivery target, as JSON
    reely concepts "…" --scaffold ice --pick 2          also write videos/ice.scene.js from concept 2 (refuses to overwrite)

A concept is a plan, not a script: a visual thesis in one sentence, a style (or a living-styles plan of two worlds) and a
palette, a sound design (the //@music line, a bed and cues as `sound:` data), a named tension arc, loop or not, and the
rewind moment — the one beat a viewer would replay. The creative words are a SCAFFOLD: every `<…>` is a blank the agent
fills in (`.claude/commands/direct.md`). This tool has no network and no language model; it makes the structure, draws
the candidates and scores them, deterministically for a topic, a seed, a ledger and a delivery target.

Where the choices come from
  angles    six ways into a topic (transformation, scale jump, the stop, the loop, a change of world, the hidden cut), each
            with its thesis frame, its rewind moment (SKILL.md 9.5), its arcs and its sound. Three are drawn by the seed,
            weighted by how well the topic's words suit them.
  styles    every 2D style in styles/ (a 3D style renders an hour on a CPU and has no cost data: not proposed); palettes
            from palettes.json; arcs from modules/tension.js; moods from audio.js; synth types and effects from
            modules/synth.js and audio.js — read from the code, so a concept never names something that does not exist.
  ledger    videos/.ledger.json (`reely fingerprint --add`): what was delivered, newest last. A style, palette, arc or mood
            used by a recent video scores lower.

The score (0…100) = 40 % novelty + 25 % cost + 35 % fit, each 0…1, with its reasons:
  novelty   per choice 1 / (1 + uses), a use weighing 0.7^k for the k-th newest delivered video (style 45 %, palette
            20 %, arc 20 %, mood 15 %); among styles, one that LOOKS unlike the last three delivered videos (the
            perceptual distance of `reely style differ`, tools/stylediff.py) is preferred — a tie-breaker, not scored
  cost      the style's typical picture bitrate (STYLE_KBPS: measured) × the length, plus the audio, against //@deliver
            (--deliver, default shorts — YouTube Shorts, also written into the scaffold as //@deliver; whatsapp 16 MB,
            <N>MB; tiktok reels shorts youtube: the 12 Mbit/s cap): 1 inside the budget,
            0 over it: `reely judge` requires the projection to fit (its cost measure is required), so a style over the
            budget would stop `reely direct` at perfect; the reason names the styles that fit at that length
  fit       the topic's words against the style's topics (styles/styles.json), the mood's words and the angle's words

Exit codes: 0 · 2 cannot run (an unknown --deliver, a scaffold that exists).
"""
import argparse
import hashlib
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from tools import _rhythm  # noqa: E402
from tools import fingerprint, relayout  # noqa: E402

HELP = "three competing concepts for a topic (thesis, style or worlds, palette, sound, tension arc, loop, rewind moment), scored for novelty against the ledger, cost against //@deliver and fit"

FORMAT = "reely-concepts/1"
WEIGHTS = {"novelty": 0.40, "cost": 0.25, "fit": 0.35}
NOVELTY = {"style": 0.45, "palette": 0.20, "tension": 0.20, "mood": 0.15}
RECENCY = 0.7  # a use by the k-th newest delivered video weighs RECENCY^k
LOOK = 0.06  # the choice of style leans toward one that LOOKS unlike the last delivered videos (tools/stylediff.py's
#              cached signatures: 0…1, the distance to the nearest of the last three); a tie-breaker, not part of the score


def look_of(style, ledger):
    """0…1 or None: how unlike the last three delivered videos the style looks (`reely style differ`)."""
    try:
        from tools import stylediff
        return stylediff.look_novelty(style, ledger or {}, 3)
    except Exception:  # noqa: BLE001 - no signatures, no numpy: the choice stays as it was
        return None
EXPLAINER_S, LOOP_S = 80.0, 12.0  # the length a concept is costed at: an explainer, a loop

# The picture's typical bitrate per 2D style at its default texture, kbit/s: `python3 tools/_cost.py table
# videos/sky.scene.js` (2026-12-04 — every style on the same second of scene 1, the model of tools/_cost.py, which the
# calibration clips put within ± 30 % for most scenes). It ranks the styles; `reely check` estimates the video itself.
STYLE_KBPS = {
    "blueprint": 5501, "chalkboard": 4691, "dotmatrix": 4386, "flat": 1192, "glossy": 1402, "halftone": 5264, "neon": 4298,
    "noir": 9659, "origami": 2587, "papercut": 2968, "pixel": 1060, "retro": 5340, "stainedglass": 3237, "thermal": 1113, "watercolor": 2264,
    "woodcut": 3987, "isometric": 1144, "swiss": 549, "glass": 1855, "lineart": 1055, "riso": 3646,
}

# The words that pull a topic toward a mood of the score (audio.js MOODS).
MOOD_WORDS = {
    "tense": "danger poison crash attack fear storm volcano virus war collapse explode fire disaster predator deadly fast speed pressure race",
    "wonder": "space star universe galaxy ocean light rainbow ice sky planet aurora deep giant ancient mystery cosmic sun moon",
    "calm": "sleep tea rain forest breath slow quiet garden river meditation leaf snow cloud float",
    "playful": "cat dog candy game toy pop bounce funny animal food sugar bubble jump kid",
    "dreamy": "dream memory night music colour color feeling love sound hum smell",
}
TEMPO = {"tense": (112, 132), "wonder": (88, 100), "calm": (68, 84), "playful": (104, 124), "dreamy": (60, 74)}
KEYS = ("C", "D", "E", "F", "G", "A", "Bb", "Eb")

# The angles: a way into the topic, the thesis frame it gives, the rewind moment it builds (SKILL.md 9.5) and its sound.
# Times are global specs with blanks: {turn} is the scene of the turn (the break of the arc), {setup} a scene before it.
ANGLES = {
    "transformation": {
        "label": "one thing becomes another",
        "words": "become turn change grow melt freeze form evolve transform make made into",
        "thesis": "{Topic} — <A> turns into <B> in front of you, and that turn is the answer.",
        "rewind": "the morph on the turn — <A> becomes <B> inside one cut, nobody can say when",
        "rewindAt": "{turn}:@<the word of the change>",
        "feature": "transition: { type: 'morph', from: '<object A>', to: '<object B>' } into scene {turn}",
        "arcs": ("rise-break-release", "crescendo"), "mood": None,
        "beds": [{"id": "lift", "synth": {"type": "swell", "dur": 6}, "gain": 0.4, "from": "{before}", "to": "{turn}:0.5"}],
        "cues": [{"at": "{turn}:0.4", "fx": "glassPing"}],
    },
    "scale-jump": {
        "label": "the same thing at two scales",
        "words": "tiny small cell atom molecule inside giant huge size scale micro zoom closer hidden",
        "thesis": "{Topic} — seen at two scales: what you see, and <the detail> four times closer that explains it.",
        "rewind": "the scale jump — four times closer in eight frames, onto <the detail> planted in scene {setup}",
        "rewindAt": "{turn}:@<the word that names the detail>",
        "feature": "camera keys into scene {turn}: [[…, { frame: '<the mark>', fill: 0.8, crop: true }, 'outQuint']]",
        "arcs": ("hook-hold", "rise-break-release"), "mood": None,
        "beds": [],
        "cues": [{"at": "{turn}:0.6", "synth": {"type": "sub", "f": 48, "dur": 0.9}, "gain": 0.8},
                 {"at": "{turn}:0.5", "fx": "whoosh"}],
    },
    "the-stop": {
        "label": "everything speeds up, then stops",
        "words": "fast speed moment instant second collapse crash break snap stop sudden race count countdown",
        "thesis": "{Topic} — told as a countdown: everything speeds up until <the moment>, then the world stops.",
        "rewind": "the stop — the picture holds and every sound is cut for 12–20 frames on <the word>, then one sound releases it",
        "rewindAt": "{turn}:@<the word>",
        "feature": "mix.mute: [['{turn}:@<word>', '{turn}:@<word>+0.7', 'all']] — the hold itself until `time` exists: a still block and camera 'static'",
        "arcs": ("slow-burn", "crescendo"), "mood": "tense",
        "beds": [{"id": "tick", "synth": {"type": "shepard", "partials": 10, "direction": "up", "base": 20}, "gain": 0.35, "to": "{turn}:0.5"}],
        "cues": [{"at": "{turn}:1.2", "synth": {"type": "noise", "color": "white", "dur": 0.18}, "gain": 0.7}],
    },
    "loop": {
        "label": "a cycle with no seam",
        "words": "cycle repeat loop orbit tide season heart beat rotate spin circle again forever day night water",
        "thesis": "{Topic} — a cycle that never ends: the last frame is the first, because <why it repeats>.",
        "rewind": "the seam nobody can find — the wrap from the last scene into the first",
        "rewindAt": "@end",
        "feature": "//@loop on (reely loopqa: frame D is frame 0)",
        "arcs": ("pulse", "steady"), "mood": "dreamy", "loop": True,
        "beds": [{"id": "endless", "synth": {"type": "shepard", "partials": 10, "direction": "up", "base": 20}, "gain": 0.45}],
        "cues": [],
    },
    "world-change": {
        "label": "what we believe, then what is true",
        "words": "myth actually really wrong believe truth secret real lie surprise opposite think misconception why",
        "thesis": "{Topic} — in two materials: <material A> for what we believe, <material B> for what is true.",
        "rewind": "the world change on the turn — the same picture, suddenly made of another material",
        "rewindAt": "{turn}:0",
        "feature": "worlds: [{ from: '{turn}:0', style: '{world}' }] — the turn arrives in another style",
        "arcs": ("rise-break-release", "hook-hold"), "mood": None, "worlds": True,
        "beds": [],
        "cues": [{"at": "{turn}:0.1", "fx": "swell"}],
        "stinger": "bloom",
    },
    "hidden-cut": {
        "label": "one shape travels through every scene",
        "words": "journey path travel flow from through route move carry trip way river line",
        "thesis": "{Topic} — one journey: <the shape> never leaves the frame; each scene's is the one before, moved.",
        "rewind": "the hidden cut — a match cut where <A> lands as <B> and the eye follows it across",
        "rewindAt": "{turn}:0",
        "feature": "transition: { type: 'match', from: 'figure', to: 'figure' } into scene {turn} (its block at: 0)",
        "arcs": ("crescendo", "rise-break-release"), "mood": None,
        "beds": [],
        "cues": [{"at": "{turn}:0.2", "fx": "shine"}],
    },
}


# ── what exists (read from the code) ───────────────────────────────────────
def catalog():
    """The names a concept may use, read from the code: styles (2D), palettes, arcs, moods, synth types, effects, stingers."""
    import build as builder
    hints = json.loads((ROOT / "styles" / "styles.json").read_text(encoding="utf-8"))
    styles = [s for s in builder.style_names() if s in hints and not hints[s].get("gpu")]
    palettes = json.loads((ROOT / "palettes.json").read_text(encoding="utf-8"))
    tension = (ROOT / "modules" / "tension.js").read_text(encoding="utf-8")
    audio = (ROOT / "audio.js").read_text(encoding="utf-8")
    synth = (ROOT / "modules" / "synth.js").read_text(encoding="utf-8")

    def block(text, head):
        a = text.index(head)
        return text[a:text.index("\n  };", a)]
    arcs = re.findall(r"^\s{4}'?([\w-]+)'?: \{ about: '([^']*)'", block(tension, "const ARCS = {"), re.M)
    moods = re.findall(r"^\s{4}(\w+):\s+\{ scale:", block(audio, "const MOODS = {"), re.M)
    fx = re.findall(r"^\s{4}(\w+)\(g, t", block(audio, "const FX = {"), re.M)
    stingers = re.findall(r"^\s{4}(\w+)\(", block(audio, "const STINGERS = {"), re.M)
    gens = re.search(r"const GEN = \{([^}]*)\}", synth)
    types = re.findall(r"(\w+)", gens.group(1)) if gens else ["additive", "noise", "sub", "swell", "shepard"]
    return {"styles": styles, "hints": {s: hints[s] for s in styles}, "palettes": palettes, "arcs": dict(arcs), "moods": moods,
            "fx": fx, "stingers": stingers, "synth": types}


# ── pure parts (tests/unit/concepts_test.py) ───────────────────────────────
def words_of(text):
    """Lower-case words with a plural's singular beside it."""
    w = set(re.findall(r"[a-z]+", str(text).lower()))
    return w | {x[:-1] for x in w if x.endswith("s") and len(x) > 3}


def rng(topic, seed):
    """A deterministic generator for a topic and a seed (sha256 → xorshift)."""
    s = int.from_bytes(hashlib.sha256(f"{topic.strip().lower()}|{seed}".encode()).digest()[:8], "big") or 1

    def r():
        nonlocal s
        s ^= (s << 13) & 0xFFFFFFFFFFFFFFFF
        s ^= s >> 7
        s ^= (s << 17) & 0xFFFFFFFFFFFFFFFF
        return (s >> 11) / float(1 << 53)
    return r


def draw(topic, seed, *keys):
    """One deterministic number in [0, 1) for a topic, a seed and what it decides (an angle, a style, 'music' …): each
    decision has its own draw, so a style or palette added to the catalog never moves the dice of another — a concept
    changes only when the new one actually scores better."""
    h = hashlib.sha256("|".join([topic.strip().lower(), str(seed)] + [str(k) for k in keys]).encode()).digest()
    return int.from_bytes(h[:7], "big") / float(1 << 56)


def uses(ledger, key, value):
    """How much the delivered videos used `value` for `key`: Σ RECENCY^k over the k-th newest video that did."""
    vids = list((ledger or {}).get("videos", []))[::-1]
    total = 0.0
    for k, v in enumerate(vids):
        got = v.get(key)
        if got == value or (key == "style" and value in (v.get("worlds") or [])):
            total += RECENCY ** k
    return total


def novelty(ledger, choice):
    """(0…1, reasons) of a choice {style, worlds, palette, tension, mood} against the ledger."""
    parts, why = 0.0, []
    for key, w in NOVELTY.items():
        vals = [choice[key]] + (list(choice.get("worlds") or []) if key == "style" else [])
        u = max(uses(ledger, key, v) for v in vals)
        parts += w / (1.0 + u)
        why.append(f"{key} {'/'.join(map(str, vals))}: " + ("never delivered" if u == 0 else f"used recently (weight {u:.2f})"))
    return round(parts, 3), why


def projected_mb(kbps, seconds, audio_kbps=192.0):
    """The size of a master at this picture bitrate, in MB (10⁶ bytes)."""
    return (kbps + audio_kbps) * seconds / 8000.0


def cost(styles, seconds, deliver):
    """(0…1, reasons) of styles (one, or the worlds of a plan, averaged) at a length against a delivery target."""
    from tools import _cost
    import build as builder
    kbps = sum(STYLE_KBPS.get(s, max(STYLE_KBPS.values())) for s in styles) / len(styles)
    d = builder.parse_deliver(deliver) if deliver else {"target": None, "budgetMB": _cost.REFERENCE_MB}
    name = "/".join(styles)
    if d["budgetMB"]:
        mb = projected_mb(kbps, seconds)
        ratio = mb / d["budgetMB"]
        where = f"//@deliver {d['target']} ({d['budgetMB']:g} MB)" if d["target"] else f"the {d['budgetMB']:g} MB reference"
    else:
        ratio = kbps / _cost.PLATFORM_CAP_KBPS
        mb, where = projected_mb(kbps, seconds), f"the {_cost.PLATFORM_CAP_KBPS / 1000:g} Mbit/s cap of {d['target']}"
    # `reely judge` requires the master's projection to fit (its cost measure is required): a style over the budget stops
    # `reely direct` at perfect however good the rest is, so it scores 0 here and says which styles would fit.
    score = 1.0 if ratio <= 1 else 0.0
    why = f"{name} ~{kbps / 1000:.1f} Mbit/s typical → ~{mb:.0f} MB for {seconds:g} s: {ratio:.1f}× {where}"
    if ratio > 1:
        cap = (d["budgetMB"] * 8000.0 / seconds - 192.0) if d["budgetMB"] else _cost.PLATFORM_CAP_KBPS
        fits = sorted((k for k, v in STYLE_KBPS.items() if v <= cap), key=lambda k: STYLE_KBPS[k])
        why += (" — over the budget: `reely judge` fails its cost measure and `reely direct` stops at perfect"
                + (f"; styles that fit at {seconds:g} s: {', '.join(fits)}" if fits else "; no 2D style fits at this length: shorten it"))
    return round(score, 3), [why]


def fit(topic_words, style_hint, mood, angle):
    """(0…1, reasons): the topic's words against the style's topics, the mood's words and the angle's words."""
    st = topic_words & set(style_hint.get("topics", []))
    md = topic_words & words_of(MOOD_WORDS.get(mood, ""))
    an = topic_words & words_of(ANGLES[angle]["words"])
    score = 0.5 * min(1.0, len(st) / 2) + 0.2 * min(1.0, len(md)) + 0.3 * min(1.0, len(an) / 2)
    why = [("style topics: " + ", ".join(sorted(st))) if st else "no topic word is among the style's topics",
           (f"mood {mood}: " + ", ".join(sorted(md))) if md else f"mood {mood}: no topic word asks for it",
           (f"angle {angle}: " + ", ".join(sorted(an))) if an else f"angle {angle}: no topic word asks for it"]
    return round(score, 3), why


def mood_for(topic_words, angle, moods):
    """The angle's mood when it has one, else the mood whose words the topic uses most (ties: the order of MOOD_WORDS)."""
    if ANGLES[angle].get("mood") in moods:
        return ANGLES[angle]["mood"]
    best = max(MOOD_WORDS, key=lambda m: (len(topic_words & words_of(MOOD_WORDS[m])), -list(MOOD_WORDS).index(m)))
    return best if best in moods else moods[0]


def pick_angles(topic_words, n, r):
    """n distinct angles: weighted by how many of the topic's words each angle's words hold (1 + hits), drawn by r."""
    pool = list(ANGLES)
    out = []
    while pool and len(out) < n:
        weights = [1.0 + len(topic_words & words_of(ANGLES[a]["words"])) for a in pool]
        x, acc = r() * sum(weights), 0.0
        for a, w in zip(pool, weights):
            acc += w
            if x < acc:
                break
        out.append(a)
        pool.remove(a)
    return out


def fill(value, slots):
    """Replace {turn} {setup} {before} {world} {Topic} in strings, recursively."""
    if isinstance(value, str):
        return SLOT.sub(lambda m: str(slots[m.group(1)]) if m.group(1) in slots else m.group(0), value)
    if isinstance(value, list):
        return [fill(v, slots) for v in value]
    if isinstance(value, dict):
        return {k: fill(v, slots) for k, v in value.items()}
    return value


SLOT = re.compile(r"\{(\w+)\}")  # {turn} {setup} {before} {world} {Topic}; JavaScript braces such as { type: … } are left alone
BARE = re.compile(r"^[A-Za-z_$][\w$]*$")


def js(v):
    """A Python value as a JavaScript literal in the house style (single quotes, bare keys)."""
    if isinstance(v, bool):
        return "true" if v else "false"
    if v is None:
        return "null"
    if isinstance(v, (int, float)):
        return f"{v:g}" if isinstance(v, float) else str(v)
    if isinstance(v, str):
        return "'" + v.replace("\\", "\\\\").replace("'", "\\'") + "'"
    if isinstance(v, list):
        return "[" + ", ".join(js(x) for x in v) + "]"
    return "{ " + ", ".join((k if BARE.match(k) else js(k)) + ": " + js(x) for k, x in v.items()) + " }"


def concepts(topic, n=3, seed=0, ledger=None, deliver=None, cat=None):
    """The concepts for a topic → [concept], best score first. Deterministic for (topic, n, seed, ledger, deliver).
    `deliver`: the target the cost is scored against and the scaffold is written for (default: YouTube Shorts, build.DEFAULT_DELIVER)."""
    import build as builder
    deliver = deliver or builder.DEFAULT_DELIVER
    cat = cat or catalog()
    topic = " ".join(str(topic).split())
    tw = words_of(topic)
    r = rng(topic, seed)
    angles = pick_angles(tw, max(1, min(n, len(ANGLES))), r)
    used = {"style": set(), "palette": set(), "tension": set()}
    out = []
    for angle in angles:
        A = ANGLES[angle]
        loop = bool(A.get("loop"))
        seconds = LOOP_S if loop else EXPLAINER_S
        mood = mood_for(tw, angle, cat["moods"])
        arcs = [a for a in A["arcs"] if a in cat["arcs"]] or list(cat["arcs"])
        arc = min((a for a in arcs if a not in used["tension"]), default=arcs[0], key=lambda a: (uses(ledger, "tension", a), arcs.index(a)))

        def rate(style, world=None):
            worlds = [world] if world else []
            nov, _ = novelty(ledger, {"style": style, "worlds": worlds, "palette": None, "tension": arc, "mood": mood})
            cst, _ = cost([style] + worlds, seconds, deliver)
            ft, _ = fit(tw, cat["hints"][style], mood, angle)
            look = look_of(style, ledger) if ledger and ledger.get("videos") else None
            return WEIGHTS["novelty"] * nov + WEIGHTS["cost"] * cst + WEIGHTS["fit"] * ft + LOOK * (look or 0.0) + 0.02 * draw(topic, seed, angle, style, world)  # the seed breaks near-ties
        free = [s for s in cat["styles"] if s not in used["style"]] or cat["styles"]
        style = max(free, key=lambda s: (rate(s), s))
        world = None
        if A.get("worlds"):  # the second material: another ground (light ↔ dark), the best of the rest
            ground = cat["hints"][style].get("ground")
            rest = [s for s in cat["styles"] if s != style and s not in used["style"]]
            rest = [s for s in rest if cat["hints"][s].get("ground") != ground] or rest
            world = max(rest, key=lambda s: (rate(style, s), s))
        pal_words = {p: words_of(cat["palettes"][p].get("about", "")) | {p} for p in cat["palettes"]}
        palette = max((p for p in cat["palettes"] if p not in used["palette"]), default=list(cat["palettes"])[0],
                      key=lambda p: (len(tw & pal_words[p]) - uses(ledger, "palette", p), -list(cat["palettes"]).index(p) * 1e-3 + 0.01 * draw(topic, seed, angle, "palette", p)))
        lo, hi = TEMPO.get(mood, (90, 110))
        tempo = int(lo + (hi - lo) * draw(topic, seed, angle, "tempo"))
        key = KEYS[int(draw(topic, seed, angle, "key") * len(KEYS)) % len(KEYS)]
        scenes = 3 if loop else 10
        turn = 1 if loop else 7  # the director's arc: the turn is scene 7 of ten (the break of the arc)
        slots = {"Topic": "“" + topic[:1].upper() + topic[1:] + "”", "turn": turn, "setup": max(1, turn - 4), "before": f"{max(1, turn - 1)}:0",
                 "world": world or ""}
        nov, nov_why = novelty(ledger, {"style": style, "worlds": [world] if world else [], "palette": palette, "tension": arc, "mood": mood})
        look = look_of(style, ledger) if ledger and ledger.get("videos") else None
        if look is not None:
            nov_why = nov_why + [f"look: {look:.2f} unlike the last three delivered videos' styles (0 = the same look, 1 = far; reely style differ)"]
        cst, cst_why = cost([style] + ([world] if world else []), seconds, deliver)
        ft, ft_why = fit(tw, cat["hints"][style], mood, angle)
        score = round(100 * (WEIGHTS["novelty"] * nov + WEIGHTS["cost"] * cst + WEIGHTS["fit"] * ft))
        sound = {"beds": fill(A["beds"], slots), "cues": fill(A["cues"], slots)}
        c = {
            "angle": angle, "label": A["label"],
            "thesis": fill(A["thesis"], slots),
            "style": style, "look": cat["hints"][style].get("look"),
            "worlds": [{"from": f"{turn}:0", "style": world}] if world else [],
            "palette": palette, "paletteAbout": cat["palettes"][palette].get("about"),
            "music": {"mood": mood, "key": key, "tempo": tempo, "arp": "on", "sub": "off" if mood in ("calm", "dreamy") else "on"},
            "sound": sound, "stinger": A.get("stinger"),
            "tension": arc, "tensionAbout": cat["arcs"].get(arc),
            "loop": loop, "seconds": seconds, "scenes": scenes, "turn": turn,
            "rewind": {"moment": fill(A["rewind"], slots), "at": fill(A["rewindAt"], slots), "feature": fill(A["feature"], slots)},
            "deliver": builder.parse_deliver(deliver)["target"],
            "score": score, "parts": {"novelty": nov, "cost": cst, "fit": ft},
            "reasons": {"novelty": nov_why, "cost": cst_why, "fit": ft_why},
        }
        c["header"] = header(c)
        out.append(c)
        used["style"].update([style] + ([world] if world else []))
        used["palette"].add(palette)
        used["tension"].add(arc)
    out.sort(key=lambda c: -c["score"])
    for k, c in enumerate(out):
        c["rank"] = k + 1
    return out


def header(c):
    """The lines a scene file starts from for this concept: its //@ keys and the video-level keys beside `scenes`."""
    m = c["music"]
    meta = [f"//@style {c['style']}", f"//@palette {c['palette']}"] + ([f"//@deliver {c['deliver']}"] if c.get("deliver") else []) + [f"//@music mood={m['mood']} key={m['key']} tempo={m['tempo']} arp={m['arp']} sub={m['sub']}"]
    if c["loop"]:
        meta.append("//@loop on")
    video = [f"tension: {js(c['tension'])},"]
    if c["style"] not in ("realistic", "three3d", "space"):
        video.append("life: 'auto',")  # secondary motion: a settled scene re-frames on its phrases (modules/life.js)
    snd = {k: v for k, v in c["sound"].items() if v}
    if snd:
        video.append(f"sound: {js(snd)},")
    if c["worlds"]:
        video.append(f"worlds: {js(c['worlds'])},")
    if c.get("stinger"):
        video.append(f"mix: {{ stingers: [{{ at: '{c['turn']}:0.1', name: '{c['stinger']}' }}] }},")
    return {"meta": meta, "video": video}


def check_concept(c, cat):
    """Every name a concept uses exists → [problem]. (The unit test also builds each concept's scaffold.)"""
    out = []
    for s in [c["style"]] + [w["style"] for w in c["worlds"]]:
        if s not in cat["styles"]:
            out.append(f"style {s!r} is not a 2D style in styles/")
    if c["palette"] not in cat["palettes"]:
        out.append(f"palette {c['palette']!r} is not in palettes.json")
    if c["tension"] not in cat["arcs"]:
        out.append(f"arc {c['tension']!r} is not in modules/tension.js")
    if c["music"]["mood"] not in cat["moods"]:
        out.append(f"mood {c['music']['mood']!r} is not in audio.js")
    for b in c["sound"]["beds"] + c["sound"]["cues"]:
        if "synth" in b and b["synth"]["type"] not in cat["synth"]:
            out.append(f"synth type {b['synth']['type']!r} is not in modules/synth.js")
        if "fx" in b and b["fx"] not in cat["fx"]:
            out.append(f"effect {b['fx']!r} is not in audio.js")
    if c.get("stinger") and c["stinger"] not in cat["stingers"]:
        out.append(f"stinger {c['stinger']!r} is not in audio.js")
    return out


# ── the scaffold ───────────────────────────────────────────────────────────
def scaffold(topic, c, durations=None, loop=False, ledger=None):
    """
    A scene file that builds, from a concept: its //@ keys, its video-level keys and one placeholder scene per scene.
    Each scene's blocks are an arrangement the delivered scenes of the ledger (default videos/.ledger.json) used least
    (tools/relayout.arrangements), so a new video does not start from the template the last ones were built on.
    loop (--loop): a seamless loop whatever the concept — //@loop on, the score fit to whole bars, `loop: { seam: 'auto' }`.
    """
    if loop:
        c = dict(c, loop=True, header=dict(c["header"], meta=list(c["header"]["meta"]), video=["loop: { seam: 'auto' },"] + list(c["header"]["video"])))
        meta = c["header"]["meta"]
        meta[:] = [m + " fit=on" if m.startswith("//@music") and "fit=" not in m else m for m in meta]
        if "//@loop on" not in meta:
            meta.append("//@loop on")
    n = c["scenes"]
    # the director's arc as lengths (tools/_rhythm.py): short beats among long ones, never all one length
    durs = durations or _rhythm.durations(n)
    budget = _rhythm.spoken(n, c["seconds"])  # words that fill the concept's length in the neural voice
    if ledger is None:
        try:
            ledger = fingerprint.load_ledger()
        except fingerprint.LedgerError:
            ledger = {}
    arranged = relayout.arrangements(n, ledger, _rhythm.roles(n))
    scenes = []
    for i in range(n):
        mark = "  // the turn: the rewind moment — " + c["rewind"]["moment"] if i + 1 == c["turn"] and not c["loop"] else ""
        title = js(f"<scene {i + 1} title>")
        first = ", transition: { intro: false }" if i == 0 and not loop else ""  # in a loop it would make the wrap a hard cut
        scenes.append(f"      // {i + 1}. {_rhythm.roles(n)[i]} · say ≈ {budget[i]} words\n"
                      f"      {{ bg: 'day', title: {{ text: {title}, at: 0 }}{first}, {arranged[i][1]} }},{mark}")
    head = "\n".join(["//@title " + topic[:1].upper() + topic[1:], "//@bg #10131f", "//@ui #ffffff", *c["header"]["meta"], "//@fonts default",
                      "//@durations " + ", ".join(f"{d:g}" for d in durs)])
    body = "\n".join("    " + ln for ln in c["header"]["video"])
    return f"""{head}
//
// Scaffolded by `reely concepts` — concept {c['rank']} ({c['angle']}: {c['label']}), score {c['score']}.
// thesis   {c['thesis']}
// rewind   {c['rewind']['moment']} — at {c['rewind']['at']}
//          {c['rewind']['feature']}
// Fill every <…>, write each scene's `say`, replace //@durations with //@narration <name>.narration.json and run
// `reely narrate`, then `reely direct` (.claude/commands/direct.md). The word budgets fill ~{c['seconds']:g} s in the neural
// voice (`--engine kokoro`, ~{_rhythm.WPM['kokoro']} words a minute); the espeak-ng draft voice says three quarters of that in the time.
(function () {{
  'use strict';
  Reel.video({{
    // rewind: '{c['rewind']['at']}',   // fill the word, then uncomment: `reely judge` checks that something marks the moment
{body}
    scenes: [
{chr(10).join(scenes)}
    ],
  }});
}})();
"""


# ── the command ────────────────────────────────────────────────────────────
def say_concepts(topic, cs, deliver, say=print):
    say(f"concepts · “{topic}” · {len(cs)} competing, best first · scored against " + (f"//@deliver {deliver}" if deliver else "the 16 MB reference") + " and the ledger")
    for c in cs:
        say("")
        say(f"concept {c['rank']} · score {c['score']} — {c['angle']}: {c['label']}")
        say(f"  thesis    {c['thesis']}")
        say(f"  style     {c['style']} ({c['look']})" + (f" → from scene {c['turn']}: {c['worlds'][0]['style']}" if c["worlds"] else ""))
        say(f"  palette   {c['palette']} ({c['paletteAbout']})")
        m = c["music"]
        say(f"  sound     //@music mood={m['mood']} key={m['key']} tempo={m['tempo']} arp={m['arp']} sub={m['sub']}"
            + "".join(f" · bed {b['id']} ({b['synth']['type']})" for b in c["sound"]["beds"])
            + "".join(f" · cue {x.get('fx') or x['synth']['type']} at {x['at']}" for x in c["sound"]["cues"]) + (f" · stinger {c['stinger']}" if c.get("stinger") else ""))
        say(f"  tension   '{c['tension']}' — {c['tensionAbout']}")
        say(f"  loop      " + (f"yes — //@loop on, ~{c['seconds']:g} s" if c["loop"] else f"no — an explainer, ~{c['seconds']:g} s, the turn in scene {c['turn']}"))
        say(f"  rewind    {c['rewind']['moment']} — at {c['rewind']['at']}")
        say(f"            {c['rewind']['feature']}")
        p = c["parts"]
        say(f"  score     {c['score']} = novelty {p['novelty']:.2f} × 40 % + cost {p['cost']:.2f} × 25 % + fit {p['fit']:.2f} × 35 %")
        for k in ("novelty", "cost", "fit"):
            say(f"            {k:<8}{'; '.join(c['reasons'][k])}")
        say("  start     " + "  ".join(c["header"]["meta"]))
        for ln in c["header"]["video"]:
            say("            " + ln)
    say("")
    say("Fill every <…> yourself: pick one concept, say why in one sentence (the thesis needs <a property of the material>), then")
    say("write the scene file following SKILL.md — `--scaffold <name> --pick N` writes a starting file — and run `reely direct`.")


def main(argv=None):
    ap = argparse.ArgumentParser(prog="reely concepts", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("topic", help="the question the video answers")
    ap.add_argument("--n", type=int, default=3, help="how many concepts (default 3, at most 6)")
    ap.add_argument("--seed", type=int, default=0, help="another draw of angles for the same topic (default 0)")
    ap.add_argument("--deliver", help="the delivery target the cost is scored against and the scaffold's //@deliver: shorts (default: YouTube Shorts), youtube, tiktok, reels, whatsapp or <N>MB")
    ap.add_argument("--ledger", help="the delivered-layout ledger (default videos/.ledger.json)")
    ap.add_argument("--json", action="store_true", help="the concepts as JSON")
    ap.add_argument("--scaffold", metavar="NAME", help="also write videos/NAME.scene.js from the chosen concept")
    ap.add_argument("--pick", type=int, default=1, help="with --scaffold: which concept (its rank, default 1)")
    ap.add_argument("--force", action="store_true", help="with --scaffold: overwrite the file")
    ap.add_argument("--loop", action="store_true", help="with --scaffold: make it a seamless loop (//@loop on, loop: { seam: 'auto' }, fit=on) whatever the concept")
    a = ap.parse_args(argv)
    import build as builder
    from tools import fingerprint as fpr
    builder.console()
    if not 1 <= a.n <= len(ANGLES):
        print(f"reely concepts: --n must be 1…{len(ANGLES)}", file=sys.stderr)
        return 2
    if not a.topic.strip():
        print("reely concepts: the topic is empty — give the question the video answers", file=sys.stderr)
        return 2
    a.deliver = a.deliver or builder.DEFAULT_DELIVER
    if a.deliver:
        try:
            builder.parse_deliver(a.deliver)
        except ValueError as e:
            print(f"reely concepts: --deliver: {str(e).replace('//@deliver must be', 'must be')}", file=sys.stderr)
            return 2
    try:
        ledger = fpr.load_ledger(a.ledger)
    except fpr.LedgerError as e:
        print(f"reely concepts: {e}", file=sys.stderr)
        return 2
    cat = catalog()
    cs = concepts(a.topic, a.n, a.seed, ledger, a.deliver, cat)
    for c in cs:
        probs = check_concept(c, cat)
        if probs:  # a bug in this file's tables, never the user's: say so
            print(f"reely concepts: concept {c['rank']} names what does not exist — {'; '.join(probs)} (a bug in tools/concepts.py)", file=sys.stderr)
            return 2
    if a.json:
        print(json.dumps({"format": FORMAT, "topic": " ".join(a.topic.split()), "seed": a.seed, "deliver": a.deliver, "concepts": cs}, indent=1, ensure_ascii=False))
    else:
        say_concepts(" ".join(a.topic.split()), cs, a.deliver)
    if a.scaffold:
        if not 1 <= a.pick <= len(cs):
            print(f"reely concepts: --pick must be 1…{len(cs)}", file=sys.stderr)
            return 2
        name = re.sub(r"[^\w-]+", "-", a.scaffold.lower()).strip("-")
        path = ROOT / "videos" / f"{name}.scene.js"
        if path.exists() and not a.force:
            print(f"reely concepts: {path.relative_to(ROOT)} already exists (--force overwrites it)", file=sys.stderr)
            return 2
        path.write_text(scaffold(" ".join(a.topic.split()), cs[a.pick - 1], loop=a.loop, ledger=ledger), encoding="utf-8")
        print(f"✓ {path.relative_to(ROOT)} — concept {a.pick} ({cs[a.pick - 1]['angle']}); next: fill every <…>, then `reely narrate` and `reely direct`",
              file=sys.stderr if a.json else sys.stdout)
    return 0


if __name__ == "__main__":
    sys.exit(main())
