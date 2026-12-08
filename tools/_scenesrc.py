"""
_scenesrc.py — read and edit a scene file's `scenes: [ … ]` as source text (the live editor of `reely dev`).

A scene file is JavaScript, so it is never rewritten from a parsed tree: the editor finds the one value it changes — a
string, a number, a name — and replaces exactly those characters, or inserts one property where its neighbours sit.
Comments, quotes, indentation and every other byte stay as they were. When the edit cannot be placed without guessing
(no `scenes: [` array, two of them, a scene built by code, a value that is an expression, a key written twice), the
edit is refused with the reason, and the file is not touched.

    scenes(src)                       → [{index, editable, why, fields: [{id, label, kind, value, choices, editable, why}]}]
    set_field(src, index, id, value)  → the new source (raises SourceError with a one-line reason)

Field ids are dotted paths into the scene object (`bg`, `camera.move`, `shot.camera.angle`, `block.label`,
`block.steps.1.label`, `blocks.0.to`); `title` writes a title's text whether it is a string or `{ text, at }`.
Pure functions of the text, no browser, no Node: tests/unit/scenesrc_test.py.
"""
import json
import re


class SourceError(ValueError):
    """An edit that cannot be placed unambiguously; the message says why."""


# ══════════════════════════ lexer ═══════════════════════════════════════════
class Tok:
    __slots__ = ("kind", "start", "end", "text", "interp")

    def __init__(self, kind, start, end, text, interp=False):
        self.kind, self.start, self.end, self.text, self.interp = kind, start, end, text, interp

    def __repr__(self):
        return f"Tok({self.kind},{self.text!r})"


PUNCT3 = ("...", "===", "!==", "**=", "<<=", ">>=", ">>>")
PUNCT2 = ("=>", "==", "!=", "<=", ">=", "&&", "||", "??", "?.", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "**", "<<", ">>")
REGEX_AFTER_WORDS = {"return", "typeof", "case", "in", "of", "new", "delete", "void", "throw", "else", "do", "instanceof", "yield", "await"}
ID_START = re.compile(r"[A-Za-z_$À-￿]")
ID_CHARS = re.compile(r"[A-Za-z0-9_$À-￿]*")
NUMBER = re.compile(r"(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)n?")


def _skip_string(src, i):
    """src[i] is a quote: → the index after the closing quote."""
    q, n = src[i], len(src)
    i += 1
    while i < n:
        c = src[i]
        if c == "\\":
            i += 2
            continue
        if c == q:
            return i + 1
        if c == "\n":
            raise SourceError(f"an unterminated string at character {i}")
        i += 1
    raise SourceError("an unterminated string at the end of the file")


def _skip_template(src, i):
    """src[i] is a backtick: → (index after the closing backtick, whether it holds ${…})."""
    n, interp = len(src), False
    i += 1
    while i < n:
        c = src[i]
        if c == "\\":
            i += 2
            continue
        if c == "`":
            return i + 1, interp
        if c == "$" and i + 1 < n and src[i + 1] == "{":
            interp = True
            _, i = _lex(src, i + 2, until_brace=True)
            continue
        i += 1
    raise SourceError("an unterminated template string at the end of the file")


def _skip_regex(src, i):
    """src[i] is the '/' that opens a regular expression: → the index after its flags."""
    n, cls = len(src), False
    i += 1
    while i < n:
        c = src[i]
        if c == "\\":
            i += 2
            continue
        if c == "\n":
            raise SourceError(f"an unterminated regular expression at character {i}")
        if cls:
            cls = c != "]"
        elif c == "[":
            cls = True
        elif c == "/":
            i += 1
            while i < n and (src[i].isalnum() or src[i] == "_"):
                i += 1
            return i
        i += 1
    raise SourceError("an unterminated regular expression")


def _regex_allowed(prev):
    if prev is None:
        return True
    if prev.kind == "punct":
        return prev.text not in (")", "]", "}", "++", "--")
    if prev.kind == "id":
        return prev.text in REGEX_AFTER_WORDS
    return False


