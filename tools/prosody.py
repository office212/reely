"""
prosody.py — the directions to the voice that a `say` may carry. They are never spoken, never shown and never counted:
a word anchor, a caption and the manifest's `words` see only the words.

    say: 'Ice is just *solid water*. [pause 0.5] So why does it… float? [slow] Because it is lighter. [/slow]'

    [pause]  [pause 0.6]  [0.6s]     a silence there (0.4 s unless it says; 0.05–3 s)
    [slow] … [/slow]                 those words slower (× 1.18 in length)     [fast] … [/fast]   quicker (× 0.88)
    [soft] … [/soft]                 quieter (−4 dB)                            [loud] … [/loud]   louder (+2.5 dB)
    [/]                              closes the direction opened last
    …  (or ...) after a word         a long pause, the thought left hanging
    *word*  *two words*              emphasis: the voice leans on it (a little longer, louder, higher), as the type does

Anything else in square brackets fails with the spellings that work. `words(text)` is the script's words as written
(stars and punctuation kept) — for a text without directions exactly `text.split()`, so an old script reads as ever.
modules/voice.js reads the same grammar in the page (the build's checks, a dialogue's parts). Pure, no dependencies.
"""
import difflib
import re

MARK = re.compile(r"\[([^\[\]]*)\]")
PAUSE = 0.4  # [pause] without a length
PAUSE_RANGE = (0.05, 3.0)
SPANS = {"slow": ("rate", 1.18), "fast": ("rate", 0.88), "soft": ("level", -4.0), "loud": ("level", 2.5)}
NAMES = ["pause"] + sorted(SPANS)
DOTS = re.compile(r"(?:…|\.\.\.)[\"')\]*]*$")
END = re.compile(r"[.!?…][\"')\]*]*$")
QUESTION = re.compile(r"\?[\"')\]*]*$")


class ProsodyError(ValueError):
    pass


def has_marks(text):
    return "[" in str(text or "")


def _mark(body):
    """One direction's inside → ('pause', seconds) | ('open', name) | ('close', name or None)."""
    b = " ".join(body.lower().split())
    m = re.fullmatch(r"(?:pause ?)?(\d+(?:\.\d+)?|\.\d+) ?s?", b)
    if b == "pause" or (m and (b.startswith("pause") or b.endswith("s"))):
        sec = float(m.group(1)) if m else PAUSE
        if not PAUSE_RANGE[0] <= sec <= PAUSE_RANGE[1]:
            raise ProsodyError(f"[{body}]: a pause lasts {PAUSE_RANGE[0]:g}–{PAUSE_RANGE[1]:g} s")
        return ("pause", sec)
    if b in SPANS:
        return ("open", b)
    if b == "/" or (b.startswith("/") and b[1:].strip() in SPANS):
        return ("close", b[1:].strip() or None)
    near = difflib.get_close_matches(b.lstrip("/").split(" ")[0], NAMES, 1, 0.5)
    raise ProsodyError(f"[{body}]: not a direction to the voice" + (f" — did you mean [{near[0]}]?" if near else "")
                       + " — [pause 0.4] · [slow]…[/slow] · [fast]…[/fast] · [soft]…[/soft] · [loud]…[/loud]"
                       + " (square brackets are never spoken: write (…) for words on screen)")


def parse(text):
    """
    A `say` → { tokens: [{ w, em, rate, level, pause, dots, end, question }], lead } — `w` the word as written, `em` inside
    stars, `rate` its length factor, `level` dB, `pause` the seconds a [pause] asks for after it (None: none), `dots`
    it ends in an ellipsis, `end` it ends a sentence; `lead`: a [pause] before the first word. Raises ProsodyError.
    """
    text = str(text or "")
    tokens, lead, stack, em, pos = [], 0.0, [], False, 0

    def take(chunk):
        nonlocal em
        for w in chunk.split():
            if w.startswith("*"):
                em = True
            on = em
            if em and re.search(r"\*[^\w*]*$", w[1:] if w.startswith("*") else w):
                em = False
            rate = level = None
            for name in stack:
                kind, v = SPANS[name]
                if kind == "rate":
                    rate = v
                else:
                    level = v
            tokens.append({"w": w, "em": bool(on), "rate": rate or 1.0, "level": level or 0.0, "pause": None,
                           "dots": bool(DOTS.search(w)), "end": bool(END.search(w)), "question": bool(QUESTION.search(w))})

    for m in MARK.finditer(text):
        take(text[pos:m.start()])
        pos = m.end()
        kind, v = _mark(m.group(1))
        if kind == "pause":
            if tokens:
                tokens[-1]["pause"] = (tokens[-1]["pause"] or 0.0) + v
            else:
                lead += v
        elif kind == "open":
            stack.append(v)
        else:
            if not stack or (v and v not in stack):
                raise ProsodyError(f"[{m.group(1)}] closes a direction that is not open" + (f" (open: [{stack[-1]}])" if stack else ""))
            if v:
                stack.remove(v)
            else:
                stack.pop()
    take(text[pos:])
    if "[" in MARK.sub("", text) or "]" in MARK.sub("", text):
        raise ProsodyError("a square bracket without its partner — directions to the voice are written [pause 0.4], [slow] … [/slow]")
    if stack:
        raise ProsodyError(f"[{stack[-1]}] is never closed — end it with [/{stack[-1]}]")
    return {"tokens": tokens, "lead": lead}


def words(text):
    """The words of a `say` as written — what the manifest times, the captions show and the anchors hear."""
    text = str(text or "")
    return MARK.sub(" ", text).split() if "[" in text else text.split()


def strip(text):
    """The `say` without its directions (stars kept)."""
    return " ".join(words(text))


def problems(text):
    """[] or the one line that says what is wrong with a say's directions."""
    try:
        parse(text)
        return []
    except ProsodyError as e:
        return [str(e)]
