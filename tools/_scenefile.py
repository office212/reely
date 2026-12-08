#!/usr/bin/env python3
"""
_scenefile.py — a scene file as data, and back, without losing a byte the edit did not touch (`reely studio`).

    sf = SceneFile.parse(text)            the //@ header, the object handed to Reel.video({...}) as plain data, and why it
                                          is read-only (draw() / setup() code, the older shape) — or None
    sf.data()                             {"meta": {key: value}, "video": {... "scenes": [...]}, "notes": [...], "readOnly": …}
    text2 = sf.save(meta, video)          the same file with only the values that changed rewritten

The file is never evaluated. A small parser reads the JavaScript object literal handed to `Reel.video(` into a concrete
tree that remembers where every value starts and ends; an edit replaces exactly the source of the values that changed, so
comments, the house formatting, expressions it cannot read (`Math.PI / 2`, a `const` above the call: `subject: her`) and
the code around the call stay as they were. A value it cannot read as data comes out as {"$expr": "<its source>"} and goes
back verbatim; a function (draw, setup, any arrow or method) as {"$fn": "<its source>"} — and a file that has one is
read-only: the studio shows it, it never rewrites it.

Scenes carry "$orig" (their index in the file) in data(): give it back on save and a scene keeps its own source (comments
and all) wherever it was moved; a scene without it is new and is written out.
"""
import hashlib
import json
import re

IDENT = re.compile(r"[A-Za-z_$][\w$]*")
NUMBER = re.compile(r"[-+]?(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)")
BARE = re.compile(r"^[A-Za-z_$][\w$]*$")
META = re.compile(r"^//@(\w+)\s*(.*)$")
OPEN, CLOSE = "([{", ")]}"
WIDTH = 110  # a value written inline up to this many characters (the house style); longer ones over several lines


class ParseError(ValueError):
    pass


# ── the tree ────────────────────────────────────────────────────────────────
class Node:
    """A value in the source: kind object | array | string | number | literal | expr | fn, its span [start, end)."""

    def __init__(self, kind, start, end, value=None, props=None, items=None):
        self.kind, self.start, self.end, self.value = kind, start, end, value
        self.props = props or []  # object: [Prop]
        self.items = items or []  # array: [Item]


class Prop:
    """key: value — `start` is the key's first character (spread / computed keys: key None, kept verbatim)."""

    def __init__(self, key, start, node, comma):
        self.key, self.start, self.node, self.comma = key, start, node, comma  # comma: the index of the ',' after it, or None


class Item:
    def __init__(self, node, comma, lead):
        self.node, self.comma, self.lead = node, comma, lead  # lead: where its own leading comments start