def _lex(src, i=0, until_brace=False):
    """Tokens of src from i (comments dropped). until_brace: stop after the `}` that closes a template's ${ → (tokens, index)."""
    out, n, depth = [], len(src), 0
    while i < n:
        c = src[i]
        if c in " \t\r\n﻿ ":
            i += 1
            continue
        if c == "/" and src.startswith("//", i):
            j = src.find("\n", i)
            i = n if j < 0 else j
            continue
        if c == "/" and src.startswith("/*", i):
            j = src.find("*/", i + 2)
            if j < 0:
                raise SourceError("an unterminated /* comment */")
            i = j + 2
            continue
        prev = out[-1] if out else None
        if c in "'\"":
            j = _skip_string(src, i)
            out.append(Tok("str", i, j, src[i:j]))
        elif c == "`":
            j, interp = _skip_template(src, i)
            out.append(Tok("tpl", i, j, src[i:j], interp))
        elif c == "/" and _regex_allowed(prev):
            j = _skip_regex(src, i)
            out.append(Tok("regex", i, j, src[i:j]))
        elif c.isdigit() or (c == "." and i + 1 < n and src[i + 1].isdigit()):
            m = NUMBER.match(src, i)
            j = m.end() if m and m.end() > i else i + 1
            out.append(Tok("num", i, j, src[i:j]))
        elif ID_START.match(c):
            j = ID_CHARS.match(src, i + 1).end()
            out.append(Tok("id", i, j, src[i:j]))
        else:
            p = next((p for p in PUNCT3 + PUNCT2 if src.startswith(p, i)), c)
            j = i + len(p)
            if until_brace:
                if p == "{":
                    depth += 1
                elif p == "}":
                    if depth == 0:
                        return out, j
                    depth -= 1
            out.append(Tok("punct", i, j, p))
        i = j
    if until_brace:
        raise SourceError("an unterminated ${…} in a template string")
    return out, i


def lex(src):
    return _lex(src)[0]


# ══════════════════════════ values ══════════════════════════════════════════
class Node:
    """A value in the source: kind object | array | str | num | bool | null | tpl | expr | code; start / end are character offsets."""

    def __init__(self, kind, start, end, value=None):
        self.kind, self.start, self.end, self.value = kind, start, end, value
        self.props = []  # object: [Prop]
        self.items = []  # array: [Node]
        self.open_end = self.close_start = None  # object / array: just after `{`, at `}`
        self.quote = None

    def prop(self, key):
        """The property `key` → Prop or None; a key written twice → SourceError."""
        hits = [p for p in self.props if p.key == key]
        if len(hits) > 1:
            raise SourceError(f"the key '{key}' is written {len(hits)} times in one object")
        return hits[0] if hits else None


class Prop:
    __slots__ = ("key", "start", "value", "comma")

    def __init__(self, key, start, value, comma):
        self.key, self.start, self.value, self.comma = key, start, value, comma  # comma: (start, end) of the `,` after it, or None


CLOSERS = {"{": "}", "[": "]", "(": ")"}


def _skip_balanced(toks, i):
    """toks[i] opens a bracket: → the index of its closing token."""
    stack = []
    for j in range(i, len(toks)):
        t = toks[j].text if toks[j].kind == "punct" else None
        if t in CLOSERS:
            stack.append(CLOSERS[t])
        elif t in (")", "]", "}"):
            if not stack or stack.pop() != t:
                raise SourceError(f"unbalanced '{t}' at character {toks[j].start}")
            if not stack:
                return j
    raise SourceError("an unclosed bracket")


def _skip_expr(toks, i):
    """An expression from toks[i] up to (not including) a `,` or a closing bracket at its own level → the index after it."""
    while i < len(toks):
        t = toks[i]
        if t.kind == "punct":
            if t.text in (",", ")", "]", "}"):
                return i
            if t.text in CLOSERS:
                i = _skip_balanced(toks, i) + 1
                continue
        i += 1
    return i


