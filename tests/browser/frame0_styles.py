"""Frame 0 is a picture in EVERY 2D style: tests/frame0.scene.js rebuilt in each one. With `transition: { intro: false }`
the first frame of the file must be the composed scene whatever the style's own transition is (scan, pixels, dots,
blinds, diamonds, tear, retro's halftone screen…), with the title, the actor and the block on it — complete, not on
their way in. Slow only because it is seventeen builds: `reely selftest --slow frame0`."""
import importlib.util
from pathlib import Path

SLOW = True
GPU = {"realistic", "three3d", "space"}  # seconds per frame on a CPU; tests/browser/frame0.py's maths is style-independent


def run(h):
    spec = importlib.util.spec_from_file_location("frame0_helpers", Path(__file__).with_name("frame0.py"))
    f0 = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(f0)
    shots = []
    for style in [s for s in h.builder.style_names() if s not in GPU]:
        p = h.open("tests/frame0.scene.js", style=style)
        p.eval(f0.PAGE)
        kind = p.eval("(Object.assign({ type: 'dissolve' }, player.scenes[0].style.transition)).type")
        L = p.layout(0.0)["items"]
        title, fig, lab = f0.kinds(L, "title"), f0.kinds(L, "figure", "figure"), f0.texts(L).get("on the poster")
        if h.check(title and fig and lab and lab.get("settled"), f"{style}, t = 0: title, figure and its settled label reported — {[(i['kind'], i.get('text'), i.get('settled')) for i in L]}"):
            boxes = [f0.box_of(title[0]), f0.box_of(fig[0]), f0.box_of(lab)]
            on, late = f0.shown(p, 0, boxes), f0.shown(p, 0, boxes, 2.4)
            for what, least, a, b in zip(("the title", "the figure", "the figure's label"), (0.05, 0.05, 0.03), on, late):
                h.check(a > least, f"{style}, t = 0: {what} is not on the frame — {a:.3f} of its box is drawn")
                # complete, not on its way in: as much of it as 2.4 s later (the same instant with and without the content, so a moving background cancels out)
                h.check(a > 0.9 * b, f"{style}, t = 0: {what} is still arriving — {a:.3f} of its box is drawn, {b:.3f} at 2.4 s")
        if not p.eval("!!player.scenes[0].style.character.inStage"):
            h.check(f0.kinds(L, "actor"), f"{style}, t = 0: no actor standing in place (actor: {{ enter: 0 }})")
        # the style's own transition, with the intro switched off, leaves frame 0 exactly as a scene with no cut at all…
        first, later = p.hash(0.0), p.hash(0.3)
        p.eval("() => { player.scenes[0].def.transition = { duration: 0, intro: false }; }")
        h.equal(p.hash(0.0), first, f"{style}: frame 0 with intro: false under its “{kind}” transition vs the scene drawn with no transition")
        # …and without `intro: false` the video opens inside that wipe (0.3 s in: see `opening` in frame0.py for why not frame 0)
        p.eval("() => { player.scenes[0].def.transition = {}; }")
        h.check(p.hash(0.3) != later, f"{style}: without intro: false, 0.3 s into the video should be inside the “{kind}” opening")
        p.eval("() => { player.scenes[0].def.transition = { intro: false }; }")
        shots.append(p.image(0.0))
        p.close()
    if shots:
        from PIL import Image
        w, hh = 270, 480
        sheet = Image.new("RGB", (w * len(shots), hh), "#111")
        for i, im in enumerate(shots):
            sheet.paste(im.resize((w, hh), Image.LANCZOS), (i * w, 0))
        sheet.save(h.out("frame0-every-style.png"))