class Parser:
    def __init__(self, text):
        self.s = text

    def fail(self, i, msg):
        line = self.s.count("\n", 0, i) + 1
        raise ParseError(f"line {line}: {msg}")

    def ws(self, i):
        """Skip whitespace and comments → the index of the next code character."""
        s, n = self.s, len(self.s)
        while i < n:
            c = s[i]
            if c in " \t\r\n\ufeff":
                i += 1
            elif s.startswith("//", i):
                j = s.find("\n", i)
                i = n if j < 0 else j + 1
            elif s.startswith("/*", i):
                j = s.find("*/", i + 2)
                if j < 0:
                    self.fail(i, "a /* comment is never closed")
                i = j + 2
            else:
                break
        return i

    def string_end(self, i):
        """i at a quote → the index after the closing quote."""
        s, q, n = self.s, self.s[i], len(self.s)
        j = i + 1
        while j < n:
            c = s[j]
            if c == "\\":
                j += 2
                continue
            if q == "`" and s.startswith("${", j):
                j = self.skip_group(j + 1)
                continue
            if c == q:
                return j + 1
            if c == "\n" and q != "`":
                break
            j += 1
        self.fail(i, "a string is never closed")

    def skip_group(self, i):
        """i at an opening bracket → the index after its partner (strings, templates and comments respected)."""
        s, n, depth = self.s, len(self.s), 0
        j = i
        while j < n:
            c = s[j]
            if c in "'\"`":
                j = self.string_end(j)
                continue
            if s.startswith("//", j) or s.startswith("/*", j):
                j = self.ws(j)
                continue
            if c in OPEN:
                depth += 1
            elif c in CLOSE:
                depth -= 1
                if depth == 0:
                    return j + 1
            j += 1
        self.fail(i, f"a '{s[i]}' is never closed")

    def expr_end(self, i):
        """The end of an expression starting at i: the next ',' or closing bracket at depth 0 (trailing space trimmed)."""
        s, n = self.s, len(self.s)
        j, last = i, i
        while j < n:
            c = s[j]
            if c in "'\"`":
                j = last = self.string_end(j)
                continue
            if s.startswith("//", j) or s.startswith("/*", j):
                j = self.ws(j)
                continue
            if c in OPEN:
                j = last = self.skip_group(j)
                continue
            if c in CLOSE or c == ",":
                return last
            if not c.isspace():
                last = j + 1
            j += 1
        self.fail(i, "the file ends inside a value")

    def is_fn(self, a, b):
        """Is the source in [a, b) a function: `function …`, `async …`, an arrow `(…) => …` / `x => …`?"""
        t = self.s[a:b]
        if re.match(r"(async\s+)?function\b", t):
            return True
        j = a
        if self.s[j] == "(":
            j = self.skip_group(j)
        elif IDENT.match(self.s, j):
            j = IDENT.match(self.s, j).end()
        else:
            return False
        j = self.ws(j)
        return self.s.startswith("=>", j)

    def value(self, i):
        """Parse the value at i (whitespace already skipped) → Node."""
        s = self.s
        c = s[i] if i < len(s) else ""
        node = None
        if c == "{":
            node = self.obj(i)
        elif c == "[":
            node = self.arr(i)
        elif c in "'\"" or (c == "`" and "${" not in s[i:self.string_end(i)]):
            end = self.string_end(i)
            node = Node("string", i, end, self.unquote(s[i:end]))
        elif NUMBER.match(s, i) and (c.isdigit() or c == "." or (c in "-+" and i + 1 < len(s) and (s[i + 1].isdigit() or s[i + 1] == "."))):
            m = NUMBER.match(s, i)
            txt = m.group(0)
            try:
                v = int(txt, 0) if re.fullmatch(r"[-+]?(0[xX][0-9a-fA-F]+|\d+)", txt) else float(txt)
            except ValueError:
                v = float(txt)
            node = Node("number", i, m.end(), v)
        else:
            m = IDENT.match(s, i)
            if m and m.group(0) in ("true", "false", "null"):
                node = Node("literal", i, m.end(), {"true": True, "false": False, "null": None}[m.group(0)])
        if node is not None:  # a literal that is only the start of a longer expression ('a' + b, [..].map(…), -x * 2) is an expression
            j = self.ws(node.end)
            if j < len(s) and s[j] not in ",}])":
                node = None
        if node is None:
            end = self.expr_end(i)
            if end <= i:
                self.fail(i, f"a value was expected, found {s[i:i + 12]!r}")
            kind = "fn" if self.is_fn(i, end) else "expr"
            node = Node(kind, i, end, {"$" + kind: s[i:end]})
        return node

    @staticmethod
    def unquote(lit):
        q, body = lit[0], lit[1:-1]
        if q == "`":
            return body
        out, k = [], 0
        esc = {"n": "\n", "t": "\t", "r": "\r", "b": "\b", "f": "\f", "v": "\v", "0": "\0"}
        while k < len(body):
            c = body[k]
            if c == "\\" and k + 1 < len(body):
                d = body[k + 1]
                if d == "u" and body[k + 2:k + 3] == "{":
                    e = body.index("}", k)
                    out.append(chr(int(body[k + 3:e], 16)))
                    k = e + 1
                    continue
                if d == "u":
                    out.append(chr(int(body[k + 2:k + 6], 16)))
                    k += 6
                    continue
                if d == "x":
                    out.append(chr(int(body[k + 2:k + 4], 16)))
                    k += 4
                    continue
                if d == "\n":
                    k += 2
                    continue
                out.append(esc.get(d, d))
                k += 2
                continue
            out.append(c)
            k += 1
        return "".join(out)

    def obj(self, i):
        s, props = self.s, []
        j = self.ws(i + 1)
        value = {}
        while True:
            if j >= len(s):
                self.fail(i, "an object is never closed")
            if s[j] == "}":
                break
            start = j
            key, method = None, False
            if s.startswith("...", j):  # a spread: kept verbatim
                end = self.expr_end(j + 3)
                node = Node("expr", j, end, {"$expr": s[j:end]})
                j = end
            else:
                if s[j] in "'\"":
                    e = self.string_end(j)
                    key = self.unquote(s[j:e])
                    j = e
                elif s[j] == "[":  # a computed key: the whole property is kept verbatim
                    e = self.skip_group(j)
                    j = self.ws(e)
                    if s[j] != ":":
                        self.fail(j, "':' expected after a computed key")
                    v = self.value(self.ws(j + 1))
                    node = Node("expr", start, v.end, {"$expr": s[start:v.end]})
                    j = v.end
                else:
                    m = IDENT.match(s, j) or NUMBER.match(s, j)
                    if not m:
                        self.fail(j, f"a key was expected, found {s[j:j + 12]!r}")
                    key = m.group(0)
                    j = m.end()
                    if key in ("get", "set", "async") and IDENT.match(s, self.ws(j)) and s[self.ws(j)] not in ":(,}":
                        m2 = IDENT.match(s, self.ws(j))  # get x() { } — an accessor: a function
                        key, j = m2.group(0), m2.end()
                        method = True
                    else:
                        method = False
                    if s[j:j + 1] == "*":
                        j += 1
                if key is not None:
                    k = self.ws(j)
                    if method or s[k] == "(":  # a method: draw(ctx, S) { … }
                        e = self.skip_group(k)
                        body = self.ws(e)
                        if s[body] != "{":
                            self.fail(body, "a method body was expected")
                        e = self.skip_group(body)
                        node = Node("fn", start, e, {"$fn": s[start:e]})
                        node.method = True
                        j = e
                    elif s[k] == ":":
                        node = self.value(self.ws(k + 1))
                        j = node.end
                    elif s[k] in ",}":  # shorthand { her }: a reference
                        node = Node("expr", start, j, {"$expr": key})
                        node.shorthand = True
                    else:
                        self.fail(k, f"':' expected after the key {key!r}")
            k = self.ws(j)
            comma = None
            if s[k] == ",":
                comma = k
                k = self.ws(k + 1)
            elif s[k] != "}":
                self.fail(k, f"',' or '}}' expected after {key or 'a value'!r}")
            props.append(Prop(key, start, node, comma))
            if key is not None:
                value[key] = node.value
            j = k
        return Node("object", i, j + 1, value, props=props)

    def arr(self, i):
        s, items = self.s, []
        j = i + 1
        while True:
            lead = self.lead_of(j)
            j = self.ws(j)
            if j >= len(s):
                self.fail(i, "an array is never closed")
            if s[j] == "]":
                break
            if s[j] == ",":  # a hole
                self.fail(j, "an array with a hole")
            node = self.value(j)
            k = self.ws(node.end)
            comma = None
            if s[k] == ",":
                comma = k
                k += 1
            elif s[k] != "]":
                self.fail(k, "',' or ']' expected")
            items.append(Item(node, comma, lead if lead is not None else node.start))
            j = k
        return Node("array", i, j + 1, [it.node.value for it in items], items=items)

    def lead_of(self, j):
        """Where the comments in front of the next element start, or None. A comment on the line of the comma before
        it (`},  // the turn`) belongs to the element before."""
        s, n = self.s, len(self.s)
        k = j
        while k < n and s[k] in " \t":
            k += 1
        if s.startswith("//", k):  # a trailing comment of the element before
            e = s.find("\n", k)
            k = n if e < 0 else e + 1
        while k < n and s[k] in " \t\r\n":
            k += 1
        if s.startswith("//", k) or s.startswith("/*", k):
            return k
        return None


