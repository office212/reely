"""
Stage 17 of PROGRAM.md on tests/world.scene.js: the world alive (styles/_world.js). 1 · a sunset inside one scene: the
light track's blend runs golden → twilight → night, the frame gets darker and less warm, the street's lamps come up with
the dark. 2 · rain that starts on a word: the drops thicken over the ramp and the street gets wet (its mirror rises).
3 · the room's floor lamp switches on at its word and lights the woman. 4 · a phone's screen wakes on its word and lights
the man's face from below. 5 · a glass of water refracts (two transmissive meshes) and paints no NaN. 6 · breath vapour
at the man's mouth and the dog's muzzle, the dog watching the speaker with look-aways and ear flicks. The probe series
poses each scene without rendering it.
"""
import numpy as np

TAGS = ("cast",)  # a heavy realistic-character check: CI runs it when the cast's files change, and every night


def run(h):
    p = h.open("tests/world.scene.js", stage3d="draft")
    S = list(p.starts) + [p.duration]
    at = lambda i, w: p.eval(f"() => Reel.internals.scene({i}).at({w!r})")  # noqa: E731

    def frame(t, name=None):
        img = np.asarray(p.pixels(t), dtype=np.float32)[..., :3]
        if name:  # kept in out/selftest/world/ to look at
            from PIL import Image

            Image.fromarray(img.astype(np.uint8)).resize((540, 960)).save(h.out(name + ".png"))
        return img, p.eval("() => Reel.real.probe()")

    def series(i, ts):
        p.pixels(S[i] + 0.4)  # one frame, so the probe has the scene
        return p.eval("ts => Reel.real.probeSeries(ts)", ts)

    def region(img, x0, y0, x1, y1):
        x0, x1 = max(0, int(x0)), min(1080, int(x1))
        y0, y1 = max(0, int(y0)), min(1920, int(y1))
        return img[y0:y1, x0:x1].reshape(-1, 3).mean(axis=0) if x1 > x0 and y1 > y0 else np.zeros(3)

    magenta = lambda img: int(((img[..., 0] == 255) & (img[..., 1] == 0) & (img[..., 2] == 255)).sum())  # noqa: E731

    # 1 · the sunset: the blend moves, the frame darkens and cools, the lamps come up
    a, pa = frame(S[0] + 0.5, "1-sunset-a")
    b, pb = frame(S[1] - 0.25, "1-sunset-b")
    la, lb = pa["world"]["light"], pb["world"]["light"]
    h.check(la["track"] and la["from"] == "golden" and la["k"] < 0.2, f"the sunset opens golden: {la['from']} → {la['to']} k {la['k']}")
    h.check(lb["to"] == "night" and lb["k"] > 0.8, f"and ends in the night: {lb['from']} → {lb['to']} k {lb['k']}")
    h.check(lb["keyI"] < la["keyI"] * 0.6, f"the key falls: {la['keyI']} → {lb['keyI']}")
    down = at(0, "@down")
    tw = series(0, [round(down, 2)])[0]["world"]["light"]
    h.check(((tw["to"] == "twilight" and tw["k"] > 0.95) or (tw["from"] == "twilight" and tw["k"] < 0.05)) and tw["sun"][1] < la["sun"][1] - 8, f"the sun is down by '@down' (twilight; the night's key is the moon): {la['sun'][1]}° → {tw['sun'][1]}°")
    ya, yb = a[:1300].mean(), b[:1300].mean()
    h.check(yb < ya * 0.85, f"the frame gets darker: {ya:.1f} → {yb:.1f}")
    wa, wb = a[..., 0].mean() - a[..., 2].mean(), b[..., 0].mean() - b[..., 2].mean()
    h.check(wb < wa, f"and less warm (red − blue): {wa:+.1f} → {wb:+.1f}")
    pr0, pr1 = pa["world"]["practical"], pb["world"]["practical"]
    h.check(pr0 and pr0["mode"] == "rig" and pr1["level"] > pr0["level"] + 0.3, f"the street's lamps come up with the dark: {pr0 and pr0['level']} → {pr1 and pr1['level']}")
    h.check(magenta(a) == 0 and magenta(b) == 0, "no NaN in the sunset")

    # 2 · the rain starts on its word
    rain = at(1, "@rain")
    _, p0 = frame(S[1] + max(0.3, rain - 0.4), "2-rain-a")
    c1, p1 = frame(S[1] + min(rain + 3.0, S[2] - S[1] - 0.2), "2-rain-b")
    w0, w1 = p0["world"]["weather"], p1["world"]["weather"]
    h.check(w0["rain"] == 0 and w1["rain"] > 0.8, f"no rain before '@rain', full rain after its ramp: {w0['rain']} → {w1['rain']}")
    h.check(w1["wet"] > w0["wet"] and p1["set"]["mirror"] > p0["set"]["mirror"] + 0.05, f"the street gets wet: wet {w0['wet']} → {w1['wet']}, mirror {p0['set']['mirror']} → {p1['set']['mirror']}")
    ser = series(1, [round(rain + k * 0.25, 2) for k in range(12)])
    lv = [q["world"]["weather"]["rain"] for q in ser]
    h.check(all(lv[k + 1] >= lv[k] for k in range(len(lv) - 1)) and lv[0] < 0.2 < lv[4], f"the rain builds up: {[round(v, 2) for v in lv]}")

    # 3 · the lamp on its word
    lamp = at(2, "@lamp")
    d0, q0 = frame(S[2] + lamp - 0.3, "3-lamp-a")
    d1, q1 = frame(S[2] + lamp + 0.8, "3-lamp-b")
    h.check(q0["world"]["practical"]["level"] < 0.05 and q1["world"]["practical"]["level"] > 0.95, f"the lamp is off before '@lamp' and on after: {q0['world']['practical']['level']} → {q1['world']['practical']['level']}")
    box = q1["subjects"][0]["box"]
    r0, r1 = region(d0, box["x"], box["y"], box["x"] + box["w"], box["y"] + box["h"]).mean(), region(d1, box["x"], box["y"], box["x"] + box["w"], box["y"] + box["h"]).mean()
    h.check(r1 > r0 * 1.08, f"and lights the woman: {r0:.1f} → {r1:.1f}")
    ser = series(2, [round(lamp + k * 0.02, 3) for k in range(30)])
    strike = [q["world"]["practical"]["level"] for q in ser]
    h.check(sum(abs(strike[k + 1] - strike[k]) > 0.3 for k in range(len(strike) - 1)) >= 2, f"it strikes with a flicker: {[round(v, 2) for v in strike[:16]]}")

    # 4 · the phone's screen lights the face from below
    ph = at(3, "@phone")
    e0, s0 = frame(S[3] + ph - 0.3, "4-screen-a")
    e1, s1 = frame(S[3] + ph + 0.8, "4-screen-b")
    h.check(s0["world"]["screen"]["level"] == 0 and s1["world"]["screen"]["level"] > 0.8, f"the screen wakes on '@phone': {s0['world']['screen']['level']} → {s1['world']['screen']['level']}")
    eyes = s1["subjects"][0]["eyes"]
    h.check(len(eyes) == 2, "the man's face is in the frame")
    if eyes:
        ex, ey = sum(e["x"] for e in eyes) / len(eyes), sum(e["y"] for e in eyes) / len(eyes)
        span = max(40.0, abs(eyes[0]["x"] - eyes[-1]["x"]) * 1.6)
        f0, f1 = region(e0, ex - span, ey, ex + span, ey + span * 1.6), region(e1, ex - span, ey, ex + span, ey + span * 1.6)
        h.check(f1.mean() > f0.mean() * 1.1, f"the lower face brightens: {f0.mean():.1f} → {f1.mean():.1f}")
        h.check((f1[2] - f0[2]) > (f1[0] - f0[0]), f"in the screen's cool light (blue gains more than red): Δ{f1 - f0}")

    # 5 · the glass of water refracts and is a number everywhere
    g, pg = frame(S[4] + 1.5, "5-glass")
    h.check(pg["world"]["glass"] >= 2, f"a glass and its water, both transmissive: {pg['world']['glass']}")
    h.check(magenta(g) == 0 and g.std() > 8, f"the glass frame is lit and finite: std {g.std():.1f}")

    # 6 · breath in the cold, and the dog watches the speaker
    ts = [round(0.5 + k * 0.2, 2) for k in range(int((S[6] - S[5] - 0.8) / 0.2))]
    ser = series(5, ts)
    man = [q["subjects"][0] for q in ser]
    dog = [q["subjects"][1] for q in ser]
    h.check(ser[0]["world"]["cold"] == 1 and ser[0]["world"]["vapour"] == 2, f"cold: true gives the man and the dog their breath: {ser[0]['world']['vapour']}")
    flows = [m["vapour"]["flow"] for m in man if m["vapour"]]
    h.check(max(flows) > 0.3 and sum(m["vapour"]["puffs"] > 0 for m in man) > len(man) // 2, f"the man breathes out puffs: flow up to {max(flows):.2f}")
    mb, mm = man[5]["box"], man[5]["vapour"]["mouth"]
    h.check(mb["x"] <= mm[0] <= mb["x"] + mb["w"] and mb["y"] <= mm[1] <= mb["y"] + mb["h"] * 0.3, f"from his mouth: {mm} in his box's top {mb}")
    dw = [d["watch"] for d in dog]
    h.check(all(w and w["subject"] == 0 for w in dw), "the dog watches subject 0, the speaker")
    if all(dw):
        tw = [w["toward"][0] for w in dw if w["toward"]]
        h.check(tw and all(v < -0.15 for v in tw), f"toward the man at its left: {tw[:3]}")
        looks = [w["look"] for w in dw]
        h.check(max(looks) == 1 and min(looks) < 0.2, f"looks away now and then: look {min(looks):.2f}…{max(looks):.2f}")
        h.check(max(max(w["ears"]) for w in dw) > 0.5, "an ear flicks on a stressed word")
    img, pv = frame(S[5] + 2.0, "6-cold")
    h.check(magenta(img) == 0, "no NaN in the cold")
