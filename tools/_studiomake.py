#!/usr/bin/env python3
"""
_studiomake.py — what the studio's "Make my video" writes and runs (tools/studio.py serves it).

  the script     script(topic, n, words, lines): a sentence per scene — the user's own lines when they gave some, else
                 placeholder lines from the director's beats (the studio knows no facts: the page says so)
  the scenes     layout(say, …): one rich scene for a sentence — a block (figure, kinetic, fold, liquid, flow, zoom,
                 comparison, timeline, cutaway), a particle layer, a camera move and a cut — chosen so that no two
                 neighbours share a block, a move or a cut; `variant` gives another layout for the same sentence
  the file       scene_file(topic, concept, name, choices, lines): the scene file in the data shape, its //@ lines and
                 video keys from the choices (style, palette, aspect, length, loop, music, sfx, captions)
  the choices    read_choices(meta, video) / apply_choices(meta, video, choices): the simple controls as //@ lines and
                 video keys, for tools/_scenefile.py's SceneFile.save (only the values that changed are rewritten)
  the pipeline   Pipeline: narrate → build → check → proxy → perfect → render → encode as one background run with a
                 step, a percent and an ETA, cancel, resume, and a human message where a step needs a person

Everything here is deterministic: the same topic, choices and seed write the same file.
"""
import json
import re
import threading
import time
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# ══════════════════════════ what the controls offer ═════════════════════════
LENGTHS = {15: {"scenes": 4, "words": 9, "pace": "tight"}, 30: {"scenes": 6, "words": 9}, 60: {"scenes": 9, "words": 13}, 90: {"scenes": 12, "words": 15}}
ASPECTS = ["9:16", "16:9", "1:1"]
CAMERAS = ["push-in", "pull-out", "drift", "orbit", "rise", "descend", "tilt-up", "static", "handheld", "whip", "settle"]
TRANSITIONS = [  # (type, what the card's picker says)
    ("cut", "a hard cut"), ("dissolve", "a noise dissolve"), ("wipe", "an angled wipe"), ("iris", "a circle opens"), ("brush", "brush strokes"),
    ("tear", "the sheet is torn away"), ("push", "the new picture pushes the old one off"), ("slide", "the new picture slides over"),
    ("fold", "the picture folds like paper"), ("curl", "a page curl"), ("shape", "grows through a shape"), ("liquid", "a fluid wipe"),
    ("zoom", "zoom-through"), ("flash", "a light leak"), ("panels", "panels slide apart"), ("stripes", "venetian stripes")]
SFX = [("", "the style's own effects"), ("subtle", "subtle: soft clicks and air"), ("foley", "sounds from the picture (foley)"),
       ("foley:paper", "foley on paper"), ("foley:glass", "foley on glass"), ("foley:wood", "foley on wood"), ("foley:digital", "foley, digital")]
CAPTIONS = [("", "a line of words (the style's chip)"), ("word", "one big word at a time"), ("off", "no captions")]
STEPS = [("narrate", "The voice", 6), ("build", "Putting it together", 1), ("check", "Checking the layout", 8), ("proxy", "A fast look", 15),
         ("perfect", "Fixing what can be fixed", 20), ("render", "The full video", 42), ("encode", "The delivery file", 8)]
STOP = set("the a an and or but of to in on at is are was were be been it its this that these those with for from as by not no so if then than "
           "you your we our they their he she his her i me my do does did have has had will would can could just very more most much many "
           "what why how when where who which there here about into over under again once every each all any some one two also now".split())
HEADS = {"beat", "bar", "half", "onset", "drop", "section", "start", "end"}  # anchor heads: never an '@word'
OBJECT_WORDS = {  # a word of the topic or the sentence → a library object
    "sun": "sun", "sunlight": "sun", "day": "sun", "moon": "moon", "night": "moon", "tide": "moon", "tides": "moon", "star": "star", "stars": "star",
    "cloud": "cloud", "clouds": "cloud", "sky": "cloud", "rain": "drop", "water": "drop", "drop": "drop", "ocean": "fish", "sea": "fish", "fish": "fish",
    "tree": "tree", "trees": "tree", "forest": "tree", "leaf": "leaf", "leaves": "leaf", "plant": "seed", "seed": "seed", "grow": "seed", "bread": "seed",
    "fire": "flame", "flame": "flame", "burn": "flame", "hot": "thermometer", "heat": "thermometer", "temperature": "thermometer", "cold": "snowflake",
    "snow": "snowflake", "ice": "ice", "freeze": "ice", "float": "ice", "phone": "phone", "screen": "phone", "internet": "phone", "people": "person",
    "person": "person", "human": "person", "body": "person", "home": "house", "house": "house", "earth": "globe", "world": "globe", "planet": "globe",
    "mountain": "mountain", "lightning": "bolt", "electric": "bolt", "electricity": "bolt", "energy": "bolt", "power": "bolt", "heart": "heart",
    "love": "heart", "idea": "bulb", "light": "bulb", "bulb": "bulb", "eye": "eye", "see": "eye", "look": "magnifier", "closer": "magnifier",
    "detail": "magnifier", "colour": "prism", "color": "prism", "blue": "prism", "rainbow": "rainbow", "wave": "wave", "waves": "wave", "sound": "wave",
    "molecule": "molecule", "atom": "molecule", "atoms": "molecule", "crystal": "hexagon", "answer": "check", "true": "check", "wrong": "cross", "twist": "bolt"}
SPARE = ["bulb", "magnifier", "globe", "star", "drop", "eye", "prism", "molecule", "leaf", "hexagon"]
AMBIENT = ["dust", "bubbles", "stars", "petals", "snow"]