def _unquote(text):
    """A JS string literal (without template interpolation) → its value."""
    q, body = text[0], text[1:-1]
    if q == "`":
        q = '"'
    out, i = [], 0
    simple = {"n": "\n", "t": "\t", "r": "\r", "b": "\b", "f": "\f", "v": "\v", "0": "\0"}
    while i < len(body):
        c = body[i]
        if c != "\\":
            out.append(c)
            i += 1
            continue
        e = body[i + 1] if i + 1 < len(body) else ""
        if e in simple:
            out.append(simple[e])
            i += 2
        elif e == "u" and body[i + 2:i + 3] == "{":
            j = body.index("}", i)
            out.append(chr(int(body[i + 3:j], 16)))
            i = j + 1
        elif e == "u":
            out.append(chr(int(body[i + 2:i + 6], 16)))
            i += 6
        elif e == "x":
            out.append(chr(int(body[i + 2:i + 4], 16)))
            i += 4
        elif e == "\n":
            i += 2
        else:
            out.append(e)
            i += 2
    return "".join(out)


def _number(text):
    t = text.replace("_", "")
    if t.endswith("n"):
        t = t[:-1]
    try:
        if t[:2].lower() in ("0x", "0b", "0o"):
            return int(t, 0)
        v = float(t)
        return int(v) if v.is_integer() and "." not in t and "e" not in t.lower() else v
    except ValueError:
        return None


def parse_value(toks, i):
    """The value starting at toks[i] → (Node, index after it)."""
    t = toks[i]
    if t.kind == "punct" and t.text == "{":
        return _parse_object(toks, i)
    if t.kind == "punct" and t.text == "[":
        return _parse_array(toks, i)
    j = _skip_expr(toks, i)
    end = toks[j - 1].end
    if j == i + 1:
        if t.kind == "str" or (t.kind == "tpl" and not t.interp):
            n = Node("str", t.start, t.end, _unquote(t.text))
            n.quote = t.text[0]
            return n, j
        if t.kind == "tpl":
            return Node("tpl", t.start, t.end), j
        if t.kind == "num":
            return Node("num", t.start, t.end, _number(t.text)), j
        if t.kind == "id" and t.text in ("true", "false"):
            return Node("bool", t.start, t.end, t.text == "true"), j
        if t.kind == "id" and t.text == "null":
            return Node("null", t.start, t.end), j
    if j == i + 2 and t.kind == "punct" and t.text in ("-", "+") and toks[i + 1].kind == "num":
        v = _number(toks[i + 1].text)
        return Node("num", t.start, end, -v if (t.text == "-" and v is not None) else v), j
    return Node("expr", t.start, end), j


def _parse_array(toks, i):
    close = _skip_balanced(toks, i)
    node = Node("array", toks[i].start, toks[close].end)
    node.open_end, node.close_start = toks[i].end, toks[close].start
    j = i + 1
    while j < close:
        if toks[j].kind == "punct" and toks[j].text == ",":
            j += 1
            continue
        if toks[j].kind == "punct" and toks[j].text == "...":
            k = _skip_expr(toks, j + 1)
            node.items.append(Node("spread", toks[j].start, toks[k - 1].end))
            j = k
            continue
        v, j = parse_value(toks, j)
        node.items.append(v)
    return node, close + 1


