"""Kinetic type, automatic acting and lip-sync (modules/kinetic.js) on real pixels: the words land as they are said and
the QA sees each one; the emphasised word is larger and in the accent; the captions step aside (and come back where a
block asks); the actor's pose track is derived from the say (an explicit one wins); the mouth moves mid-word and the
actor looks exactly as before while it is silent; and a video that uses none of it draws the same bytes with the
module taken out of the page."""
import re

FACE = (420, 1100, 660, 1300)  # the actor's head at x 540, y 1390, scale 0.6


def when(p, spec):
    """Global seconds of '3:@word+0.1' (a scene counted from 1, then a scene-local time or anchor)."""
    scene, _, local = spec.partition(":")
    return p.eval("([i, a]) => Reel.internals.scene(i).start + Reel.timeOf(i, a)", [int(scene) - 1, local])


def words_at(p, t):
    return [i for i in p.layout(t)["items"] if i.get("kind") == "text" and i.get("block") == "kinetic"]


def run(h):
    p = h.open("tests/kinetic.scene.js")
    at = lambda spec: when(p, spec)  # noqa: E731
    # scene 1, mid-"water": every word said so far is on the page, the QA reads them, no caption chip
    t = at("1:@water+0.12")
    ws = words_at(p, t)
    got = [w["text"] for w in ws]
    h.check(got[:4] == ["Ice", "is", "lighter", "than"], f"the words said so far are on the page, in order: {got}")
    items = p.layout(t)["items"]
    h.check(not any(i.get("kind") == "caption" for i in items), "a kinetic scene shows no caption chip")
    big = {w["text"]: w for w in ws}
    if "lighter" in big and "Ice" in big:
        h.check(big["lighter"]["size"] > big["Ice"]["size"] * 1.2, f"the starred word is set larger ({big['lighter']['size']} vs {big['Ice']['size']})")
        h.check(big["lighter"]["color"] != big["Ice"]["color"], "the starred word is in the accent")
    # a word not yet said is not there
    t_ice = at("1:@ice")
    h.check(all(w["text"] in ("Ice",) for w in words_at(p, t_ice + 0.02)), f"only 'Ice' at its own start: {[w['text'] for w in words_at(p, t_ice + 0.02)]}")
    # a sentence end starts a new line, and the sentence said stays on the page above it, set smaller (the poster's
    # kicker): the stage never empties at a page turn
    t3 = at("3:@keeps+0.1") + 0.4
    w3 = {w["text"]: w for w in words_at(p, t3)}
    h.check("That" in w3 and "It" in w3, f"scene 3 carries 'It traps air.' above 'That keeps…': {sorted(w3)}")
    if "That" in w3 and "It" in w3:
        h.check(w3["It"]["size"] < w3["That"]["size"] * 0.8 and w3["It"]["y"] < w3["That"]["y"],
                f"the sentence said is smaller and above ({w3['It']['size']} at y {w3['It']['y']} vs {w3['That']['size']} at y {w3['That']['y']})")
    # scene 4 keeps its captions (captions: true)
    t4 = at("4:@coldest+0.1")
    h.check(any(i.get("kind") == "caption" for i in p.layout(t4)["items"]), "captions: true keeps the chip")
    p.strip([at("1:@lighter+0.04"), at("1:@lighter+0.3"), at("2:@floats+0.05"), at("2:@top+0.2"), at("3:@traps+0.1"), t3, t4], h.out("kinetic_strip.png"))

    a = h.open("tests/acting.scene.js")
    poses = a.eval("() => [0, 1, 2].map(i => Reel.internals.scene(i).def.actor.pose)")
    names = [x[1] for x in poses[1]]
    h.check(poses[0][0] == [0, "idle"] and "wave" in [x[1] for x in poses[0]] and "think" in [x[1] for x in poses[0]], f"scene 1 acts: {poses[0]}")
    h.check(names[:1] == ["idle"] and all(c in names for c in ("count1", "count2", "count3")), f"scene 2 counts its list off: {poses[1]}")
    h.check([x[1] for x in poses[2]] == ["idle", "cheer"], f"scene 3's own pose track wins: {poses[2]}")
    # the mouth moves mid-word: the face differs between two instants of the same pose a few frames apart
    box = FACE
    face = lambda t: a.pixels(t)[box[1]:box[3], box[0]:box[2], :3].astype(int)  # noqa: E731
    moved = 0
    for spec in ("1:@hello+0.05", "1:@there+0.05", "2:@cold+0.05", "2:@full+0.05", "3:@frozen+0.05"):
        t = when(a, spec)
        moved += int(abs(face(t) - face(t + 1 / 24)).max() > 40)
    h.check(moved >= 3, f"the mouth moves between frames mid-word (in {moved} of 5 words)")
    # silent: the tail of a scene, after its last word — the frame is the same with the lips switched off
    for i in range(3):
        t = a.starts[i] + a.eval(f"() => Reel.internals.scene({i}).dur") - 0.25
        h0 = a.hash(t)
        a.eval(f"() => {{ const S = Reel.internals.scene({i}); S.__m = S.mouth; S.mouth = null; }}")
        h.equal(a.hash(t), h0, f"scene {i + 1}: a silent actor looks as it did before lip-sync")
        a.eval(f"() => {{ const S = Reel.internals.scene({i}); S.mouth = S.__m; }}")
    # without audio (`reely narrate --estimate`): the letters move the mouth
    a.eval("() => { window.__V = window.__VOICE__; window.__VOICE__ = undefined; for (const i of [0, 1, 2]) { const S = Reel.internals.scene(i); S.mouth = Reel.kinetic.mouthOf(S); } }")
    moved = 0
    for spec in ("1:@hello+0.05", "1:@there+0.05", "2:@cold+0.05", "2:@full+0.05", "3:@frozen+0.05"):
        t = when(a, spec)
        moved += int(abs(face(t) - face(t + 1 / 24)).max() > 40)
    h.check(moved >= 3, f"without audio, the letters move the mouth mid-word (in {moved} of 5 words)")
    a.eval("() => { window.__VOICE__ = window.__V; for (const i of [0, 1, 2]) { const S = Reel.internals.scene(i); S.mouth = Reel.kinetic.mouthOf(S); } }")
    a.strip([when(a, s) for s in ("1:@hello+0.1", "1:@floats+0.1", "2:@cold+0.1", "2:@air+0.1", "3:@frozen+0.1")], h.out("acting_strip.png"))

    # a video without kinetic type or acting: the same bytes with modules/kinetic.js taken out of the page
    html = h.build("tests/texture_cost.scene.js")
    src = html.read_text(encoding="utf-8")
    cut = re.sub(r"<script>/\* modules/kinetic\.js \*/.*?</script>\n", "", src, flags=re.S)
    h.check(cut != src, "the page carries modules/kinetic.js")
    bare = html.with_name("bare.html")
    bare.write_text(cut, encoding="utf-8")
    with_mod, without = h.open(html), h.open(bare)
    for t in [0.0, with_mod.starts[1] + 1.3, with_mod.duration * 0.5, with_mod.duration - 0.6]:
        h.equal(with_mod.hash(t), without.hash(t), f"texture_cost at {t:.2f} s with and without modules/kinetic.js")