# a placeholder line per beat: (title, short say, long say). A *starred* word is the scene's emphasis.
LINES = {
    "hook": [("{q5}", "{Q}", "{Q} The *answer* is stranger than it looks.")],
    "curiosity": [("It looks *obvious*", "It looks *obvious*, until you look closer.", "It looks *obvious* at first, but the closer you look, the stranger it gets.")],
    "explain-setup": [("What *everyone* sees", "Start with what *everyone* can see.", "Start with the part *everyone* can see, because the whole answer grows out of it.")],
    "explain-mechanism": [("One simple *rule*", "One simple *rule* is doing all the work.", "Underneath, one simple *rule* is doing all the work, one small step after another.")],
    "explain-example": [("An *example* today", "You saw an *example* of it today.", "You have already seen an *example* of it today, and you probably never noticed.")],
    "explain-proof": [("Try it *yourself*", "Try it *yourself*: it holds every time.", "Try it *yourself* at home, and you will find that it holds every single time.")],
    "explain-detail": [("The smallest *detail*", "The *detail* that matters is the smallest.", "The *detail* that matters most is the smallest one, and it hides in plain sight.")],
    "explain-consequence": [("Then *everything* follows", "Change that, and *everything* else follows.", "Change that one small thing, and *everything* else follows from it like falling dominoes.")],
    "turn": [("Here is the *twist*", "But here is the *twist* nobody expects.", "But here is the *twist* that nobody expects, and it changes the whole picture.")],
    "reframe": [("A bigger *question*", "So the *question* was never that simple.", "So the real *question* was never that simple, and the answer is bigger than it.")],
    "payoff": [("Why it *matters*", "That is why it *matters* to you.", "That is why it *matters* to you, quietly, on every single ordinary day.")],
    "closer": [("Now you *know*", "Now you *know*. Look again tomorrow.", "Now you *know*. Look again tomorrow, and you will see it everywhere.")],
}


def seed_of(*parts):
    return zlib.crc32("|".join(str(p) for p in parts).encode("utf-8")) & 0x7FFFFFFF


def question(topic):
    topic = " ".join(str(topic).split())
    q = topic[:1].upper() + topic[1:]
    if not re.search(r"[.?!]$", q):
        q += "?" if re.match(r"(why|how|what|when|where|who|which|can|do|does|is|are)\b", topic, re.I) else "."
    return q


def plain(text):
    return str(text).replace("*", "")


def tokens(say):
    """The say's words as written, without punctuation → [(word, starred)]."""
    out, star = [], False
    for part in re.split(r"(\*)", str(say)):
        if part == "*":
            star = not star
            continue
        out += [(w, star) for w in re.findall(r"[A-Za-z][A-Za-z'’-]*|\d[\d.,]*", part)]
    return out


def anchorable(w):
    return bool(re.fullmatch(r"[A-Za-z]{3,}", w)) and w.lower() not in HEADS


def keywords(say):
    """The sentence's content words, the starred one first, each good as an '@word' anchor → [word]."""
    seen, star, rest = set(), [], []
    for w, s in tokens(say):
        k = w.lower()
        if not anchorable(w) or k in seen or (k in STOP and not s):
            continue
        if len(k) < 4 and not s:
            continue
        seen.add(k)
        (star if s else rest).append(w)
    rest.sort(key=lambda w: -len(w))
    return star + rest


def with_star(say):
    """A sentence with one emphasised word: the user's stars, else its longest content word."""
    say = " ".join(str(say).split())
    if "*" in say:
        return say
    kw = keywords(say)
    if not kw:
        return say
    return re.sub(rf"\b{re.escape(kw[0])}\b", f"*{kw[0]}*", say, count=1)


def title_of(say, i=0):
    """A 2–5 word title from a sentence: the words around its emphasis."""
    tk = tokens(say)
    if not tk:
        return ""
    if i == 0 and len(tk) <= 7:
        k = next((j for j, (_, s) in enumerate(tk) if s), len(tk) - 1)
        return " ".join(f"*{w}*" if j == k else w for j, (w, _) in enumerate(tk)) + ("?" if plain(say).rstrip().endswith("?") else "")
    k = next((j for j, (_, s) in enumerate(tk) if s), min(len(tk) - 1, 2))
    a = max(0, k - 2)
    ws = [w for w, _ in tk[a:k]]
    while ws and ws[0].lower() in STOP and len(ws) > 1:
        ws.pop(0)
    out = " ".join(ws + [f"*{tk[k][0]}*"])
    return out[:1].upper() + out[1:]


def script(topic, n, words=13, lines=None):
    """A sentence and a title per scene → ([{say, title, id, label, brief}], placeholder: bool)."""
    import reely
    own = [with_star(ln) for ln in (lines or []) if str(ln).strip()]
    if own:
        n = max(2, min(12, len(own)))
        own = own[:n]
    beats = reely.director(topic, n)
    q = question(topic)
    out = []
    mean = sum(b["words"] for b in beats[:n]) / max(1, len(beats[:n]))
    for b in beats[:n]:
        i = b["i"]
        if own and i < len(own):
            say, title = own[i], title_of(own[i], i)
        else:
            bank = LINES.get(b["id"]) or LINES["explain-mechanism" if b["id"].startswith("explain") else "payoff"]
            t, short, long = bank[seed_of(topic, i) % len(bank)]
            # the beat's own budget (director.js `hold`): a short beat says the short line, so the lengths vary
            say = (long if words >= 12 and b["words"] >= 0.85 * mean else short).replace("{Q}", q)
            title = title_of(q, 0) if "{q5}" in t else t
            if "{q5}" in t and len(tokens(q)) > 7:
                kw = keywords(q)
                title = " ".join(w for w, _ in tokens(q)[:4]) + (f" *{kw[0]}*?" if kw else "?")
        out.append({"say": say, "title": title, "id": b["id"], "label": b["label"], "brief": b["brief"], "words": b["words"], "intensity": b["intensity"]})
    return out, not own