def _parse_object(toks, i):
    close = _skip_balanced(toks, i)
    node = Node("object", toks[i].start, toks[close].end)
    node.open_end, node.close_start = toks[i].end, toks[close].start
    j = i + 1
    while j < close:
        t = toks[j]
        start = t.start
        if t.kind == "punct" and t.text == "...":  # a spread: its keys are unknown
            k = _skip_expr(toks, j + 1)
            value, key = Node("expr", t.start, toks[k - 1].end), None
            j = k
        else:
            if t.kind == "id" and t.text in ("get", "set", "async", "static") and toks[j + 1].kind in ("id", "str", "num"):
                j += 1
                t = toks[j]
            if t.kind == "punct" and t.text == "*":  # a generator method
                j += 1
                t = toks[j]
            if t.kind == "punct" and t.text == "[":  # a computed key
                k = _skip_balanced(toks, j)
                key, j = None, k + 1
            elif t.kind in ("id", "num"):
                key, j = t.text, j + 1
            elif t.kind == "str":
                key, j = _unquote(t.text), j + 1
            else:
                raise SourceError(f"cannot read the object at character {node.start}: unexpected '{t.text}' at character {t.start}")
            nxt = toks[j] if j < close else None
            if nxt is not None and nxt.kind == "punct" and nxt.text == ":":
                value, j = parse_value(toks, j + 1)
            elif nxt is not None and nxt.kind == "punct" and nxt.text == "(":  # a method: draw(ctx, S) { … }
                k = _skip_balanced(toks, j)
                if k + 1 < close and toks[k + 1].text == "{":
                    k = _skip_balanced(toks, k + 1)
                value, j = Node("code", start, toks[k].end), k + 1
            else:  # shorthand: { title }
                value = Node("expr", t.start, t.end)
        comma = None
        if j < close:
            if not (toks[j].kind == "punct" and toks[j].text == ","):
                raise SourceError(f"cannot read the object at character {node.start}: expected ',' at character {toks[j].start}")
            comma = (toks[j].start, toks[j].end)
            j += 1
        node.props.append(Prop(key, start, value, comma))
    return node, close + 1


# ══════════════════════════ the scenes array ═════════════════════════════════
def scenes_array(src):
    """The `scenes: [ … ]` of the file → (array Node, None), or (None, why) when there is none or more than one."""
    toks = lex(src)
    hits = []
    for k in range(1, len(toks) - 2):
        t = toks[k]
        named = (t.kind == "id" and t.text == "scenes") or (t.kind == "str" and _unquote(t.text) == "scenes")
        if named:
            if toks[k + 1].text == ":" and toks[k + 2].text == "[" and toks[k - 1].text in ("{", ","):
                hits.append(k + 2)
    if not hits:
        return None, "the file has no `scenes: [ … ]` array (scenes written by hand in draw code)"
    if len(hits) > 1:
        return None, f"the file has {len(hits)} `scenes: [ … ]` arrays — which one the video plays is not clear from the text"
    return parse_value(toks, hits[0])[0], None


def scene_nodes(src):
    """[(Node or None, why)] one per element of the scenes array; a spread or a computed element ends the editable run."""
    arr, why = scenes_array(src)
    if arr is None:
        return [], why
    out, broken = [], None
    for it in arr.items:
        if broken:
            out.append((None, broken))
        elif it.kind == "object":
            out.append((it, None))
        elif it.kind == "spread":
            broken = "an earlier element of `scenes` is a spread (…list), so the scene numbers past it are not known from the text"
            out.append((None, broken))
        else:
            out.append((None, "this scene is built by code, not written as an object (edit it in the file)"))
    return out, None


# ══════════════════════════ writing values ══════════════════════════════════
def js_string(s, quote="'"):
    """A Python string as a JS string literal in the given quote."""
    if quote == "`":
        quote = "'"
    out = []
    for c in s:
        if c == "\\":
            out.append("\\\\")
        elif c == quote:
            out.append("\\" + c)
        elif c == "\n":
            out.append("\\n")
        elif c == "\r":
            out.append("\\r")
        elif c == "\t":
            out.append("\\t")
        elif ord(c) < 32 or c in "  ":
            out.append(f"\\u{ord(c):04x}")
        else:
            out.append(c)
    return quote + "".join(out) + quote