# ── writing values ──────────────────────────────────────────────────────────
def same(a, b):
    """Deep equality that keeps True apart from 1 and 1 apart from '1'."""
    if isinstance(a, bool) or isinstance(b, bool):
        return type(a) is type(b) and a == b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return a == b
    if type(a) is not type(b):
        return False
    if isinstance(a, dict):
        return set(a) == set(b) and all(same(a[k], b[k]) for k in a)
    if isinstance(a, list):
        return len(a) == len(b) and all(same(x, y) for x, y in zip(a, b))
    return a == b


def raw(v):
    """The source of an opaque value, or None."""
    if isinstance(v, dict) and len(v) == 1:
        k = next(iter(v))
        if k in ("$expr", "$fn") and isinstance(v[k], str):
            return v[k]
    return None


def quote(text):
    return "'" + text.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t") + "'"


def key_js(k):
    return k if BARE.match(k) else quote(k)


def js(v, indent="", width=WIDTH):
    """A Python value as a JavaScript literal in the house style: inline when it fits in `width`, else over several lines."""
    r = raw(v)
    if r is not None:
        return r
    if isinstance(v, bool):
        return "true" if v else "false"
    if v is None:
        return "null"
    if isinstance(v, int):
        return str(v)
    if isinstance(v, float):
        return str(int(v)) if v.is_integer() and abs(v) < 1e15 else repr(v)
    if isinstance(v, str):
        return quote(v)
    if isinstance(v, (list, tuple)):
        flat = "[" + ", ".join(js(x, indent, 10 ** 9) for x in v) + "]"
        if len(flat) + len(indent) <= width or not v:
            return flat
        inner = indent + "  "
        return "[\n" + "".join(f"{inner}{js(x, inner, width)},\n" for x in v) + indent + "]"
    if isinstance(v, dict):
        if not v:
            return "{}"
        flat = "{ " + ", ".join(f"{key_js(k)}: {js(x, indent, 10 ** 9)}" for k, x in v.items()) + " }"
        if len(flat) + len(indent) <= width:
            return flat
        inner = indent + "  "
        return "{\n" + "".join(f"{inner}{key_js(k)}: {js(x, inner, width)},\n" for k, x in v.items()) + indent + "}"
    raise TypeError(f"cannot write {type(v).__name__} as JavaScript")