# ══════════════════════════ a rich scene for a sentence ═════════════════════
def object_for(say, topic="", i=0, beat=""):
    for w, _ in tokens(say) + tokens(topic):
        o = OBJECT_WORDS.get(w.lower())
        if o:
            return o
    return {"hook": "question", "closer": "check", "turn": "bolt", "payoff": "heart"}.get(beat) or SPARE[(seed_of(topic) + i) % len(SPARE)]


def second_object(first, i, topic=""):
    pool = [o for o in SPARE + ["sun", "moon", "cloud", "tree"] if o != first]
    return pool[(seed_of(topic, "b") + i) % len(pool)]


def label(w):
    return w.lower()


LAYOUTS = ["hero", "kinetic", "fold", "burst", "liquid", "flow", "zoom", "compare", "orbit", "timeline", "cutaway"]
BY_BEAT = {"hook": ["hero", "kinetic", "burst"], "turn": ["burst", "kinetic", "fold"], "closer": ["fold", "orbit", "kinetic"], "payoff": ["orbit", "liquid", "burst"],
           "curiosity": ["compare", "zoom", "fold"]}
KINETIC = ["slam", "pop", "wave", "stack", "split", "type"]
FOLDS = ["gatefold", "accordion", "corner"]
CONTAINERS = ["beaker", "glass", "flask", "jar", "round"]


def layout(say, i=0, n=6, topic="", beat="", variant=0, loop=False, avoid=None, flat3d=False, anchors=True):
    """
    One scene's picture for a sentence → {block, camera, transition, particles, …} (no say, title or bg: those are the
    card's own). `variant` 0 is the director's pick for this beat; each next one another layout. `avoid`: the layout
    names of the neighbours. `flat3d`: a 3D style (its own lens makes the moves: no 2D camera, no moving cut).
    `anchors=False`: times in seconds, never '@word' — for a placeholder sentence its writer will replace.
    """
    kw = keywords(say) or ["this"]
    em = kw[0]
    anch = [w for w in kw if anchorable(w)] if keywords(say) else []

    def at(w, off=-0.3, still=0):
        """A time on the word (a number in a loop, where everything is there, or when the word cannot be an anchor)."""
        if loop or not anchors or not anchorable(w):
            return still
        return f"@{w.lower()}" + (f"{off:+g}" if off else "")
    lands = (lambda w: {}) if loop or not anchors else (lambda w: {"land": f"@{w.lower()}"} if anchorable(w) else {})
    obj = object_for(say, topic, i, beat)
    s = seed_of(topic, i)
    first = BY_BEAT.get(beat) or [x for x in LAYOUTS if x not in ("hero", "burst")]
    order = first + [x for x in LAYOUTS if x not in first]
    order = order[s % len(first):len(first)] + order[:s % len(first)] + order[len(first):]
    cands = [x for x in order if x not in (avoid or [])] or order
    if len(anch) < 2:  # these need two or three words to land on
        cands = [x for x in cands if x not in ("flow", "compare", "timeline", "cutaway")] or ["hero"]
    name = cands[variant % len(cands)]
    sc = {"layout": name}
    w2 = anch[1] if len(anch) > 1 else em
    w3 = anch[2] if len(anch) > 2 else None
    cap = w2  # under a picture: another word than the title's emphasis, when the sentence has one
    if name == "hero":
        sc["block"] = {"type": "figure", "object": obj, "label": label(cap), **({"badge": "?", "badgeAt": at(em, 0, 0.8)} if beat == "hook" and not loop else {}), "at": 0, "shine": at(em, 0, 1.2)}
    elif name == "kinetic":
        sc["block"] = {"type": "kinetic", "style": KINETIC[(s + variant) % len(KINETIC)]}
        sc["title"] = ""
    elif name == "fold":
        sc["block"] = {"type": "fold", "style": FOLDS[(s + variant) % len(FOLDS)], "object": obj, "label": label(em), **lands(em)}
    elif name == "burst":
        sc["block"] = {"type": "figure", "object": obj, "label": label(cap), "at": 0, "flare": at(em, 0, 1.0)}
        sc["particles"] = {"kind": ["confetti", "sparks", "icons"][(s + variant) % 3], "burst": at(em, 0, 0.8), "origin": [540, 900]}
        if sc["particles"]["kind"] == "icons":
            sc["particles"]["object"] = "star"
    elif name == "liquid":
        sc["block"] = {"type": "liquid", "container": CONTAINERS[(s + variant) % len(CONTAINERS)], "level": 0.72, "fillAt": at(em, -0.6, 0.2), "pour": True, "bubbles": 18, "value": True}
        if loop:
            sc["block"].pop("pour")
    elif name == "flow":
        steps = [{"label": label(w), **lands(w)} for w in ordered(say, [em, w2] + ([w3] if w3 else []))]
        sc["block"] = {"type": "flow", "steps": steps, **({"direction": "right"} if len(steps) <= 3 and all(len(x["label"]) <= 9 for x in steps) and s % 2 else {})}
    elif name == "zoom":
        sc["block"] = {"type": "zoom", "object": obj, "target": [0.58, 0.46], "detail": {"object": second_object(obj, i, topic), "count": 6, "arrange": "scatter", "drift": True}, "label": label(em),
                       **({} if loop else {"at": 0, "zoomAt": at(em, -0.5, 0.9)})}
    elif name == "compare":
        a, b = ordered(say, [em, w2])[:2]
        sc["block"] = {"type": "comparison", "left": {"object": obj, "label": label(a)}, "right": {"object": second_object(obj, i, topic), "label": label(b), **lands(b)},
                       "at": 0, "highlight": "right" if b == em else "left"}
    elif name == "orbit":
        sc["block"] = {"type": "figure", "object": obj, "label": label(cap), "size": 380, "at": 0}
        sc["particles"] = {"kind": "stars", "emit": "orbit", "radius": 330, "count": 26, "layer": "front"}
    elif name == "timeline":
        whens = ["first", "then", "now"]
        ev = [{"when": whens[k], "label": label(w), **lands(w)} for k, w in enumerate(ordered(say, [em, w2] + ([w3] if w3 else [])))]
        sc["block"] = {"type": "timeline", "events": ev}
    else:  # cutaway
        ly = [{"label": label(w), **lands(w)} for w in ordered(say, [em, w2] + ([w3] if w3 else []))]
        sc["block"] = {"type": "cutaway", "layers": ly, "shape": "rings" if s % 2 else "bands"}
    sc["block"] = {k: v for k, v in sc["block"].items() if v is not None}
    if "particles" not in sc and name not in ("liquid", "kinetic") and (i + s) % 2 == 0:  # life in the air on every other scene
        sc["particles"] = {"kind": AMBIENT[(s + i + variant) % len(AMBIENT)], "layer": "back", "count": 40, "area": "stage"}
    if not flat3d:
        cams = ["push-in", "drift", "orbit", "pull-out", "rise", "settle", "descend", "tilt-up"]
        cam = cams[(s + i + variant) % len(cams)]
        if name == "kinetic" and cam in ("orbit", "tilt-up", "settle"):
            cam = "push-in"
        if name == "fold" and cam in ("rise", "push-in"):  # the card stands the stage's full height: a move that carries its
            safe = [c for c in cams if c not in ("rise", "push-in")]  # foot down runs it into one-word captions (the QA's error)
            cam = safe[(s + i + variant) % len(safe)]
        if loop and cam in ("settle", "tilt-up", "pull-out"):
            cam = "drift"
        sc["camera"] = cam
        if i > 0 or loop:
            cuts = ["fold", "shape", "liquid", "zoom", "curl", "panels", "flash", "stripes", "push", "slide"]
            t = cuts[(s + 2 * i + variant) % len(cuts)]
            tr = {"type": t}
            if t in ("push", "slide"):
                tr["dir"] = ["left", "up", "right"][(s + i) % 3]
            if t == "shape":
                tr["shape"] = ["circle", "diamond", "star", "blob"][(s + i) % 4]
            if beat == "turn":
                tr = {"type": "flash"} if t != "zoom" else {"type": "zoom"}
            sc["transition"] = tr
    return sc