def js_literal(v, quote="'"):
    if isinstance(v, bool):
        return "true" if v else "false"
    if v is None:
        return "null"
    if isinstance(v, int):
        return str(v)
    if isinstance(v, float):
        if v != v or v in (float("inf"), float("-inf")):
            raise SourceError("a number must be finite")
        return str(int(v)) if v.is_integer() else repr(v)
    if isinstance(v, str):
        return js_string(v, quote)
    if isinstance(v, dict):
        return "{ " + ", ".join(f"{k if re.fullmatch(r'[A-Za-z_$][A-Za-z0-9_$]*', k) else js_string(k)}: {js_literal(x, quote)}" for k, x in v.items()) + " }"
    if isinstance(v, (list, tuple)):
        return "[" + ", ".join(js_literal(x, quote) for x in v) + "]"
    raise SourceError(f"cannot write a {type(v).__name__} into a scene file")


def _key_text(key):
    return key if re.fullmatch(r"[A-Za-z_$][A-Za-z0-9_$]*", key) else js_string(key)


def _line_start(src, i):
    return src.rfind("\n", 0, i) + 1


def _indent_of(src, i):
    a = _line_start(src, i)
    return re.match(r"[ \t]*", src[a:]).group(0)


def _quote_of(obj):
    """The quote the object's strings use (the first string found), else a single quote."""
    for p in obj.props:
        if p.value.kind == "str" and p.value.quote in "'\"":
            return p.value.quote
    return "'"


def insert_prop(src, obj, key, text):
    """Add `key: text` to the object node, where its neighbours sit, in their layout → new source."""
    if obj.prop(key) is not None:
        raise SourceError(f"'{key}' is already there")
    item = f"{_key_text(key)}: {text}"
    inner = src[obj.open_end:obj.close_start]
    if not obj.props:
        if "\n" in inner:
            ind = _indent_of(src, obj.start) + "  "
            return src[:obj.open_end] + "\n" + ind + item + ",\n" + _indent_of(src, obj.close_start) + src[obj.close_start:]
        return src[:obj.open_end] + " " + item + " " + src[obj.close_start:]
    last = obj.props[-1]
    multiline = "\n" in inner
    if multiline:
        ind = _indent_of(src, last.start) if src[_line_start(src, last.start):last.start].strip() == "" else _indent_of(src, obj.start) + "  "
        if last.comma:
            return src[:last.comma[1]] + "\n" + ind + item + "," + src[last.comma[1]:]
        return src[:last.value.end] + ",\n" + ind + item + src[last.value.end:]
    if last.comma:
        return src[:last.comma[1]] + " " + item + "," + src[last.comma[1]:]
    return src[:last.value.end] + ", " + item + src[last.value.end:]


def remove_prop(src, obj, key):
    """Take `key` out of the object node, with its comma (the whole line when it stands alone on one) → new source."""
    p = obj.prop(key)
    if p is None:
        return src
    idx = obj.props.index(p)
    a = p.start
    b = p.comma[1] if p.comma else p.value.end
    ls = _line_start(src, a)
    le = src.find("\n", b)
    le = len(src) if le < 0 else le
    if src[ls:a].strip() == "" and src[b:le].strip() == "" and "\n" in src[obj.open_end:obj.close_start]:
        return src[:ls] + src[le + 1:]
    if p.comma:
        m = re.match(r"[ \t]*", src[b:])
        return src[:a] + src[b + m.end():]
    if idx > 0:  # the last one: take the comma before it
        prev = obj.props[idx - 1]
        return src[:prev.value.end] + src[b:]
    return src[:a].rstrip(" ") + " " + src[b:].lstrip(" ")  # the only one, on one line: { key: v } → { }


def replace_node(src, node, text):
    return src[:node.start] + text + src[node.end:]


