#!/usr/bin/env python3
"""Every tracked .py file must run on Python 3.10 (the render machine's version).

With a 3.10 interpreter at hand (`python3.10` on PATH, or `uv python find 3.10`) every file is parsed by it.
Without one, the f-string forms that only 3.12 reads (PEP 701: the outer quote, a backslash or a comment inside a
replacement field) are found with tokenize, and the standard-library names newer than 3.10 by a scan.
"""
import io
import re
import shutil
import subprocess
import sys
import tokenize
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
bad = 0


def check(ok, what):
    global bad
    if not ok:
        bad += 1
        print(f"✗ {what}")


def tracked():
    try:
        out = subprocess.run(["git", "ls-files", "*.py"], cwd=ROOT, capture_output=True, text=True, check=True).stdout
        return [ROOT / f for f in out.split()]
    except Exception:  # noqa: BLE001 — not a checkout: every .py outside out/ and hidden folders
        return [p for p in ROOT.rglob("*.py") if not any(part.startswith(".") or part == "out" for part in p.relative_to(ROOT).parts)]


def py310():
    exe = shutil.which("python3.10")
    if exe:
        return exe
    uv = shutil.which("uv")
    if uv:
        r = subprocess.run([uv, "python", "find", "3.10"], capture_output=True, text=True)
        if r.returncode == 0 and r.stdout.strip():
            return r.stdout.strip().splitlines()[-1]
    return None


def pep701(src):
    """(line, why) of each f-string a 3.10 parser refuses — only meaningful on 3.12+, where tokenize splits f-strings."""
    if not hasattr(tokenize, "FSTRING_START"):
        return []
    found, stack = [], []  # stack: the quote of each open f-string, and whether we are inside a replacement field
    depth = []
    for tok in tokenize.generate_tokens(io.StringIO(src).readline):
        if tok.type == tokenize.FSTRING_START:
            q = re.sub(r"^[a-zA-Z]*", "", tok.string)
            if stack and depth[-1] > 0 and q.startswith(stack[-1]):
                found.append((tok.start[0], "an f-string inside a replacement field reuses the outer quote"))
            stack.append(q)
            depth.append(0)
        elif tok.type == tokenize.FSTRING_END:
            stack.pop()
            depth.pop()
        elif stack:
            if tok.type == tokenize.OP and tok.string == "{":
                depth[-1] += 1
            elif tok.type == tokenize.OP and tok.string == "}":
                depth[-1] = max(0, depth[-1] - 1)
            elif depth[-1] > 0:
                if tok.type == tokenize.STRING and re.sub(r"^[a-zA-Z]*", "", tok.string).startswith(stack[-1]):
                    found.append((tok.start[0], "a string inside a replacement field reuses the outer quote"))
                if tok.type == tokenize.STRING and "\\" in tok.string:
                    found.append((tok.start[0], "a backslash inside a replacement field"))
                if tok.type == tokenize.COMMENT:
                    found.append((tok.start[0], "a comment inside a replacement field"))
    return found


NEWER = re.compile(r"^\s*(import tomllib|from tomllib\b|from datetime import [^#\n]*\bUTC\b|from typing import [^#\n]*\b(Self|override|TypeAliasType|LiteralString|Never|assert_never|reveal_type)\b"
                   r"|from enum import [^#\n]*\bStrEnum\b|from itertools import [^#\n]*\bbatched\b|type \w+\s*=)"
                   r"|\bexcept\*|\bdatetime\.UTC\b|\bitertools\.batched\(|\bhashlib\.file_digest\(|\basyncio\.TaskGroup\(|\bExceptionGroup\b", re.M)

files = tracked()
exe = py310()
for f in files:
    src = f.read_text(encoding="utf-8")
    rel = f.relative_to(ROOT)
    for line, why in pep701(src):
        check(False, f"{rel}:{line}: {why} — Python 3.10 cannot parse it (assign the part to a variable first)")
    for m in NEWER.finditer(src):
        check(False, f"{rel}:{src.count(chr(10), 0, m.start()) + 1}: `{m.group(0).strip()}` is newer than Python 3.10")
if exe:
    code = "import ast, sys\nfor p in sys.argv[1:]:\n    ast.parse(open(p, encoding='utf-8').read(), p)\n"
    r = subprocess.run([exe, "-c", code, *map(str, files)], capture_output=True, text=True)
    check(r.returncode == 0, f"Python 3.10 ({exe}) cannot parse a file: {(r.stderr.strip().splitlines() or ['?'])[-3:]}")

print(f"{'✓' if not bad else '✗'} python 3.10: {len(files)} files{' parsed by ' + exe if exe else ' (tokenize scan; no 3.10 interpreter here)'}")
sys.exit(1 if bad else 0)
