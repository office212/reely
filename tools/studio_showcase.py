#!/usr/bin/env python3
"""
studio_showcase.py — the second showcase (PROGRAM.md ★★), made in `reely studio` by its own page: no scene file
written by hand. A studio is started on videos/, a browser drives its page the way a person would — the topic typed,
the director's concepts, one picked, the whole video's form, every scene card (title, what the narrator says, the
background, the realistic shot in words, the block and its fields), Save — and then the page's own buttons: Narrate
(the Kokoro voice), Preview a frame of every card, Check, Judge, Perfect, Render, Encode. Each job is the command line
the studio runs (tools/studio.py job_argv); its log is printed here as it runs.

    python3 tools/studio_showcase.py                          create + edit + narrate (the file and its voice)
    python3 tools/studio_showcase.py --steps edit,narrate     again on the existing file (the cards set anew, saved)
    python3 tools/studio_showcase.py --steps frames,check     a frame per card, the layout check
    python3 tools/studio_showcase.py --steps judge            the score (renders the proxy)
    python3 tools/studio_showcase.py --steps perfect          Perfect until the score is 95 (the mix lanes from the cards' tension)
    python3 tools/studio_showcase.py --steps render --draft   the master, draft quality (a rehearsal); without --draft: full
    python3 tools/studio_showcase.py --steps encode           the WhatsApp delivery file
    --fresh   delete videos/rain.* first (the create step refuses an existing file)

The whole run, as the showcase was made: --fresh --steps create,edit,narrate,frames,check,perfect,render,encode.
The video: "Why does rain smell so good?" — videos/rain.scene.js, its narration manifest and audio. Run heavy steps
under `flock /tmp/reely-heavy.lock` on a shared machine. Exit codes: 0 · 1 a step failed · 2 cannot start.
"""
import argparse
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

NAME = "rain"
TOPIC = "Why does rain smell so good?"
PICK = 1  # the director's first concept: a transformation, calm music (it fits rain), the rise-break-release arc

# the whole video's form (index.html #video-form)
VIDEO = {"v-title": "Why Does Rain Smell So Good?", "v-style": "realistic", "v-mood": "calm", "v-tempo": "83", "v-key": "F",
         "v-arp": "on", "v-sub": "on", "v-deliver": "whatsapp", "v-form": "on", "v-follow": "on", "v-foley": "on",
         "v-tension": "rise-break-release", "v-lanes": ""}  # no lanes: Perfect writes them from the curve the cards shape

# the cards, one per scene: what a person types and picks in each one
CARDS = [
    {"bg": "warm", "tension": 0.5, "title": "Why does rain *smell* so good?",
     "say": "You know that smell when the first rain hits a dry street after weeks of sun?",
     "shot": "woman with her hair in a bun talking to camera on the street, portrait light, warm, 3/4 view, headshot, push-in",
     "block": None},
    {"bg": "warm", "tension": 0.4, "title": "It has a *name*",
     "say": "It even has a name. Scientists call it petrichor, from the Greek words for stone and ichor, the golden blood that flowed in the veins of the gods.",
     "shot": "woman with her hair in a bun, talking, on the street, portrait light, warm, 3/4 view, headshot, push-in",
     "block": None},
    {"bg": "day", "tension": 0.2, "title": "Made in the *soil*",
     "say": "Most of that smell is geosmin, a molecule made by tiny bacteria that live in the soil and wait out the dry weather.",
     "shot": "on rock at golden hour, dust, drift, wide",
     "block": {"type": "figure", "object": "molecule", "label": "geosmin", "note": "made by soil bacteria", "badge": "", "at": ""}},
    {"bg": "cool", "tension": 0.3, "title": "A drop hits *dust*",
     "say": "When a raindrop lands on dry, dusty ground, it traps tiny bubbles of air underneath it. The bubbles rise through the drop and burst at the top, like the fizz in a glass.",
     "shot": "on sand, overcast, mist, push-in, wide",
     "block": {"type": "zoom", "object": "drop", "detail.object": "molecule", "label": "bubbles of scent", "sourceLabel": "one raindrop", "at": ""}},
    {"bg": "cool", "tension": 0.9, "title": "Then the *rain*!",
     "say": "Each burst throws a puff of geosmin into the air, and the wind carries it straight to your nose.",
     "shot": "woman with her hair in a bun talking to camera on the street, portrait light, cold, 3/4 view, rain starts at @burst, close, handheld",
     "block": {"type": "pin", "text": "your nose", "note": "a geosmin detector", "to": "face", "at": "@straight", "when": "land"}},
    {"bg": "night", "tension": 0.6, "title": "Your nose is *sharp*",
     "say": "And your nose is a superb detector. You can smell geosmin at about five parts per trillion. That is one drop in four swimming pools.",
     "shot": "on the street at golden hour, turning to twilight at @detector, rain falling, static, wide",
     "block": {"type": "counter", "to": "5", "from": "", "prefix": "", "suffix": "", "unit": "parts per trillion", "label": "enough to smell it", "object": "", "at": ""}},
    {"bg": "night", "tension": 0.75, "title": "Soft rain *wins*",
     "say": "Here is the twist. A gentle drizzle makes far more of these bubbles than a heavy storm does, which is why a soft, light rain often smells the strongest of all.",
     "shot": "on water, storm, rain falling, mist, handheld, wide",
     "block": {"type": "comparison", "left.object": "drop", "left.label": "gentle drizzle", "left.note": "many bubbles",
               "right.object": "cloud", "right.label": "heavy storm", "right.note": "few bubbles", "vs": "vs", "highlight": "left", "at": ""}},
    {"bg": "soft", "tension": 0.3, "title": "Why we *love* it",
     "say": "Some scientists think we love it because, for our ancestors, rain meant water, food and life.",
     "shot": "woman with her hair in a bun sitting on the sofa, talking to camera, living room, rembrandt light, warm, 3/4 view, medium, static",
     "block": None},
    {"bg": "night", "tension": 0.2, "title": "",
     "say": "So next time the sky turns grey, open a window and take one slow, deep breath.",
     "shot": "woman with her hair in a bun with a cup of coffee, talking to camera, living room, rembrandt light, the lamp switches on at @window, 3/4 view, medium, static",
     "block": None},
    {"bg": "night", "tension": 0.15, "title": "The earth *waking up*",
     "say": "That smell is the earth waking up after the dry days, and now you know exactly what you are breathing in.",
     "shot": "woman with her hair in a bun talking to camera on the street, rembrandt light, cold, breath vapour, the street lamps switch on at @waking, 3/4 view, close, static",
     "block": None},
]