# ══════════════════════════ the editor's fields ══════════════════════════════
# The vocabulary of the choices (CLAUDE.md, the realistic catalog; tests/unit/scenesrc_test.py checks it against
# `reely real --json` and the camera module).
BG = ["day", "warm", "cool", "night", "soft", "vivid"]
CAMERA_MOVES = ["push-in", "pull-out", "drift", "orbit", "rise", "descend", "tilt-up", "static", "handheld", "whip", "settle", "continue"]
REAL = {
    "light": ["day", "dawn", "golden", "overcast", "night", "twilight", "studio", "dramatic", "lab", "aurora", "storm", "loop", "rembrandt", "window"],
    "set": ["room", "lab", "street", "studio", "void", "snow", "ice", "sand", "rock", "tundra", "water"],
    "look": ["natural", "teal-orange", "bleach", "warm", "cold", "mono"],
    "camera.move": ["push-in", "pull-out", "drift", "orbit", "rise", "descend", "tilt-up", "static", "handheld"],
    "camera.size": ["wide", "full", "medium", "close", "macro", "portrait", "headshot"],
    "camera.angle": ["front", "3/4", "3/4 broad", "profile"],
    "camera.height": ["low", "eye", "high", "top"],
}
SHOT_FIELDS = [("light", "light rig"), ("set", "set"), ("look", "look"), ("camera.move", "camera move"), ("camera.size", "shot size"),
               ("camera.angle", "camera angle"), ("camera.height", "camera height"), ("camera.lens", "lens (mm)"), ("camera.fstop", "f-stop")]
NUMERIC = {"shot.camera.lens", "shot.camera.fstop"}
ITEM_LISTS = ("steps", "events", "layers", "data")
ITEM_KEYS = ("label", "when", "value", "note")
BLOCK_SKIP = {"type", "slot", "box", "draw"}


def _get(obj, path):
    """Walk an object node along path (keys and integer indices) → Node or None (missing); SourceError on a non-literal step."""
    node = obj
    for k in path:
        if isinstance(k, int):
            if node.kind != "array" or k >= len(node.items):
                return None
            node = node.items[k]
        else:
            if node.kind != "object":
                return None
            p = node.prop(k)
            if p is None:
                return None
            node = p.value
    return node


def _split(fid):
    return [int(k) if k.isdigit() else k for k in fid.split(".")]


def _field(fid, label, kind, node, choices=None, editable=True, why="", value=None):
    v = value if value is not None else (node.value if node is not None and node.kind in ("str", "num", "bool") else None)
    f = {"id": fid, "label": label, "kind": kind, "value": v, "editable": editable, "why": why}
    if choices is not None:
        f["choices"] = list(choices) if v is None or v in choices or v == "" else [v] + list(choices)
    return f


def _readonly(node, what):
    if node is None:
        return ""
    return {"expr": f"{what} is an expression in the file (edit it there)", "code": f"{what} is code", "tpl": f"{what} is a template string with ${{…}}",
            "array": f"{what} is a list (keyframes or a range)", "object": f"{what} is an object"}.get(node.kind, "")


