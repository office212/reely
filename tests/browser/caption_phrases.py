"""The caption phraser on a real video (engine.js phrase / breakCost): videos/trees.scene.js as delivered. While each word
is said, the chip on the frame holds a whole phrase — "four hundred litres" in one chip, "a hundred metres" in one, never
an article or a short preposition left at a chip's end — and every chip stays inside the caption zone, left of the
button column, on at most two lines. One word at a time (captionStyle: 'word') shows "four", then "hundred", each as it
is said."""

KEEP = ["four hundred litres", "a hundred metres", "ten metres", "every single day", "the soil", "its pump"]
LOOSE = {"a", "an", "the", "of", "to", "in", "on", "at", "from", "into", "every", "its", "with"}


def caption_at(p, t):
    caps = [it for it in p.layout(t)["items"] if it["kind"] == "caption"]
    return caps[0] if caps else None


def run(h):
    p = h.open("videos/trees.scene.js")
    n = len(p.starts) - 1
    scenes = p.eval("n => Array.from({ length: n }, (_, i) => Reel.internals.scene(i).words.map(w => [w.w, Reel.internals.scene(i).start + w.t0, Reel.internals.scene(i).start + w.t1]))", n)
    bad, outside, chips = [], [], set()
    # a scene of kinetic type shows no chip: the type is its caption (scene 7 of trees)
    kinetic = p.eval("n => Array.from({ length: n }, (_, i) => [].concat(Reel.internals.scene(i).blocks || Reel.internals.scene(i).block || []).some(b => b && b.type === 'kinetic') || !!Reel.internals.scene(i).kinetic)", n)
    for i, ws in enumerate(scenes):
        if kinetic[i]:
            continue
        for w, t0, t1 in ws:
            cap = caption_at(p, (t0 + t1) / 2)
            if not cap:
                bad.append(f"scene {i + 1}: no chip while “{w}” is said")
                continue
            text = cap["text"]
            chips.add((i + 1, text))
            if cap["x"] < 40 or cap["x"] + cap["w"] > 960 or cap["y"] + cap["h"] > 1520:
                outside.append((i + 1, text, {k: round(cap[k]) for k in "xywh"}))
    for scene, text in sorted(chips):
        last = text.split()[-1].strip(",.?!").lower()
        if last in LOOSE:
            bad.append(f"scene {scene}: the chip “{text}” ends on “{last}”")
    said = " | ".join(t for s, t in sorted(chips) if s in (1, 2, 8))
    for k in KEEP:
        holders = [t for s, t in chips if k in t.lower()]
        if not holders:
            bad.append(f"“{k}” is split across chips: {said}")
    h.check(not bad, "trees: every number, unit and phrase in one chip — " + "\n    ".join(bad[:6]))
    h.check(not outside, f"trees: every chip inside the caption zone, left of the button column: {outside[:4]}")
    # the chip that says "four hundred litres" on the frame: inside the zone, at most two lines tall
    w4 = [x for x in scenes[1] if x[0].lower().startswith("hundred")][0]
    cap = caption_at(p, (w4[1] + w4[2]) / 2)
    h.check(cap and "four hundred litres" in cap["text"] and cap["h"] < 2 * 62 * 1.25 + 62 * 0.72 + 4 and cap.get("shown") == len(cap["text"].split()),
            f"trees scene 2: the chip of “four hundred litres” — {cap and {k: cap.get(k) for k in ('text', 'w', 'h', 'shown')}}")
    p.save((w4[1] + w4[2]) / 2, h.out("trees-four-hundred.png"))
    p.close()

    # one word at a time: the same say in captionStyle 'word' shows each word of the number as it is said
    p = h.open("tests/graphics2d.scene.js")
    miss = []
    for i in range(len(p.starts) - 1):
        ws = p.eval("i => Reel.internals.scene(i).words.map(w => [w.w, Reel.internals.scene(i).start + w.t0, Reel.internals.scene(i).start + w.t1])", i)
        for w, t0, t1 in ws:
            cap = caption_at(p, (t0 + t1) / 2)
            if not cap or w.replace("*", "").strip(",.!?").lower() not in cap["text"].lower():
                miss.append((w, cap and cap["text"]))
    h.check(not miss, f"one word at a time: every word on screen as it is said ({miss[:5]})")
    p.close()