def ordered(say, words):
    """`words` in the order the sentence says them, without repeats."""
    pos = {w.lower(): k for k, (w, _) in reversed(list(enumerate(tokens(say))))}
    seen, out = set(), []
    for w in sorted(words, key=lambda w: pos.get(w.lower(), 999)):
        if w.lower() not in seen:
            seen.add(w.lower())
            out.append(w)
    return out


def scenes_for(topic, lines_, loop=False, flat3d=False, pace=None, anchors=True):
    """The scene objects of a video (data) for script() lines, no two neighbours alike in block, camera or cut."""
    bgs = ["day", "soft", "cool", "day", "warm", "vivid", "cool", "day", "soft", "night", "warm", "day"]
    out, used = [], []
    n = len(lines_)
    for i, ln in enumerate(lines_):
        avoid = used[-(len(LAYOUTS) - 3):]
        v = 0
        while True:
            sc = layout(ln["say"], i, n, topic, ln["id"], v, loop, avoid, flat3d, anchors)
            last = out[-1] if out else {}
            if v < 8 and last and (sc["block"]["type"] == last["block"]["type"] or (sc.get("camera") and sc.get("camera") == last.get("camera")) or (sc.get("transition") and (sc["transition"] or {}).get("type") == (last.get("transition") or {}).get("type"))):
                v += 1
                continue
            break
        used.append(sc.pop("layout"))
        title = sc.pop("title", ln["title"])
        # the closer is dark: the video's fade to black then never pulls a dark title under 3 : 1 in its last frames
        scene = {"bg": "night" if i == n - 1 and not loop else bgs[i % len(bgs)]}
        if title != "":
            scene["title"] = {"text": title, "at": 0} if i == 0 and not loop else title
        else:
            scene["title"] = ""
        scene["say"] = ln["say"]
        if pace and (loop or i < len(lines_) - 1):
            scene["pace"] = pace
        elif pace:  # the last scene keeps its tail: the closing fade must not run over a title still being read
            scene["lead"] = 0.15
        if i == 0 and not loop:
            scene["transition"] = {"intro": False}
            sc.pop("transition", None)
        if i == n - 1 and not loop and (sc.get("particles") or {}).get("layer") == "back":
            sc.pop("particles")  # the closer is still: nothing drifts over its title while the picture fades out
        scene.update(sc)
        if ln.get("id") == "turn":
            scene["tension"] = 0.9
        out.append(scene)
    return out


# ══════════════════════════ anchors that outlive an edited sentence ═════════
ANCHOR = re.compile(r'^@("?)([^"#+~:]+?)\1(#\d+)?(\.end)?(#\d+)?([+-]\d+(?:\.\d+)?)?$')