def _scene_fields(src, obj, narrated):
    fields = []
    title = _get(obj, ["title"])
    if title is not None and title.kind == "object":
        text = _get(title, ["text"])
        why = "" if text is not None and text.kind == "str" else _readonly(text, "the title's text") or "the title object has no text"
        fields.append(_field("title", "title", "text", text if not why else None, editable=not why, why=why))
    else:
        why = _readonly(title, "the title") if title is not None and title.kind != "str" else ""
        fields.append(_field("title", "title", "text", title, editable=not why, why=why))
    say = _get(obj, ["say"])
    if say is None or say.kind == "str":
        why = "the say is timed by the narration manifest: change it in the file, then `reely narrate` again" if narrated else ""
        fields.append(_field("say", "say", "longtext", say, editable=not narrated, why=why))
    fields.append(_field("bg", "background mood", "choice", _get(obj, ["bg"]), BG))
    shot = _get(obj, ["shot"])
    if shot is not None:
        if shot.kind == "str":
            fields.append(_field("shot", "shot (sentence)", "longtext", shot))
        elif shot.kind == "object":
            for sub, label in SHOT_FIELDS:
                fid = "shot." + sub
                parent = _get(shot, sub.split(".")[:-1]) if "." in sub else shot
                node = _get(shot, sub.split("."))
                why = ""
                if parent is None and "." in sub:
                    why = ""  # shot.camera is created on the first edit
                elif parent is not None and parent.kind != "object":
                    why = _readonly(parent, "shot.camera")
                elif node is not None and node.kind not in ("str", "num"):
                    why = _readonly(node, fid)
                kind = "number" if fid in NUMERIC else "choice"
                fields.append(_field(fid, label, kind, None if why else node, None if kind == "number" else REAL[sub], editable=not why, why=why))
        else:
            fields.append(_field("shot", "shot", "text", None, editable=False, why=_readonly(shot, "the shot")))
    else:
        cam = _get(obj, ["camera"])
        why, node = "", cam
        if cam is not None and cam.kind == "object":
            node = _get(cam, ["move"])
            why = _readonly(node, "camera.move") if node is not None and node.kind != "str" else ""
        elif cam is not None and cam.kind != "str":
            why, node = _readonly(cam, "the camera"), None
        fields.append(_field("camera.move", "camera move", "choice", node if not why else None, CAMERA_MOVES, editable=not why, why=why))
    for bkey, block in (("block", _get(obj, ["block"])), *((f"blocks.{i}", b) for i, b in enumerate((_get(obj, ["blocks"]) or Node("x", 0, 0)).items))):
        if block is None or block.kind != "object":
            continue
        btype = _get(block, ["type"])
        tname = btype.value if btype is not None and btype.kind == "str" else "?"
        for p in block.props:
            if p.key is None or p.key in BLOCK_SKIP:
                continue
            fid = f"{bkey}.{p.key}"
            if p.value.kind in ("str", "num", "bool"):
                fields.append(_field(fid, f"{tname} · {p.key}", "number" if p.value.kind == "num" else ("bool" if p.value.kind == "bool" else "text"), p.value))
            elif p.key in ITEM_LISTS and p.value.kind == "array":
                for i, it in enumerate(p.value.items):
                    if it.kind != "object":
                        continue
                    for ik in ITEM_KEYS:
                        n = _get(it, [ik])
                        if n is not None and n.kind in ("str", "num"):
                            fields.append(_field(f"{fid}.{i}.{ik}", f"{tname} · {p.key} {i + 1} · {ik}", "number" if n.kind == "num" else "text", n))
            elif p.key in ("left", "right") and p.value.kind == "object":
                for ik in ("label", "value", "note", "object"):
                    n = _get(p.value, [ik])
                    if n is not None and n.kind in ("str", "num"):
                        fields.append(_field(f"{fid}.{ik}", f"{tname} · {p.key} · {ik}", "number" if n.kind == "num" else "text", n))
    return fields


def narrated(src):
    """Does the file name a narration manifest (//@narration)?"""
    return bool(re.search(r"^//@narration[ \t]+\S", src, re.M))


def scenes(src):
    """Every scene of the file as the editor shows it (see the module doc). [] with no scenes array."""
    nodes, why = scene_nodes(src)
    out, nar = [], narrated(src)
    for i, (node, why_one) in enumerate(nodes):
        if node is None:
            out.append({"index": i, "editable": False, "why": why_one, "fields": []})
            continue
        try:
            out.append({"index": i, "editable": True, "why": "", "fields": _scene_fields(src, node, nar)})
        except SourceError as e:
            out.append({"index": i, "editable": False, "why": str(e), "fields": []})
    return out


def _coerce(value, kind, old):
    """The panel sends text; a number field takes a number, a bool field a boolean."""
    if kind == "num" or (old is not None and old.kind == "num"):
        if isinstance(value, bool) or not isinstance(value, (int, float, str)):
            raise SourceError("a number is expected")
        if isinstance(value, str):
            try:
                v = float(value.strip())
            except ValueError:
                raise SourceError(f"'{value}' is not a number") from None
            return int(v) if v.is_integer() and re.fullmatch(r"-?\d+", value.strip()) else v
        return value
    if old is not None and old.kind == "bool":
        if isinstance(value, bool):
            return value
        if str(value).strip().lower() in ("true", "false"):
            return str(value).strip().lower() == "true"
        raise SourceError("true or false is expected")
    if not isinstance(value, str):
        return value
    return value