def find_fn(v, path=""):
    """The first path that holds a function, or None."""
    if isinstance(v, dict):
        if "$fn" in v and len(v) == 1:
            return path or "(the video)"
        for k, x in v.items():
            hit = find_fn(x, f"{path}.{k}" if path else k)
            if hit:
                return hit
    elif isinstance(v, list):
        for i, x in enumerate(v):
            hit = find_fn(x, f"{path}[{i}]")
            if hit:
                return hit
    return None


def strip_orig(v):
    if isinstance(v, dict):
        return {k: strip_orig(x) for k, x in v.items() if k != "$orig"}
    if isinstance(v, list):
        return [strip_orig(x) for x in v]
    return v


# ── the file ────────────────────────────────────────────────────────────────
class SceneFile:
    def __init__(self, text):
        self.text = text
        self.node = None
        self.read_only = None
        self.error = None

    @classmethod
    def parse(cls, text):
        sf = cls(text)
        sf.meta_lines = header_lines(text)
        sf.meta = {}
        for _, key, value in sf.meta_lines:
            sf.meta.setdefault(key, value)
        calls = [m for m in re.finditer(r"\bReel\s*\.\s*video\s*\(", text) if not in_comment(text, m.start())]
        if not calls:
            sf.error = "this file does not call Reel.video({ … }): it is not a scene file the studio can open"
            sf.read_only = sf.error
            return sf
        if len(calls) > 1:
            sf.read_only = "this file calls Reel.video more than once: the studio shows it, edit it in a text editor"
        p = Parser(text)
        try:
            i = p.ws(calls[0].end())
            if text[i:i + 1] != "{":
                raise ParseError("Reel.video( is not given an object literal")
            sf.node = p.obj(i)
        except ParseError as e:
            sf.error = f"the studio cannot read this file ({e}) — open it in a text editor"
            sf.read_only = sf.error
            return sf
        video = sf.node.value
        fn = find_fn(video)
        if fn:
            what = fn.rsplit(".", 1)[-1].split("[")[0]
            sc = re.match(r"scenes\[(\d+)\]", fn)
            where = f"scene {int(sc.group(1)) + 1}" if sc else "the video"
            sf.read_only = (f"{where} has code ({what}{'()' if what in ('draw', 'setup') else ''} at {fn}): the studio shows this file read-only "
                            "so it never changes code it cannot edit — open it in a text editor, or keep the scene as data")
        elif "titles" in video or not isinstance(video.get("scenes"), list):
            sf.read_only = "this file uses the older shape (a titles list or no scenes list): the studio shows it read-only"
        elif sf.meta.get("scenes") or sf.meta.get("sceneduration"):
            sf.read_only = "this file uses //@scenes / //@sceneDuration (the older shape): the studio shows it read-only"
        return sf

    @property
    def sha(self):
        return hashlib.sha256(self.text.encode("utf-8")).hexdigest()

    def scenes_node(self):
        for pr in self.node.props:
            if pr.key == "scenes" and pr.node.kind == "array":
                return pr.node
        return None

    def notes(self):
        """The comment lines in front of each scene (the director's brief of a scaffold) → [str]."""
        arr = self.scenes_node() if self.node else None
        out = []
        for it in (arr.items if arr else []):
            txt = self.text[it.lead:it.node.start] if it.lead < it.node.start else ""
            lines = [re.sub(r"^\s*(//|/\*+|\*+/?)\s?", "", ln).rstrip(" */") for ln in txt.splitlines()]
            out.append("\n".join(ln for ln in lines if ln.strip()))
        return out

    def data(self):
        video = json.loads(json.dumps(self.node.value)) if self.node else {}
        if isinstance(video.get("scenes"), list):
            for k, sc in enumerate(video["scenes"]):
                if isinstance(sc, dict):
                    sc["$orig"] = k
        return {"meta": dict(self.meta), "video": video, "notes": self.notes(), "readOnly": self.read_only, "sha": self.sha}

    # ── saving ──
    def save(self, meta=None, video=None):
        """The file's text with `meta` (key → value; None removes the line) and `video` written in → str. Unchanged → the same text."""
        if self.read_only:
            raise ValueError(self.read_only)
        text = self.text
        if video is not None:
            edits = []
            patch(self.text, self.node, video, edits, top=True)
            text = apply(text, edits)
        if meta is not None:
            text = set_meta(text, meta)
        return text