def norm_words(text):
    return [w for w in (re.sub(r"[^a-z0-9]", "", t) for t in plain(text).lower().split()) if w]


def repair_anchors(video):
    """
    A card whose sentence was rewritten still times its picture on words of the old one ('@obvious'), and the build
    refuses that. Put every such anchor of a scene on a content word of the sentence as it is now (its offset kept),
    in place → ["scene 2: @obvious → @colour", …]. An anchor whose word is still said is never touched.
    """
    notes = []
    for i, sc in enumerate(video.get("scenes") or [] if isinstance(video, dict) else []):
        if not isinstance(sc, dict) or not isinstance(sc.get("say"), str):
            continue
        said = norm_words(sc["say"])
        kws = [w for w in ordered(sc["say"], keywords(sc["say"])) if anchorable(w)]
        state = {"k": 0}

        def stale(v):
            m = ANCHOR.match(v) if isinstance(v, str) else None
            if not m:
                return None
            ph = norm_words(m.group(2))
            if not ph or (not m.group(1) and (ph[0] in HEADS or re.match(r"(beat|bar|half|onset|section)\b", m.group(2)))):
                return None
            if any(said[j:j + len(ph)] == ph for j in range(len(said) - len(ph) + 1)):
                return None
            return m

        def fix(v):
            m = stale(v)
            if not m:
                return v, False
            if not kws:
                return None, True
            w = kws[state["k"] % len(kws)].lower()
            state["k"] += 1
            new = f"@{w}{m.group(4) or ''}{m.group(6) or ''}"
            notes.append(f"scene {i + 1}: {v} → {new}")
            return new, True

        def walk(o):
            if isinstance(o, dict):
                for k in list(o):
                    if k in ("say", "title", "text", "label", "note", "$expr", "$fn", "shot"):
                        continue
                    if isinstance(o[k], str):
                        nv, hit = fix(o[k])
                        if hit and nv is None:
                            notes.append(f"scene {i + 1}: {k}: {o[k]} taken out (the sentence has no word to time it on)")
                            del o[k]
                        elif hit:
                            o[k] = nv
                    else:
                        walk(o[k])
            elif isinstance(o, list):
                for j, x in enumerate(o):
                    if isinstance(x, str):
                        nv, hit = fix(x)
                        if hit and nv is not None:
                            o[j] = nv
                    else:
                        walk(x)
        walk(sc)
    return notes


# ══════════════════════════ the choices ═════════════════════════════════════
def parse_kv(s):
    out = {}
    for part in str(s or "").split():
        m = re.match(r"^([\w-]+)=(.*)$", part)
        if m:
            out[m.group(1)] = m.group(2)
    return out


def kv_text(d):
    return " ".join(f"{k}={v}" for k, v in d.items() if v not in ("", None))


def read_choices(meta, video):
    """The simple controls' values as a scene file states them."""
    mu = parse_kv(meta.get("music"))
    fo = video.get("foley") if isinstance(video, dict) else None
    sfx = (f"foley:{fo['palette']}" if isinstance(fo, dict) and fo.get("palette") else "foley") if fo else (meta.get("sfx") or "")
    cs = video.get("captionStyle") if isinstance(video, dict) else None
    cap = "off" if isinstance(video, dict) and video.get("captions") is False else "word" if cs == "word" or (isinstance(cs, dict) and cs.get("mode") == "word") else ""
    return {"style": meta.get("style", ""), "palette": meta.get("palette", ""), "aspect": meta.get("aspect") or "9:16", "loop": str(meta.get("loop", "")).lower() == "on",
            "mood": mu.get("mood", ""), "tempo": mu.get("tempo", ""), "arrange": mu.get("arrange") == "on", "sfx": sfx if sfx in dict(SFX) else "", "captions": cap,
            "deliver": meta.get("deliver", "")}


