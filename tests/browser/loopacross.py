"""Narration across a loop's wrap (tools/across.py, `loop: { narration: 'across' }`) on real pixels and a real bounce:
tests/loopacross.scene.js's last sentence ("…, and then it starts again.") runs on into scene 1. The manifest's words past
the end are heard in the loop's head — the voice stem bounce has speech there, then the room before scene 1's first word;
the caption chip on the first frame is the chip on the last (the same phrase, wrapped); an sfx timed '4:@starts' sounds
in scene 1's head; and tools/loopqa.py's measure() — seam, strict step, colour, beat, level, spectrum, the voice across
the wrap — passes."""


def run(h):
    from tools import loopqa
    from tools._harness import rms_db

    p = h.open("tests/loopacross.scene.js")
    D = p.duration
    h.check(abs(D * 24 - round(D * 24)) < 1e-6, f"the loop is a whole number of frames: {D}")
    nar = p.eval("window.__VIDEO_META__.narration")
    over = nar["across"]
    h.check(0.5 < over <= 2.5, f"the manifest runs the last sentence {over} s past the wrap")
    last = nar["scenes"][-1]["words"]
    h.check(last[-1][2] > D + 0.5, f"the last word ends past the video's end: {last[-1]} vs {D}")
    first = nar["scenes"][0]["words"][0][1]
    h.check(first >= over + 0.3, f"scene 1's first word ({first} s) leaves room after the wrapped tail ({over} s)")

    # the word anchors wrap: '4:@starts' on the video's timeline is in scene 1's head
    starts = next(w for w in last if w[0].lower().startswith("starts"))
    t = p.eval("Reel.timeAt('4:@starts')")
    h.near(t, starts[1] - D, 1e-3, "'4:@starts' wraps into the loop's head")
    sfx = p.eval("Reel.audio.session.events.filter(e => e.type === 'fx' && e.t < 3).map(e => e.t)")
    h.check(any(abs(x - t) < 0.02 for x in sfx), f"the sfx on '4:@starts' sounds in scene 1's head ({t:.3f} s): {sfx[:8]}")

    # the captions: the chip at the last frame and at frame 0 is the same phrase; a wrapped word is captioned in the head
    def caption(at):
        items = p.layout(at)
        items = items if isinstance(items, list) else items.get("items", [])
        cap = [it for it in items if it.get("kind") == "caption"]
        return cap[0]["text"] if cap else None
    a, b = caption(D - 1 / 24), caption(0.0)
    h.check(a and a == b, f"the same caption either side of the wrap: {a!r} → {b!r}")

    # …in the same place: the wrapped chip rides the last scene's picture through a seam cut that moves it (a match)
    def chip(at):
        items = p.layout(at)
        items = items if isinstance(items, list) else items.get("items", [])
        return next((it for it in items if it.get("kind") == "caption"), None)
    ca, cb = chip(D - 1 / 24), chip(0.0)
    h.check(ca and cb and abs(ca["y"] - cb["y"]) < 6 and abs(ca["x"] - cb["x"]) < 6,
            f"the chip stays where it was across the wrap: {ca and (round(ca['x']), round(ca['y']))} → {cb and (round(cb['x']), round(cb['y']))}")
    w = last[-1]
    mid = (w[1] + w[2]) / 2 - D
    got = caption(mid)
    h.check(got and w[0].rstrip(".").lower() in got.lower(), f"“{w[0]}” is captioned in the head at {mid:.2f} s: {got!r}")

    # the voice stem: speech in the head (the folded tail), then the room, then scene 1's first word
    sr, v = p.audio({"stem": "voice"})
    seg = lambda a, b: v[int(a * sr):int(b * sr)]  # noqa: E731
    head = rms_db(seg(max(0.05, over - 0.6), over - 0.1))
    room = rms_db(seg(over + 0.08, first - 0.08))
    h.check(head > -40, f"the last sentence's tail is heard in the loop's head: {head:.1f} dBFS")
    h.check(room < head - 20, f"then the room before scene 1's first word: {room:.1f} dBFS against {head:.1f}")

    r = loopqa.measure(p, {}, pairs=24, out=None)
    h.check(not r["errors"], "loopqa passes on the narration across the wrap:\n" + "\n".join(r["errors"]))
    h.check(r["voice"]["across"] and r["voice"]["ok"], f"the voice check reads the sentence across the wrap: {r['voice']}")
    h.check(r["designed"] and r["beat"]["bar_ok"], f"a designed seam on whole bars: {r.get('beat')}")
    p.strip([D - 2 / 24, D - 1 / 24, 0.0, 1 / 24], h.out("seam.png"))