def in_comment(text, i):
    ls = text.rfind("\n", 0, i) + 1
    return "//" in text[ls:i] or text.rfind("/*", 0, i) > text.rfind("*/", 0, i)


def header_lines(text):
    """[(line index, key (lower case), value)] of the //@ lines in the leading comment block."""
    out = []
    for n, line in enumerate(text.splitlines()):
        s = line.strip()
        if not s:
            continue
        if not s.startswith("//"):
            break
        m = META.match(s)
        if m:
            out.append((n, m.group(1).lower(), m.group(2).strip()))
    return out


SPELL = {"sceneduration": "sceneDuration"}


def set_meta(text, meta):
    """Write //@key value lines: replace a key's line in place, add a new key after the last //@ line, None removes it."""
    lines = text.split("\n")
    have = {k: n for n, k, _ in reversed(header_lines(text))}  # the first line of each key
    vals = {n: v for n, _, v in header_lines(text)}
    drop, add = set(), []
    for key, value in meta.items():
        k = key.lower()
        if k in have:
            n = have[k]
            if value is None:
                drop.add(n)
            elif str(value).strip() != vals[n]:
                lines[n] = f"//@{SPELL.get(k, key)} {str(value).strip()}".rstrip()
        elif value is not None and str(value).strip() != "":
            add.append(f"//@{SPELL.get(k, key)} {str(value).strip()}")
        elif value is not None:
            add.append(f"//@{SPELL.get(k, key)}")
    for k, v in list(meta.items()):
        if v is not None and str(v).strip() == "" and k.lower() in have:  # an empty value removes an optional line
            drop.add(have[k.lower()])
    if add:
        last = max([n for n, _, _ in header_lines(text)] or [-1])
        lines[last + 1:last + 1] = add
        drop = {n if n <= last else n + len(add) for n in drop}
    return "\n".join(ln for n, ln in enumerate(lines) if n not in drop)