def apply_choices(meta, video, ch, styles=None):
    """
    Write the controls into (meta, video) → (meta, video); raises ValueError with a sentence on a value no control offers.
    Only the keys `ch` names change; a key the file writes in a form the controls do not know (captionStyle as an
    object, foley with a density) is kept unless its control is given another value.
    """
    meta, video = dict(meta), dict(video)
    if "style" in ch and ch["style"]:
        if styles is not None and ch["style"] not in styles:
            raise ValueError(f"there is no style {ch['style']!r}")
        meta["style"] = ch["style"]
    if "palette" in ch:
        meta["palette"] = ch["palette"] or None
    if "aspect" in ch:
        if ch["aspect"] not in ASPECTS:
            raise ValueError(f"the frame is one of {', '.join(ASPECTS)} — got {ch['aspect']!r}")
        meta["aspect"] = None if ch["aspect"] == "9:16" else ch["aspect"]
        if "deliver" not in ch and meta.get("deliver") in ("shorts", "youtube"):  # the YouTube default follows the frame
            import build as builder
            meta["deliver"] = builder.deliver_for(ch["aspect"])
    if "loop" in ch:
        meta["loop"] = "on" if ch["loop"] else None
        if ch["loop"]:
            meta["outro"] = None
            if not isinstance(video.get("loop"), dict):
                video["loop"] = {"seam": "auto"}
        elif video.get("loop") == {"seam": "auto"}:
            video.pop("loop")
    if any(k in ch for k in ("mood", "tempo", "arrange")):
        mu = parse_kv(meta.get("music"))
        if ch.get("mood"):
            mu["mood"] = str(ch["mood"])
        if "tempo" in ch:
            t = str(ch["tempo"] or "").strip()
            if t:
                if not re.fullmatch(r"\d{2,3}", t) or not 40 <= int(t) <= 200:
                    raise ValueError(f"the tempo is 40 to 200 beats a minute — got {t!r}")
                mu["tempo"] = t
            else:
                mu.pop("tempo", None)
        if "arrange" in ch:
            if ch["arrange"] and mu.get("file"):
                raise ValueError("the arranged score is the generated music's: this video plays a music file")
            if ch["arrange"]:
                mu["arrange"] = "on"
            else:
                mu.pop("arrange", None)
        meta["music"] = kv_text(mu)
    if "sfx" in ch:
        v = ch["sfx"] or ""
        if v not in dict(SFX):
            raise ValueError(f"the effects are one of {', '.join(k or 'style' for k, _ in SFX)} — got {v!r}")
        if v.startswith("foley"):
            meta["sfx"] = None
            video["foley"] = {"palette": v.split(":", 1)[1]} if ":" in v else "auto"
        else:
            meta["sfx"] = v or None
            video.pop("foley", None)
    if "captions" in ch:
        v = ch["captions"] or ""
        if v not in dict(CAPTIONS):
            raise ValueError(f"the captions are one of {', '.join(k or 'line' for k, _ in CAPTIONS)} — got {v!r}")
        video.pop("captions", None)
        if v == "off":
            video["captions"] = False
        if v == "word":
            if not (isinstance(video.get("captionStyle"), dict) and video["captionStyle"].get("mode") == "word"):
                video["captionStyle"] = "word"
        else:
            video.pop("captionStyle", None)
    if "deliver" in ch:
        meta["deliver"] = ch["deliver"] or None
    if "preset" in ch:  # the narration's style (`reely voices presets`): //@voice <preset>
        v = str(ch["preset"] or "")
        if v and not re.fullmatch(r"[a-z][a-z0-9_-]{0,30}", v):
            raise ValueError(f"a narration style is a name such as calm or hype — got {v!r}")
        meta["voice"] = v or None
    return meta, video


# ══════════════════════════ the scene file ══════════════════════════════════
def js_scene(sc, note=None):
    from tools.concepts import js
    lines = [f"      // {note}"] if note else []
    lines.append("      {")
    lines += [f"        {k}: {js(v)}," for k, v in sc.items()]
    lines.append("      },")
    return "\n".join(lines)


def scene_file(topic, c, name, choices=None, lines=None, styles3d=("realistic", "three3d", "space")):
    """
    The scene file "Make my video" writes: a concept's look and music under the user's choices, a rich scene per
    sentence → (text, info). info: { placeholder, scenes, seconds, words }.
    """
    from tools.concepts import js
    ch = dict(choices or {})
    length = int(ch.get("length") or 0)
    if length and length not in LENGTHS:
        raise ValueError(f"the length is one of {', '.join(str(k) for k in LENGTHS)} seconds — got {length!r}")
    plan = LENGTHS.get(length) or {"scenes": c["scenes"], "words": 13}
    loop = bool(ch.get("loop", c.get("loop")))
    meta = {}
    for ln in c["header"]["meta"]:
        m = re.match(r"//@(\w+)\s*(.*)$", ln)
        if m:
            meta[m.group(1)] = m.group(2)
    meta.pop("loop", None)
    video = {"tension": c["tension"]} if c.get("tension") else {}
    ch.setdefault("loop", loop)
    meta, video = apply_choices(meta, video, {k: v for k, v in ch.items() if k != "length" and not (k in ("style", "mood") and not v) and not (k == "palette" and v in (None, "auto"))})
    flat3d = meta.get("style") in styles3d
    if not flat3d:
        video.setdefault("life", "auto")  # secondary motion: a settled scene re-frames on its phrases (modules/life.js)
    sents, placeholder = script(topic, plan["scenes"], plan["words"], lines)
    scenes = scenes_for(topic, sents, loop, flat3d, plan.get("pace"), anchors=not placeholder)
    q = question(topic)
    head = [f"//@title {q}", "//@bg #10131f", "//@ui #ffffff"]
    order = ["style", "palette", "aspect", "loop", "deliver", "sfx", "music"]
    head += [f"//@{k} {meta[k]}" for k in order if meta.get(k)]
    head += [f"//@{k} {v}" for k, v in meta.items() if k not in order and v]
    head += ["//@fonts default", f"//@narration {name}.narration.json"]
    vlines = "".join(f"    {k}: {js(v)},\n" for k, v in video.items())
    body = "\n".join(js_scene(sc, f"{i + 1}. {sents[i]['label']} — {sents[i]['brief']}") for i, sc in enumerate(scenes))
    note = ("// The narrator's lines are PLACEHOLDERS from the director's brief: the studio does not know the facts.\n// Write what each scene says on its card (or in `say` below), then make the video again.\n" if placeholder else "")
    text = f"""{chr(10).join(head)}
//
// Made in the studio (`reely studio`) from concept {c['rank']} ({c['angle']}: {c['label']}), score {c['score']}.
// thesis   {c['thesis']}
{note}// Every scene is a card: its title, what the narrator says (say), the background (bg), what it shows (block),
// how the camera moves (camera) and the cut into it (transition).
(function () {{
  'use strict';
  Reel.video({{
{vlines}    scenes: [
{body}
    ],
  }});
}})();
"""
    words = sum(len(tokens(s["say"])) for s in sents)
    per = 0.25 if plan.get("pace") == "tight" else 1.6
    return text, {"placeholder": placeholder, "scenes": len(scenes), "words": words, "seconds": round(sum(per + len(tokens(s["say"])) / 2.6 for s in sents), 1), "loop": loop}


