"""
The extension backbone on real pixels (tests/extend_hooks.scene.js): every built hook paints a square of one pure colour,
and the order of the layers is read off the frame — under below the blocks, over above them and below decorate and the
title, hud above the title, post below the texture and the captions, top above the captions and below the outro fade,
the frame hooks nested by order around all of it. A world hook moves the content and not the background; a transition
hook turns a cut into a hard cut; Reel.marks looks at a scene without touching the frame. Hooks that do nothing paint
exactly the frames of a video without them; what a world or frame hook leaves unpainted is the page colour, whichever
frame was drawn before; and a hook that breaks the rules (or calls Reel.extend mid-frame) stops the video with its own name.
"""
import re

C = {"under": (255, 0, 255), "over": (0, 255, 255), "decorate": (128, 0, 255), "hud": (255, 255, 0), "post": (255, 128, 0), "top": (0, 255, 0),
     "outer": (255, 0, 0), "inner": (0, 0, 255), "disc": (0x2A, 0x6F, 0x97)}

# a region of the frame as drawn (texture off) against scene `scene` rendered on its own at `local`, hooks on or off:
# the share of equal bytes
REGION_JS = """([t, scene, local, hooks, x, y, w, h]) => {
  Reel.texture.force('off'); window.seek(t);
  const main = document.getElementById('rl-stage').getContext('2d').getImageData(x, y, w, h).data;
  const b = Reel.internals.buffer('test', true);
  Reel.qa.mute = true; Reel.internals.renderScene(b, scene, local, { hooks }); Reel.qa.mute = false;
  const aside = b.getImageData(x, y, w, h).data;
  Reel.texture.force(null);
  let same = 0; for (let k = 0; k < main.length; k++) if (main[k] === aside[k]) same++;
  return same / main.length; }"""

# every hook, doing nothing: the extension path must paint exactly the classic one
INERT = """
Reel.extend({ id: 'inert', order: 5, boot() {}, scene() {}, transition() {}, frame(ctx, F, next) { next(); },
  world() { return false; }, under() {}, over() {}, hud() {}, post() {}, top() {}, validate() { return []; }, qa() { return []; } });
Reel.extend({ id: 'inert-world', order: 6, world(ctx, S, local, draw) { draw(); } });
"""