def apply(text, edits):
    """Apply non-overlapping (start, end, replacement) edits."""
    out, at = [], 0
    for a, b, rep in sorted(edits, key=lambda e: (e[0], e[1])):
        if a < at:
            raise ValueError(f"overlapping edits at {a} ({text[max(0, a - 30):a + 30]!r})")
        out.append(text[at:a])
        out.append(rep)
        at = b
    out.append(text[at:])
    return "".join(out)


def indent_at(text, i):
    ls = text.rfind("\n", 0, i) + 1
    m = re.match(r"[ \t]*", text[ls:])
    return m.group(0)


def multiline(text, node):
    return "\n" in text[node.start:node.end]


def patch(text, node, new, edits, top=False):
    """Edits that turn `node` (whose value is old) into `new`."""
    new = strip_orig(new) if not top else new
    if node.kind == "object" and isinstance(new, dict) and raw(new) is None:
        patch_object(text, node, new, edits, top)
        return
    if node.kind == "array" and isinstance(new, list):
        patch_array(text, node, new, edits)
        return
    if same(node.value, new):
        return
    edits.append((node.start, node.end, js(new, indent_at(text, node.start))))


def patch_object(text, node, new, edits, top=False):
    old = node.value
    keyed = [p for p in node.props if p.key is not None]
    gone = [p for p in keyed if p.key not in new]
    if not top and (("type" in old and "type" in new and not same(old["type"], new["type"])) or (keyed and len(gone) == len(keyed) and len(node.props) == len(keyed))):
        edits.append((node.start, node.end, js(strip_orig(new), indent_at(text, node.start))))  # another block, or nothing kept: written anew
        return
    for p in keyed:
        if p.key in new:
            if top and p.key == "scenes" and p.node.kind == "array" and isinstance(new["scenes"], list):
                patch_scenes(text, p.node, new["scenes"], edits)
            elif getattr(p.node, "shorthand", False) or getattr(p.node, "method", False):
                if not same(p.node.value, strip_orig(new[p.key])):
                    edits.append((p.start, p.node.end, f"{key_js(p.key)}: {js(strip_orig(new[p.key]), indent_at(text, p.start))}"))
            else:
                patch(text, p.node, new[p.key], edits)
    delete_props(text, node, gone, edits)
    added = [(k, strip_orig(v)) for k, v in new.items() if k not in old]
    if added:
        insert_props(text, node, added, edits, removed=gone)


def eol(text, i):
    e = text.find("\n", i)
    return len(text) if e < 0 else e


def delete_props(text, node, gone, edits):
    """Remove properties, a run of neighbours at a time (so no two removals overlap)."""
    props, gone = node.props, set(gone)
    k = 0
    while k < len(props):
        if props[k] not in gone:
            k += 1
            continue
        j = k
        while j + 1 < len(props) and props[j + 1] in gone:
            j += 1
        first, last = props[k], props[j]
        if last.comma is not None:
            a, b = first.start, last.comma + 1
            ls = text.rfind("\n", 0, a) + 1
            rest = text[b:eol(text, b)].strip()
            if text[ls:a].strip() == "" and (rest == "" or rest.startswith("//")):  # on their own lines: take the lines
                a, b = ls, min(len(text), eol(text, b) + 1)
            else:
                while b < len(text) and text[b] in " \t":
                    b += 1
            edits.append((a, b, ""))
        elif k > 0:  # the run ends the object without a comma: take the comma of the key before it
            edits.append((props[k - 1].comma, last.node.end, ""))
        else:
            edits.append((first.start, last.node.end, ""))
        k = j + 1