# ══════════════════════════ the pipeline ════════════════════════════════════
HUMAN = {
    "narrate": "The voice could not be recorded. If you chose the neural voice, it may not be installed: choose the draft voice, or run `reely voices install kokoro` once. Then press Resume.",
    "build": "The video does not build: a card holds something the engine cannot read. The problems below name the scene and the field — fix them on the cards, then press Resume.",
    "check": "The layout check found something a viewer would see: text that does not fit, overlaps or leaves the safe area. The lines below name the scene. Shorten the title or the labels on that card (or press “Another layout”), then Resume — or continue anyway.",
    "proxy": "The fast render stopped. The log has the reason; Resume tries again from here (finished scenes are kept).",
    "perfect": "The judge could not run. The log has the reason; Resume tries again, or continue without it.",
    "render": "The full render stopped. Resume picks up where it stopped: finished scenes are kept.",
    "encode": "The delivery file could not be made. The log has the reason; Resume tries again.",
}


def budget_ms(style):
    """Milliseconds a frame of this style at 1080×1920 (styles/budgets.json when it is there) → float or None."""
    p = ROOT / "styles" / "budgets.json"
    try:
        d = json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    for src in (d, d.get("styles") if isinstance(d, dict) else None, d.get("budgets") if isinstance(d, dict) else None):
        v = src.get(style) if isinstance(src, dict) else None
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            return float(v)
        if isinstance(v, dict):
            for k in ("ms", "budget", "budgetMs", "budget_ms", "frame_ms", "total", "draw"):
                if isinstance(v.get(k), (int, float)) and not isinstance(v.get(k), bool):
                    return float(v[k])
    return None


FRAMES = re.compile(r"(\d+)/(\d+) frames")
TODO = re.compile(r"(\d+) frames @")