def log(msg):
    print(msg, flush=True)


class Run:
    def __init__(self, page, studio, args):
        self.page, self.studio, self.args = page, studio, args

    # ── the page ──
    def status(self):
        return self.page.inner_text("#status")

    def save(self):
        p = self.page
        p.keyboard.press("Control+s")
        p.wait_for_function("() => /Saved|Nothing to save|does not build|Problem/.test(document.getElementById('status').textContent)", timeout=600_000)
        probs = [ln for ln in p.inner_text("#problems").splitlines() if ln.strip()]
        log(f"  save: {self.status().strip()}")
        if probs and not probs[0].startswith("None"):
            stale = [ln for ln in probs if "narration text changed since the manifest" in ln]
            if len(stale) == len(probs):  # a say edited after the voice was recorded: Narrate is the next step
                log(f"  ({len(stale)} scene(s) say something new: Narrate records them)")
                return
            raise SystemExit("✗ the video does not build:\n" + "\n".join(probs))

    def job(self, button, what):
        """Press a job button of the side panel and follow the job the studio runs to its end."""
        p, jobs = self.page, self.studio.jobs
        n0 = jobs.n
        p.click(button)
        t0 = time.time()
        while jobs.n == n0:
            if time.time() - t0 > 600:
                raise SystemExit(f"✗ {what}: the studio started no job ({self.status()})")
            p.wait_for_timeout(200)
        j = jobs.jobs[f"j{jobs.n}"]
        log(f"  $ reely {' '.join(j.argv[3:])}")
        seen = 0
        while True:
            v = jobs.wait(j.id, seen, timeout=10)
            for ln in v["lines"]:
                log("    " + ln)
            seen = v["next"]
            if v["status"] not in ("queued", "running", "cancelling"):
                break
        p.wait_for_function(f"() => /{re.escape(j.label)} (finished|failed|was cancelled)/.test(document.getElementById('status').textContent)", timeout=120_000)
        log(f"  {what}: {self.status().strip()}")
        return v["status"] == "ok", v

    # ── steps ──
    def create(self):
        p = self.page
        scene = ROOT / "videos" / f"{NAME}.scene.js"
        if scene.exists():
            raise SystemExit(f"✗ {scene.name} exists — run with --fresh to start again, or skip the create step")
        p.fill("#topic", TOPIC)
        p.keyboard.press("Enter")
        p.wait_for_selector("#concepts input[type=radio]", timeout=120_000)
        for k, c in enumerate(p.eval_on_selector_all("#concepts .concept, #concepts li", "es => es.map(e => e.innerText.split('\\n')[0])")[:3]):
            log(f"  concept {k + 1}: {c}")
        p.check(f"#concepts input[type=radio][value='{PICK}']")
        p.fill("#video-name", NAME)
        p.click("#create")
        p.wait_for_selector("#scenes .card", timeout=300_000)
        log(f"  created {scene.relative_to(ROOT)} from concept {PICK}: {self.status().strip()}")

    def open(self):
        p = self.page
        if p.is_visible("#editor") and p.input_value("#open-video") == NAME:
            return
        p.select_option("#open-video", NAME)
        p.wait_for_function(f"() => document.getElementById('editor-h').textContent && !document.getElementById('editor').hidden", timeout=120_000)
        p.wait_for_selector("#s1-say", timeout=60_000)

    def edit(self):
        p = self.page
        self.open()
        # the whole video first: the look decides which fields a card has (a realistic shot)
        for k, v in VIDEO.items():
            if p.eval_on_selector(f"#{k}", "e => e.disabled && e.value === " + repr(v).replace("'", '"')):
                continue  # already so, and nothing else to choose (no mix lanes to take out)
            if p.eval_on_selector(f"#{k}", "e => e.tagName") == "SELECT":
                p.select_option(f"#{k}", v)
            else:
                p.fill(f"#{k}", v)
        self.save()
        # as many cards as scenes
        p.on("dialog", lambda d: d.accept())
        while p.locator("#scenes > li").count() > len(CARDS):
            n = p.locator("#scenes > li").count()
            p.click(f"button[aria-label='Remove scene {n}']")
        while p.locator("#scenes > li").count() < len(CARDS):
            p.click("#add-scene")
        for i, c in enumerate(CARDS):
            self.card(i + 1, c)
        self.save()

    def card(self, n, c):
        p, s = self.page, f"#s{n}"
        p.fill(f"{s}-title", c["title"])
        p.fill(f"{s}-say", c["say"])
        p.select_option(f"{s}-bg", c["bg"])
        p.fill(f"{s}-tension", str(c.get("tension", "")))
        p.fill(f"{s}-shot", c.get("shot", ""))
        b = c.get("block")
        p.select_option(f"{s}-block", "")  # nothing, then the block anew: it starts from the catalog's example
        if b:
            p.select_option(f"{s}-block", b["type"])
            for k, v in b.items():
                if k == "type":
                    continue
                sel = f"{s}-b-{re.sub(r'[^A-Za-z0-9_]', '-', k)}"
                if p.eval_on_selector(sel, "e => e.tagName") == "SELECT":
                    p.select_option(sel, v)
                else:
                    p.fill(sel, "\n".join(v) if isinstance(v, list) else str(v))
        log(f"  card {n}: {c['title']}")

    def narrate(self):
        self.open()
        self.page.select_option("#o-engine", "kokoro")
        ok, _ = self.job("#run-narrate", "narrate")
        return ok

    def frames(self):
        self.open()
        ok = True
        for n in range(1, len(CARDS) + 1):
            good, _ = self.job(f"#s{n}-frame", f"frame of scene {n}")
            ok = ok and good
        return ok

    def simple(self, kind):
        self.open()
        ok, _ = self.job(f"#run-{kind}", kind)
        return ok

    def perfect(self):
        self.open()
        self.page.select_option("#o-score", "95")  # past the bar: the showcase aims for 95
        ok, _ = self.job("#run-perfect", "perfect")
        return ok

    def render(self):
        self.open()
        p = self.page
        p.set_checked("#o-proxy", False)
        p.set_checked("#o-draft", bool(self.args.draft))
        ok, _ = self.job("#run-render", "render")
        return ok

    def encode(self):
        self.open()
        self.page.select_option("#o-to", "whatsapp")
        ok, _ = self.job("#run-encode", "encode")
        return ok