def insert_props(text, node, added, edits, removed=()):
    live = [p for p in node.props if p not in removed]
    if multiline(text, node) and live:
        last = live[-1]
        ind = indent_at(text, last.start)
        body = "".join(f"\n{ind}{key_js(k)}: {js(v, ind)}," for k, v in added)
        taken = last.comma is not None and any(a <= last.comma < b for a, b, _ in edits)  # a deleted last key took this comma with it
        if last.comma is not None and not taken:
            edits.append((last.comma + 1, last.comma + 1, body))
        else:
            edits.append((last.node.end, last.node.end, "," + body))
    elif multiline(text, node):
        ind = indent_at(text, node.start) + "  "
        edits.append((node.start + 1, node.end - 1, "".join(f"\n{ind}{key_js(k)}: {js(v, ind)}," for k, v in added) + "\n" + indent_at(text, node.start)))
    elif live:
        last = live[-1]
        body = ", ".join(f"{key_js(k)}: {js(v, indent_at(text, node.start))}" for k, v in added)
        edits.append((last.node.end, last.node.end, ", " + body))
    else:
        edits.append((node.start, node.end, js(dict(added), indent_at(text, node.start))))


def patch_array(text, node, new, edits):
    old = node.items
    if not old or not new:
        if not same(node.value, new):
            edits.append((node.start, node.end, js(new, indent_at(text, node.start))))
        return
    for it, v in zip(old, new):
        patch(text, it.node, v, edits)
    last = old[-1]
    if len(new) < len(old):  # drop the tail, its comments with it
        keep = old[len(new) - 1]
        if multiline(text, node):
            a = keep.comma + 1
            if text[a:eol(text, a)].strip().startswith("//"):
                a = eol(text, a)
            b = last.comma + 1 if last.comma is not None else last.node.end
        else:
            a, b = keep.node.end, last.node.end
        edits.append((a, b, ""))
    elif len(new) > len(old):
        extra = new[len(old):]
        if multiline(text, node):
            ind = indent_at(text, last.node.start)
            body = "".join(f"\n{ind}{js(v, ind)}," for v in extra)
            at = last.comma + 1 if last.comma is not None else last.node.end
            if at < len(text) and text[at:eol(text, at)].strip().startswith("//"):
                at = eol(text, at)
            edits.append((at, at, ("" if last.comma is not None else ",") + body))
        else:
            edits.append((last.node.end, last.node.end, ", " + ", ".join(js(v, indent_at(text, node.start)) for v in extra)))


def patch_scenes(text, node, new, edits):
    """The scenes array: in place while every scene is still where it was; else rebuilt from each scene's own source."""
    items = node.items
    origs = [sc.get("$orig") if isinstance(sc, dict) else None for sc in new]
    m = min(len(new), len(items))
    if all(o is None for o in origs) or (origs[:m] == list(range(m)) and all(o is None for o in origs[m:])):
        patch_array(text, node, [strip_orig(x) for x in new], edits)
        return
    if not items:
        edits.append((node.start, node.end, js([strip_orig(x) for x in new], indent_at(text, node.start))))
        return
    ind = indent_at(text, items[0].node.start)
    parts = []
    for sc, o in zip(new, origs):
        if isinstance(o, int) and 0 <= o < len(items):
            it = items[o]
            sub = []
            patch(text, it.node, strip_orig(sc), sub)
            a = it.lead
            piece = apply(text[a:it.node.end], [(x - a, y - a, r) for x, y, r in sub])
            tail = ""
            if it.comma is not None:
                rest = text[it.comma + 1:eol(text, it.comma + 1)]
                if rest.strip().startswith("//"):
                    tail = "  " + rest.strip()
            parts.append((piece, tail))
        else:
            parts.append((js(strip_orig(sc), ind), ""))
    first = items[0].lead
    end = last_end = items[-1].comma + 1 if items[-1].comma is not None else items[-1].node.end
    if text[last_end:eol(text, last_end)].strip().startswith("//"):
        end = eol(text, last_end)
    sep = "\n" + ind if multiline(text, node) else " "
    body = sep.join(piece + "," + tail for piece, tail in parts)
    if not multiline(text, node):
        body = body.rstrip(",")
    edits.append((first, end, body))