def run(h):
    def px(frame, x, y):
        return tuple(int(v) for v in frame[y, x, :3])

    def is_(frame, x, y, want, what, tol=2):
        got = px(frame, x, y)
        return h.check(max(abs(a - b) for a, b in zip(got, want)) <= tol, f"{what}: pixel ({x}, {y}) is {got}, expected {want}")

    def box(items, kind, text=None):
        for it in items:
            if it["kind"] == kind and (text is None or text in (it.get("text") or "")):
                return it
        return None

    def centre(it):
        return (it["x"] + it["w"] / 2, it["y"] + it["h"] / 2)

    p = h.open("tests/extend_hooks.scene.js")

    # ── boot and scene hooks ──
    b = p.eval("window.__extFixture.boot")
    h.equal(b["keys"], sorted(["DURATION", "DURS", "H", "SCENES", "STARTS", "W", "beats", "capture", "meta", "narration", "seed", "style", "video"]), "boot(env): the keys of env")
    h.equal((b["scenes"], b["duration"], b["style"], b["beats"], b["capture"], b["title"], b["narration"]), (3, 9, "flat", 3, True, "Extension Hooks", None), "boot(env): its values")
    h.equal(p.eval("player.scenes.map(S => S.fixture)"), ["scene 1 of 3", "scene 2 of 3", "scene 3 of 3"], "scene(S) ran once per scene, after all of them were made")
    reg = p.eval("Reel.ext.all().map(d => d.id + '@' + Reel.ext.source(d.id))")
    h.equal([r for r in reg if "@modules/" not in r], ["fixture-outer@extend_hooks.scene.js", "fixture@extend_hooks.scene.js", "fixture-inner@extend_hooks.scene.js"],
            "the registry knows the scene file registered them (record.py's cache reads this)")
    # the engine modules (modules/*.js, bundled into every build: the camera, tracks…) are registered too, each from its own file
    mods = sorted(p.eval("Array.from(new Set(Array.from(document.scripts, s => (/^\\/\\* (modules\\/[\\w.-]+\\.js) \\*\\//.exec(s.textContent) || [])[1]).filter(Boolean)))"))
    h.equal(sorted(r.split("@")[1] for r in reg if "@modules/" in r), mods, "every engine module in the page is registered from its own file")
    h.equal(len(mods), len(list((h.root / "modules").glob("*.js"))), f"…and every file in modules/ is in the page: {mods}")

    # ── scene 1: the world hook declines; every layer stacks in its place ──
    t1 = p.at("1:1.5")
    p.save(t1, h.out("scene1.png"))
    g = p.pixels(t1)  # with the texture pass (flat's vignette), for the layers around it
    p.eval("Reel.texture.force('off')")  # …and without it, so every square is its exact colour
    f = p.pixels(t1)
    p.eval("Reel.texture.force(null)")
    is_(f, 395, 695, C["under"], "under: visible outside the figure")
    is_(f, 540, 760, C["disc"], "the block above under")
    is_(f, 530, 830, C["over"], "over above the block")
    is_(f, 570, 850, C["decorate"], "decorate above over")
    strip = f[302:310, 250:830, :3].reshape(-1, 3)
    cyan = (abs(strip.astype(int) - C["over"]).max(axis=1) <= 2).mean()
    h.check(0.02 < cyan < 0.9, f"the title above over: the glyphs should cut through the cyan strip (cyan share {cyan:.2f}; 1.0 would be over on top)")
    is_(f, 205, 305, C["over"], "the cyan strip itself, left of the title")
    L = p.layout(t1)["items"]
    ti = box(L, "title")
    h.check(ti and ti["x"] < 525 and ti["x"] + ti["w"] > 555 and ti["y"] < 315 and ti["y"] + ti["h"] > 345, f"the hud square should sit inside the title's box {ti}")
    h.check((abs(f[315:345, 525:555, :3].astype(int) - C["hud"]).max() <= 2), "hud above the title: the yellow square is whole")
    cap = box(L, "caption")
    h.check(cap is not None, "the captions report their chip")
    if cap:
        inside = (int(cap["x"]) + 12, 1475)
        h.check(cap["x"] > 300 and 1430 < cap["y"] + cap["h"] < 1520, f"the caption chip should lie on the post band: {cap}")
        h.check(max(abs(a - b) for a, b in zip(px(f, *inside), C["post"])) > 40, f"post below the captions: inside the chip at {inside} the band is covered ({px(f, *inside)})")
    is_(f, 256, 1436, C["post"], "post: the band outside the chip (and its shadow)")
    is_(f, 540, 1475, C["top"], "top above the captions")
    is_(f, 45, 45, C["post"], "the post corner square, without the texture")
    corner = px(g, 45, 45)
    h.check(abs(corner[0] - 255) > 8, f"post below the texture: flat's vignette darkens the corner square ({corner})")
    is_(g, 1035, 45, C["top"], "top above the texture: the corner square stays pure")
    is_(f, 920, 720, C["outer"], "frame: the outer hook (order 1) paints last")
    is_(f, 893, 693, C["inner"], "frame: the inner hook's ring")
    h.check(box(L, "mark", "qa hook") is not None, "qa(F): the extra item is in the layout report")

    # ── the end: the frame hooks wrap the outro fade, top is under it ──
    last = p.duration - 1 / 24
    f = p.pixels(last)
    is_(f, 920, 720, C["outer"], "frame hooks above the outro fade (outer)")
    is_(f, 893, 693, C["inner"], "frame hooks above the outro fade (inner)")
    h.check(px(f, 1035, 45)[1] < 80, f"top below the outro fade: the corner square fades out ({px(f, 1035, 45)})")

    # ── transitions: a hard cut into scene 2, 0.6 s into scene 3 ──
    tr = p.eval("[1, 2].map(i => Reel.internals.transitionFor(i))")
    h.equal((tr[0]["type"], tr[0]["duration"]), ("cut", 0), "transition hook: the cut into scene 2")
    h.equal((tr[1]["type"], tr[1]["duration"]), (p.eval("(Reel.styles.flat.transition || {}).type || 'dissolve'"), 0.6), "transition hook: a new length, the type kept")
    # the score hears the hook too: no cut sound into the scene a transition hook cut hard, the style's own into scene 3
    cuts = p.eval("() => { const fx = (Reel.styles.flat.sfxPalette || {}).transition, s = Reel.audio.session; return [1, 2].map(i => s.events.filter(e => e.type === 'fx' && fx && e.fx === fx.fx && Math.abs(e.t - (s.starts[i] + 0.02)) < 1e-6).length); }")
    h.equal(cuts, [0, 1], "the sound of the cuts into scenes 2 and 3 (a transition hook made the first one hard: silent)")
    # a hard cut: 0.1 s into scene 2 the background is scene 2's alone (a dissolve would still show scene 1's day sky)
    same = p.eval(REGION_JS, [p.at("2:0.1"), 1, 0.1, True, 0, 1600, 1080, 100])
    h.check(same > 0.999, f"hard cut: the frame at 2:0.1 should be scene 2 alone (equal bytes {same:.4f})")

    # ── scene 2: the world hook moves the content (80, −40), not the background, not decorate, not the hud ──
    t2 = p.at("2:1.5")
    L2 = p.layout(t2)["items"]
    raw = p.eval("Reel.marks(1, { at: 1.5 })")
    for kind in ("figure", "title"):
        a, r = box(L2, kind), box(raw, kind)
        if h.check(a and r, f"scene 2: a {kind} in the layout and in Reel.marks"):
            d = (centre(a)[0] - centre(r)[0], centre(a)[1] - centre(r)[1])
            h.check(abs(d[0] - 80) < 0.5 and abs(d[1] + 40) < 0.5, f"scene 2: the world hook moves the {kind} by (80, −40) (title: {{ world: true }}) — moved by {d}")
    f = p.pixels(t2)
    p.save(t2, h.out("scene2.png"))
    is_(f, 475, 655, C["under"], "scene 2: under moves with the content")
    is_(f, 570, 850, C["decorate"], "scene 2: decorate stays screen-fixed")
    is_(f, 540, 330, C["hud"], "scene 2: hud stays screen-fixed")
    same = p.eval(REGION_JS, [t2, 1, 1.5, False, 0, 1600, 1080, 100])
    h.check(same > 0.999, f"scene 2: the background is where it is without the hooks (equal bytes {same:.4f})")
    moved = p.eval(REGION_JS, [t2, 1, 1.5, False, 380, 640, 400, 380])
    h.check(moved < 0.8, f"scene 2: …and the content is not (equal bytes around the figure {moved:.4f})")

    # ── scene 3: aimed with Reel.marks from inside the world hook; an anchor head from the extension ──
    fig = box(p.layout(p.at("3:2.0"))["items"], "figure")
    if h.check(fig is not None, "scene 3: the figure reports itself"):
        c = centre(fig)
        h.check(abs(c[0] - 540) < 0.5 and abs(c[1] - 760) < 0.5, f"scene 3: the world hook aims the figure at (540, 760) — it is at {c}")
    nested = p.eval("window.__extFixture.nested")
    h.check(0 in nested and max(nested) > 0, f"Reel.marks(…, {{ raw: false }}) from inside its own world hook: [] while in progress, the items after (seen {sorted(set(nested))})")
    h.equal(p.eval("Reel.timeOf(2, '@tick#3')"), 1, "the extension's anchor head")
    h.equal((box(p.layout(p.at("3:0.9"))["items"], "figure") is None, box(p.layout(p.at("3:1.2"))["items"], "figure") is not None), (True, True),
            "the block at '@tick#3' enters at 1 s")
    p.save(p.at("3:2.0"), h.out("scene3.png"))

    # ── Reel.marks touches nothing: the frame, the caller's QA collection, the scene's own time ──
    before = p.hash(t1)
    got = p.eval("""() => { const S = Reel.internals.scene(0), t = S.t; Reel.qa.on = true; Reel.qa.items = [];
      const m = Reel.marks(0, { at: 2.2 }), n = Reel.marks(1, { at: '@tick#2', raw: false }), mine = Reel.qa.items.length; Reel.qa.on = false;
      return { kinds: m.map(x => x.kind).sort(), frozen: Object.isFrozen(m) && Object.isFrozen(m[0]), mine, t: S.t === t, cached: Reel.marks(0, { at: 2.2 }) === m, n: n.length }; }""")
    h.equal(got["kinds"], ["block", "figure", "title"], "Reel.marks(0): the title, the block and its figure of scene 1")
    h.equal((got["frozen"], got["mine"], got["t"], got["cached"]), (True, 0, True, True), "Reel.marks: frozen, nothing in the caller's QA, the scene's time kept, cached")
    h.equal(p.hash(None), before, "Reel.marks: the visible frame is untouched")
    h.equal(p.hash(t1), before, "…and the frame drawn again is the same frame")
    same = p.eval("""t => { const a = player.layout(t).items.find(x => x.kind === 'title'), b = Reel.marks(0, { at: t }).find(x => x.kind === 'title');
      return [a.x, a.y, a.w, a.h].join() === [b.x, b.y, b.w, b.h].join(); }""", t1)
    h.check(same, "Reel.marks: a scene no hook moves reports where the layout QA sees it")

    # ── hooks that do nothing paint exactly the frames of a video without them ──
    smoke = (h.root / "tests" / "smoke.scene.js").read_text(encoding="utf-8")
    inert = h.scene(smoke.replace("(function () {", INERT + "(function () {", 1), "extend_inert")
    a, b = h.open("tests/smoke.scene.js"), h.open(inert)
    for t in (0.0, 0.3, 2.0, 4.45, 7.0, a.duration - 1 / 24):
        h.equal(b.hash(t), a.hash(t), f"inert hooks: the frame at {t:.2f} s")
    h.equal(b.layout(2.0)["items"], a.layout(2.0)["items"], "inert hooks: the layout report")

    # ── what a world hook or a frame hook leaves unpainted is the page colour, never the frame drawn before ──
    # (scene 1's frames end with a red band across the top, so a frame that kept anything of one would show it). One page
    # per kind of hook: each fill would hide the other's absence.
    RED = "Reel.extend({ id: 'red-band', top(ctx, F) { if (F.i === 0) { ctx.fillStyle = '#ff0000'; ctx.fillRect(0, 0, 1080, 200); } } });\n"
    holes = (("a world hook that shrinks scene 2: the corner it uncovers", "2:2.0", (20, 20),
              "Reel.extend({ id: 'shrink', world(ctx, S, local, draw) { if (S.i !== 1) return false; ctx.translate(540, 960); ctx.scale(0.5, 0.5); ctx.translate(-540, -960); draw(); } });\n"),
             ("a frame hook that moves scene 3 down: the strip it uncovers", "3:2.0", (540, 60),
              "Reel.extend({ id: 'drop', frame(ctx, F, next) { if (F.i === 2) ctx.translate(0, 160); next(); } });\n"))
    for n, (what, spec, (x, y), src) in enumerate(holes):
        q = h.open(h.scene(smoke.replace("(function () {", RED + src + "(function () {", 1), f"extend_holes{n}"))
        t, others = q.at(spec), [q.at(s) for s in ("1:2.0", "2:2.0", "3:2.0") if s != spec]
        first = (q.hash(others[0]), q.hash(t))[1]
        h.equal((q.hash(others[1]), q.hash(t))[1], first, f"{what}: the frame is the same whichever frame was drawn before it")
        q.eval("Reel.texture.force('off')")
        q.hash(q.at("1:2.0"))
        is_(q.pixels(t), x, y, (0x10, 0x13, 0x1F), f"{what} is //@bg, right after a frame with a red band there")
        q.eval("Reel.texture.force(null)")

    # ── a hook that breaks the rules stops the video and names itself ──
    def boot_error(src, name):
        try:
            h.open(h.scene(smoke.replace("(function () {", src + "(function () {", 1), name))
        except RuntimeError as e:
            return str(e)
        return ""

    msg = boot_error("Reel.extend({ id: 'lazy', frame(ctx, F, next) {} });", "extend_lazy")
    h.check("extension 'lazy' (frame, 0.000 s): frame(ctx, F, next) must call next() exactly once — it called it 0 times" in msg, f"a frame hook that skips next(): {msg[:300]}")
    msg = boot_error("Reel.extend({ id: 'twice', frame(ctx, F, next) { next(); next(); } });", "extend_twice")
    h.check("it called it 2 times" in msg, f"a frame hook that calls next() twice: {msg[:300]}")
    msg = boot_error("Reel.extend({ id: 'bad-boot', boot() { throw new Error('no grid'); } });", "extend_badboot")
    h.check("extension 'bad-boot' (boot): no grid" in msg, f"a boot hook that throws: {msg[:300]}")
    msg = boot_error("Reel.extend({ id: 'meddler', top() { Reel.extend({ id: 'late', post() {} }); } });", "extend_meddler")
    h.check("extension 'meddler' (top, 0.000 s): Reel.extend(\"late\") was called from inside a hook — the hook lists cannot change while they run" in msg,
            f"a hook that registers another extension mid-frame: {msg[:300]}")
    msg = boot_error("Reel.extend({ id: 'prim', under() { throw 'a plain string'; } });", "extend_prim")
    h.check("extension 'prim' (under, scene 1): a plain string" in msg, f"a hook that throws a string, not an Error: {msg[:300]}")
    q = h.open(h.scene(smoke.replace("(function () {", "Reel.extend({ id: 'boom', under(ctx, S) { if (S.i === 1) S.at('@nowhere'); } });\n(function () {", 1), "extend_boom"))
    try:
        q.hash(q.at("2:2.0"))
        err = ""
    except Exception as e:  # noqa: BLE001 - the page throws; Playwright wraps it
        err = str(e)
    h.check(re.search(r"extension 'boom' \(under, scene 2\): .*@nowhere", err), f"a hook that throws while drawing: {err[:300]}")
    h.check(any("extension 'boom'" in x for x in q.eval("player.errors")), "…and the error is on the page, in player.errors")
    q.errors.clear()  # expected: do not fail the test on the page error it was made to raise

    # ── build time: an extension's validate, its crash, a planned hook ──
    probs = h.problems(h.scene(smoke.replace("(function () {", "Reel.extend({ id: 'picky', validate: v => v.scenes.map((s, i) => `scene ${i + 1}: picky wants a shot`) });\n(function () {", 1), "extend_picky"))
    h.check("scene 2: picky wants a shot" in probs, f"validate's lines are build problems: {probs}")
    probs = h.problems(h.scene(smoke.replace("(function () {", "Reel.extend({ id: 'crashy', validate: v => v.nope.length });\n(function () {", 1), "extend_crashy"))
    h.check(len(probs) == 1 and probs[0].startswith("extension 'crashy' failed while checking the video:"), f"a validate that throws is one problem line: {probs}")
    probs = h.problems(h.scene(smoke.replace("(function () {", "Reel.extend({ id: 'warp', sceneTime: (S, l) => l * 2 });\n(function () {", 1), "extend_planned"))
    h.check(any("the hook 'sceneTime'" in x and "planned" in x for x in probs), f"a planned hook fails the build by name: {probs}")