def set_field(src, index, fid, value):
    """
    Write one field of scene `index` (0-based) → the new source. value '' or None on an optional field (bg, a camera move,
    a shot's light…) takes the key out. SourceError (and no change) when the edit cannot be placed unambiguously.
    """
    nodes, why = scene_nodes(src)
    if why:
        raise SourceError(why)
    if not 0 <= index < len(nodes):
        raise SourceError(f"there is no scene {index + 1} (the file has {len(nodes)})")
    obj, why = nodes[index]
    if obj is None:
        raise SourceError(f"scene {index + 1}: {why}")
    known = {f["id"]: f for f in _scene_fields(src, obj, narrated(src))}
    f = known.get(fid)
    if f is None:
        raise SourceError(f"scene {index + 1} has no field '{fid}' the editor can write")
    if not f["editable"]:
        raise SourceError(f"scene {index + 1}: {f['why']}")
    if f["kind"] == "choice" and value not in (None, "") and value not in f["choices"]:
        raise SourceError(f"'{value}' is not one of {', '.join(f['choices'])}")
    q = _quote_of(obj)
    if fid == "title":
        title = _get(obj, ["title"])
        target = _get(title, ["text"]) if title is not None and title.kind == "object" else title
        if target is None:
            return insert_prop(src, obj, "title", js_string(str(value or ""), q))
        return replace_node(src, target, js_string(str(value or ""), target.quote or q))
    if fid == "camera.move" and _get(obj, ["shot"]) is None:
        cam = _get(obj, ["camera"])
        if cam is None:
            return src if not value else insert_prop(src, obj, "camera", js_string(value, q))
        if cam.kind == "str":
            return remove_prop(src, obj, "camera") if not value else replace_node(src, cam, js_string(value, cam.quote or q))
        node = _get(cam, ["move"])
        if node is None:
            return src if not value else insert_prop(src, cam, "move", js_string(value, _quote_of(cam) if cam.props else q))
        return remove_prop(src, cam, "move") if not value else replace_node(src, node, js_string(value, node.quote or q))
    path = _split(fid)
    node = _get(obj, path)
    optional = f["kind"] == "choice" or fid in NUMERIC
    if node is not None:
        if value in (None, "") and optional:
            return remove_prop(src, _get(obj, path[:-1]), path[-1])
        v = _coerce(value, None, node)
        if isinstance(v, str) and value == "" and node.kind == "num":
            raise SourceError("a number is expected")
        return replace_node(src, node, js_literal(v, node.quote or q))
    if value in (None, ""):
        return src
    v = _coerce(value, "num" if fid in NUMERIC else None, None)
    # missing: create it (and its parent object, for shot.camera.*) where the editor offers it
    parent = _get(obj, path[:-1])
    if parent is not None:
        if parent.kind != "object":
            raise SourceError(f"{'.'.join(map(str, path[:-1]))} is not an object")
        return insert_prop(src, parent, path[-1], js_literal(v, _quote_of(parent) if parent.props else q))
    grand = _get(obj, path[:-2])
    if len(path) >= 3 and grand is not None and grand.kind == "object":
        return insert_prop(src, grand, path[-2], "{ " + _key_text(path[-1]) + ": " + js_literal(v, q) + " }")
    raise SourceError(f"scene {index + 1} has no {'.'.join(map(str, path[:-1]))} to put '{path[-1]}' in")


def titles(src):
    """Each scene's title text (or '' — for the timeline), as far as the text tells."""
    out = []
    for s in scenes(src):
        t = next((f["value"] for f in s["fields"] if f["id"] == "title"), None)
        out.append(re.sub(r"\*", "", t) if isinstance(t, str) else "")
    return out


if __name__ == "__main__":  # a quick look: python3 tools/_scenesrc.py videos/ice.scene.js
    import sys
    from pathlib import Path
    print(json.dumps(scenes(Path(sys.argv[1]).read_text(encoding="utf-8")), indent=1, ensure_ascii=False))