class Pipeline:
    """
    One video's run through the steps, in a thread. `runner(step, opts)` starts a step and returns a job (studio.Jobs)
    or, for an in-process step, (ok, lines). State is kept in out/<name>/studio/pipeline.json, so a run that failed —
    or a studio that was closed — resumes from the step that did not finish.
    """

    def __init__(self, project, runner, jobs, state_file, opts=None, info=None):
        self.project, self.runner, self.jobs, self.file = project, runner, jobs, Path(state_file)
        self.opts = dict(opts or {})
        self.info = dict(info or {})  # frames, seconds, style, sha, fps
        self.lock = threading.RLock()
        self.state = "idle"
        self.steps = [{"id": i, "label": lab, "weight": w, "status": "pending", "percent": 0, "seconds": 0, "note": "", "lines": []} for i, lab, w in STEPS]
        self.message, self.job, self.thread, self.started, self.rate = "", None, None, None, {}
        self._cancel = False
        self.load()

    # ── persistence ──
    def load(self):
        try:
            d = json.loads(self.file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return
        by = {s["id"]: s for s in d.get("steps", []) if isinstance(s, dict)}
        for s in self.steps:
            o = by.get(s["id"])
            if o:
                s.update({k: o[k] for k in ("status", "percent", "seconds", "note", "lines") if k in o})
                if s["status"] == "running":
                    s["status"] = "failed"
                    s["note"] = "the studio was closed while this ran"
        self.opts = d.get("opts") or self.opts
        self.info = d.get("info") or self.info
        self.rate = d.get("rate") or {}
        self.state = d.get("state", "idle")
        self.message = d.get("message", "")
        if self.state == "running":
            self.state, self.message = "failed", "The studio was closed while the video was being made. Press Resume to go on from where it stopped."

    def save(self):
        self.file.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.file.with_name(self.file.name + ".tmp")
        tmp.write_text(json.dumps({"format": "reely-studio-pipeline/1", "project": self.project, "state": self.state, "message": self.message, "opts": self.opts, "info": self.info,
                                   "rate": self.rate, "steps": [{k: s[k] for k in ("id", "status", "percent", "seconds", "note", "lines")} for s in self.steps]}, indent=1), encoding="utf-8")
        tmp.replace(self.file)

    # ── the numbers ──
    def wanted(self):
        until = self.opts.get("until", "delivery")
        skip = set()
        if until == "proxy":
            skip |= {"render", "encode"}
        if not self.opts.get("perfect", True):
            skip.add("perfect")
        return [s for s in self.steps if s["id"] not in skip]

    def estimate(self, sid):
        """Seconds a step is expected to take on this machine."""
        frames = self.info.get("frames") or 0
        secs = self.info.get("seconds") or 0
        ms = self.rate.get("render") or budget_ms(self.info.get("style")) or 40.0
        pms = self.rate.get("proxy") or ms * 0.45
        return {"narrate": 2 + secs * (0.02 if self.opts.get("narration") == "estimate" else 0.6 if self.opts.get("narration") == "kokoro" else 0.12),
                "build": 1, "check": 8 + (self.info.get("scenes") or 6) * 2.5, "proxy": 6 + frames * pms / 1000, "perfect": 25 + frames * pms / 1000 * 0.6,
                "render": 10 + frames * ms / 1000, "encode": 6 + secs * 0.5}.get(sid, 5)

    def view(self):
        with self.lock:
            steps = self.wanted()
            total = sum(s["weight"] for s in steps) or 1
            done = sum(s["weight"] * (1 if s["status"] in ("ok", "skipped", "soft") else s["percent"] / 100 if s["status"] == "running" else 0) for s in steps)
            eta = 0.0
            for s in steps:
                if s["status"] == "pending":
                    eta += self.estimate(s["id"])
                elif s["status"] == "running":
                    est = self.estimate(s["id"])
                    run = time.time() - (s.get("t0") or time.time())
                    eta += s["left"] if s.get("left") is not None else max(est * (1 - s["percent"] / 100), 0) if s["percent"] else max(est - run, 1)
            cur = next((s for s in steps if s["status"] == "running"), None)
            return {"project": self.project, "state": self.state, "message": self.message, "percent": round(100 * done / total, 1),
                    "eta": round(eta) if self.state == "running" else None, "etaFrom": "the style's budget" if budget_ms(self.info.get("style")) and not self.rate.get("render") else "the frames done so far" if cur and cur.get("left") is not None else "an estimate",
                    "step": cur["id"] if cur else None, "job": self.job, "opts": self.opts, "info": self.info,
                    "steps": [{"id": s["id"], "label": s["label"], "status": s["status"], "percent": round(s["percent"]), "seconds": round(s["seconds"], 1), "note": s["note"], "lines": s["lines"][-12:]} for s in steps]}

    # ── running ──
    def start(self, opts=None, info=None, restart=False, skip=None):
        with self.lock:
            if self.state == "running":
                return False
            if opts is not None:
                self.opts = dict(opts)
            if info:
                self.info.update(info)
            if restart:
                for s in self.steps:
                    s.update(status="pending", percent=0, seconds=0, note="", lines=[])
            for s in self.steps:
                if s["status"] in ("failed", "needs", "cancelled"):
                    s.update(status="skipped" if skip and s["id"] in skip else "pending", percent=0, note="skipped: you chose to continue" if skip and s["id"] in skip else "", lines=s["lines"] if skip and s["id"] in skip else [])
            self.state, self.message, self._cancel, self.started = "running", "", False, time.time()
            self.save()
            self.thread = threading.Thread(target=self.run, daemon=True)
            self.thread.start()
            return True

    def cancel(self):
        with self.lock:
            if self.state != "running":
                return False
            self._cancel = True
            job = self.job
        if job:
            self.jobs.cancel(job)
        return True

    def run(self):
        for s in self.wanted():
            if s["status"] in ("ok", "skipped", "soft"):
                continue
            with self.lock:
                if self._cancel:
                    break
                s.update(status="running", percent=0, t0=time.time(), left=None, lines=[], note="")
                self.save()
            ok, soft = self.step(s)
            with self.lock:
                s["seconds"] = time.time() - s["t0"]
                s["left"] = None
                if self._cancel:
                    s["status"] = "cancelled"
                    break
                if ok:
                    s.update(status="soft" if soft else "ok", percent=100)
                    self.save()
                    continue
                s["status"] = "needs" if s["id"] in ("build", "check") else "failed"
                self.state = s["status"]
                self.message = HUMAN.get(s["id"], "This step stopped. Resume tries again.")
                self.job = None
                self.save()
                return
        with self.lock:
            self.job = None
            if self._cancel:
                self.state, self.message = "cancelled", "Stopped. Everything made so far is kept: Resume goes on from here."
            else:
                self.state, self.message = "ok", ""
            self.save()

    def step(self, s):
        """Run one step → (ok, soft). Progress and the last lines land on `s` while it runs."""
        try:
            got = self.runner(s["id"], self.opts)
        except Exception as e:  # noqa: BLE001 - a step that cannot start is that step's failure, in words
            s["lines"] = [f"{type(e).__name__}: {e}"]
            return False, False
        if got is None:
            s["note"] = "nothing to do"
            return True, False
        if isinstance(got, tuple):
            ok, lines = got[0], list(got[1])
            s["lines"] = lines[-40:]
            if len(got) > 2 and got[2]:
                s["note"] = got[2]
            return ok, False
        with self.lock:
            self.job = got.id
        since, todo, t_first = 0, None, None
        while True:
            v = self.jobs.wait(got.id, since, timeout=1.0)
            if v is None:
                return False, False
            for ln in v["lines"]:
                m = TODO.search(ln)
                if m and s["id"] in ("proxy", "render"):
                    todo = int(m.group(1))
                m = FRAMES.search(ln)
                if m and s["id"] in ("proxy", "render", "perfect"):
                    a, b = int(m.group(1)), int(m.group(2))
                    if b:
                        now = time.time()
                        t_first = t_first or (now, a)
                        with self.lock:
                            s["percent"] = min(99, 100 * a / b) if s["id"] != "perfect" else min(60, 60 * a / b)
                            if a > t_first[1] and now > t_first[0] and s["id"] != "perfect":
                                per = (now - t_first[0]) / (a - t_first[1])
                                s["left"] = (b - a) * per + 4
                                self.rate[s["id"]] = round(per * 1000, 2)
                if ln.strip().startswith(("✗", "!")):
                    s["lines"] = (s["lines"] + [ln.strip()])[-40:]
            since = v["next"]
            if v["status"] not in ("queued", "running", "cancelling"):
                break
            if s["percent"] == 0 or s["id"] not in ("proxy", "render"):
                est = self.estimate(s["id"])
                with self.lock:
                    if s["id"] not in ("proxy", "render") or not t_first:
                        s["percent"] = max(s["percent"], min(95, 100 * (time.time() - s["t0"]) / max(est, 1) * 0.9))
        with self.lock:
            self.job = None
        if v["status"] == "ok":
            if todo == 0:
                s["note"] = "unchanged since the last render: reused"
            return True, False
        if s["id"] == "perfect" and v.get("code") == 1:  # below the bar: the video is still a video — say what is left, go on
            s["note"] = "the judge still finds something (the lines below); the video is made all the same"
            return True, True
        if not s["lines"]:
            s["lines"] = [ln for ln in (self.jobs.jobs[got.id].lines[-6:] if got.id in self.jobs.jobs else []) if ln.strip()]
        return False, False