STEPS = ["create", "edit", "narrate", "frames", "check", "judge", "perfect", "render", "encode"]


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0], formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--steps", default="create,edit,narrate", help=f"comma-separated, in this order: {', '.join(STEPS)}")
    ap.add_argument("--draft", action="store_true", help="render: draft quality (a rehearsal)")
    ap.add_argument("--fresh", action="store_true", help=f"delete videos/{NAME}.* before the create step")
    a = ap.parse_args(argv)
    steps = [s.strip() for s in a.steps.split(",") if s.strip()]
    bad = [s for s in steps if s not in STEPS]
    if bad:
        print(f"studio_showcase: unknown step(s) {bad} — {', '.join(STEPS)}", file=sys.stderr)
        return 2
    if a.fresh:
        for f in (ROOT / "videos").glob(f"{NAME}.*"):
            f.unlink()
    import record
    from playwright.sync_api import sync_playwright
    from tools import studio as ST
    studio = ST.Studio()
    server, url = ST.serve(studio, "127.0.0.1", 0)
    log(f"studio at {url}")
    failed = []
    with sync_playwright() as pw:
        browser = record.launch(pw)
        page = browser.new_page(viewport={"width": 1280, "height": 900})
        page.on("pageerror", lambda e: log(f"  ! page error: {e}"))
        page.goto(url)
        page.wait_for_selector('body[data-ready="1"]', timeout=120_000)
        run = Run(page, studio, a)
        for s in [x for x in STEPS if x in steps]:
            log(f"── {s}")
            fn = getattr(run, s, None)
            ok = fn() if fn else run.simple(s)
            if ok is False:
                failed.append(s)
                if s not in ("check", "judge", "perfect"):
                    break
        browser.close()
    server.shutdown()
    if failed:
        log(f"✗ failed: {', '.join(failed)}")
        return 1
    log("✓ done")
    return 0


if __name__ == "__main__":
    sys.exit(main())
