"""
tts.py — the neural voice behind `reely narrate --engine kokoro` (stage 13 of PROGRAM.md).

Kokoro-82M v1.0 (Apache-2.0, hexgrad), int8, run offline by sherpa-onnx (Apache-2.0, `pip install sherpa-onnx`) — the
model is not in the repository: `reely voices install kokoro` fetches it once (≈ 132 MB, its sha256 checked) into
$REELY_VOICES or ~/.cache/reely/voices. Its 28 English speakers are VOICES (af_ = American female, am_ American male, bf_ /
bm_ British). The narration's audio is committed beside the scene file as always: a build never needs the model.

Two touches make the voice sound recorded rather than generated, both pure and seeded:
    breath(seed, sr, gain)        a soft inhale (shaped noise, 0.22–0.34 s) placed before a phrase that follows a pause
    room(x, sr, preset)           a small room on the whole track: a few early reflections and a short damped tail
                                  ('booth' RT60 0.18 s, wet 0.06 · 'room' 0.32 s, 0.10 · 'none')
"""
import hashlib
import os
import re
import shutil
import tarfile
import tempfile
import urllib.request
from pathlib import Path

import numpy as np

MODELS = {
    "kokoro": {
        "dir": "kokoro-int8-multi-lang-v1_0",
        "url": "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-int8-multi-lang-v1_0.tar.bz2",
        "sha256": "72c347230107ef8a31098ec4d468a605244beef5f1ed00db97efa13518800653",
        "size": 132353410,
        "about": "Kokoro-82M v1.0 (hexgrad), int8 — Apache-2.0; run by sherpa-onnx (Apache-2.0)",
        "license": "Apache-2.0",
    },
}
# Kokoro v1.0's English speakers, by their ids in voices.bin (the model's own speaker2id)
VOICES = ["af_alloy", "af_aoede", "af_bella", "af_heart", "af_jessica", "af_kore", "af_nicole", "af_nova", "af_river", "af_sarah",
          "af_sky", "am_adam", "am_echo", "am_eric", "am_fenrir", "am_liam", "am_michael", "am_onyx", "am_puck", "am_santa",
          "bf_alice", "bf_emma", "bf_isabella", "bf_lily", "bm_daniel", "bm_fable", "bm_george", "bm_lewis"]
DEFAULT_VOICE = "af_heart"
ROOMS = {"booth": {"rt60": 0.18, "wet": 0.06, "early": [(0.0031, 0.32), (0.0057, 0.22), (0.0089, 0.15)]},
         "room": {"rt60": 0.32, "wet": 0.10, "early": [(0.0047, 0.35), (0.0083, 0.26), (0.0131, 0.18), (0.0172, 0.12)]},
         "none": None}


def check_voice(voice):
    """None when `voice` is a Kokoro speaker, else the line that says so (with the nearest name)."""
    if voice in VOICES:
        return None
    import difflib
    near = difflib.get_close_matches(str(voice), VOICES, 1, 0.5)
    return f"no Kokoro voice {voice!r}" + (f" — did you mean {near[0]!r}?" if near else "") + " (`reely voices list` names them)"


def espeak_for(voice):
    """The espeak-ng voice that drafts a Kokoro speaker: the accent and a female or male variant (af_heart → en-us+f3)."""
    if voice in VOICES:
        return ("en-gb" if voice[0] == "b" else "en-us") + ("+f3" if voice[1] == "f" else "+m3")
    return voice


class VoiceMissing(RuntimeError):
    pass


def voices_dir():
    return Path(os.environ.get("REELY_VOICES") or (Path.home() / ".cache" / "reely" / "voices"))


def model_dir(name="kokoro"):
    return voices_dir() / MODELS[name]["dir"]


def installed(name="kokoro"):
    d = model_dir(name)
    return (d / "model.int8.onnx").is_file() and (d / "voices.bin").is_file()


def install(name="kokoro", say=print, src=None):
    """Download (or take `src`, a local copy of the archive), check its sha256, unpack into voices_dir(). → the model's folder."""
    m = MODELS[name]
    dest = voices_dir()
    dest.mkdir(parents=True, exist_ok=True)
    if installed(name):
        say(f"✓ {name} is installed: {model_dir(name)}")
        return model_dir(name)
    with tempfile.TemporaryDirectory(prefix="reely-voice-", dir=str(dest)) as tmp:
        arc = Path(tmp) / "model.tar.bz2"
        if src:
            shutil.copyfile(src, arc)
        else:
            say(f"  downloading {name} ({m['size'] / 1e6:.0f} MB) — {m['about']}")
            with urllib.request.urlopen(m["url"], timeout=120) as r, open(arc, "wb") as f:
                shutil.copyfileobj(r, f, 1 << 20)
        h = hashlib.sha256()
        with open(arc, "rb") as f:
            for block in iter(lambda: f.read(1 << 20), b""):
                h.update(block)
        if h.hexdigest() != m["sha256"]:
            raise RuntimeError(f"{name}: the archive's sha256 is {h.hexdigest()}, expected {m['sha256']} — not installed")
        with tarfile.open(arc, "r:bz2") as t:
            root = Path(tmp).resolve()
            for member in t.getmembers():  # nothing may land outside the folder
                if not (root / member.name).resolve().is_relative_to(root) or member.issym() or member.islnk():
                    raise RuntimeError(f"{name}: unsafe path in the archive: {member.name}")
            t.extractall(tmp, **({"filter": "data"} if hasattr(tarfile, "data_filter") else {}))
        if model_dir(name).exists():
            shutil.rmtree(model_dir(name))
        shutil.move(str(Path(tmp) / m["dir"]), str(model_dir(name)))
    say(f"✓ {name} installed: {model_dir(name)}")
    return model_dir(name)


# ── what the neural voice is given to read ─────────────────────────────────
ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()
ORD = {"one": "first", "two": "second", "three": "third", "five": "fifth", "eight": "eighth", "nine": "ninth", "twelve": "twelfth"}
SYMBOLS = [("°C", " degrees Celsius"), ("°F", " degrees Fahrenheit"), ("°", " degrees"), ("%", " percent"), ("×", " times "),
           ("&", " and "), ("+", " plus "), ("=", " equals "), ("~", " about ")]


def say_number(n):
    """An integer in words: 206 → 'two hundred and six' (British-style 'and', as the voice reads it naturally)."""
    n = int(n)
    if n < 0:
        return "minus " + say_number(-n)
    if n < 20:
        return ONES[n]
    if n < 100:
        return TENS[n // 10] + ("-" + ONES[n % 10] if n % 10 else "")
    if n < 1000:
        return ONES[n // 100] + " hundred" + (" and " + say_number(n % 100) if n % 100 else "")
    for k, name in ((10 ** 12, "trillion"), (10 ** 9, "billion"), (10 ** 6, "million"), (1000, "thousand")):
        if n >= k:
            rest = n % k
            return say_number(n // k) + " " + name + ((" and " if rest < 100 else " ") + say_number(rest) if rest else "")
    return str(n)


def say_year(n):
    """A year read in pairs: 1969 → 'nineteen sixty-nine', 2026 → 'twenty twenty-six', 2005 → 'two thousand and five'."""
    hi, lo = divmod(n, 100)
    if 2000 <= n < 2010:
        return say_number(n)
    if lo == 0:
        return say_number(hi) + " hundred"
    return say_number(hi) + " " + (("oh " + ONES[lo]) if lo < 10 else say_number(lo))


def ordinal(words):
    last = words.split(" ")[-1].split("-")[-1]
    o = ORD.get(last) or (last[:-1] + "ieth" if last.endswith("y") else last + "th")
    return words[: len(words) - len(last)] + o


LETTERS = dict(zip("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "ay bee see dee ee eff gee aitch eye jay kay el em en oh pee cue ar ess tee you vee double-you ex why zee".split()))
# initialisms are spelled letter by letter; an all-caps word that is not one (WHY, NASA, LASER) is read as a word
INITIALISMS = set("""AI API ATM BBC CD CEO CIA CNN CPU CSS DIY DJ DNA DVD EU FAQ FBI GDP GPS GPU HD HIV HR HTML HTTP IBM ID IQ IT KO LCD LED
    MIT MRI NBA NFL NFT NHS NYC PC PDF PR RNA SMS SOS TV UFO UK UN URL US USA USB UV VIP VR""".split())
ABBREV = {"dr.": "Doctor", "mr.": "Mister", "mrs.": "Missus", "ms.": "Miz", "prof.": "Professor", "vs.": "versus", "vs": "versus", "etc.": "et cetera",
          "e.g.": "for example", "i.e.": "that is", "approx.": "approximately", "no.": "number", "st.": "Saint", "jr.": "Junior", "sr.": "Senior", "ok": "okay"}
# units glued to a number (5km) or standing alone where the letters can be nothing else: (singular, plural)
UNITS = {"km": ("kilometre", "kilometres"), "cm": ("centimetre", "centimetres"), "mm": ("millimetre", "millimetres"), "kg": ("kilogram", "kilograms"),
         "mg": ("milligram", "milligrams"), "ml": ("millilitre", "millilitres"), "mph": ("mile per hour", "miles per hour"),
         "km/h": ("kilometre per hour", "kilometres per hour"), "m/s": ("metre per second", "metres per second"), "kWh": ("kilowatt hour", "kilowatt hours"),
         "kW": ("kilowatt", "kilowatts"), "GB": ("gigabyte", "gigabytes"), "MB": ("megabyte", "megabytes"), "TB": ("terabyte", "terabytes"),
         "Hz": ("hertz", "hertz"), "kHz": ("kilohertz", "kilohertz"), "MHz": ("megahertz", "megahertz"), "GHz": ("gigahertz", "gigahertz"),
         "ms": ("millisecond", "milliseconds"), "fps": ("frame per second", "frames per second"), "dB": ("decibel", "decibels"),
         "m": ("metre", "metres"), "g": ("gram", "grams"), "l": ("litre", "litres"),
         "ft": ("foot", "feet"), "lb": ("pound", "pounds"), "oz": ("ounce", "ounces"), "px": ("pixel", "pixels")}
GLUED_ONLY = {"m", "g", "l", "ms", "ft", "lb", "oz"}  # alone these are words or letters, not units
SCALE = {"k": "thousand", "K": "thousand", "M": "million", "B": "billion", "bn": "billion", "T": "trillion"}
MONEY = {"$": ("dollar", "dollars", "cent", "cents"), "€": ("euro", "euros", "cent", "cents"), "£": ("pound", "pounds", "penny", "pence")}
NUM = r"\d+(?:,\d{3})*(?:\.\d+)?"


def spell(letters):
    """An initialism letter by letter: 'DNA' → 'dee en ay'."""
    return " ".join(LETTERS[c] for c in letters.upper() if c in LETTERS)


def _cardinal(raw):
    """A written number in words: '3.5' → 'three point five', '1,200' → 'one thousand two hundred'."""
    raw = raw.replace(",", "")
    if "." in raw:
        whole, frac = raw.split(".", 1)
        return say_number(int(whole or 0)) + " point " + " ".join(ONES[int(d)] for d in frac)
    return say_number(int(raw))


def _plain(raw):
    """A bare number as it is read: a year in pairs (1969), else the cardinal."""
    if re.fullmatch(r"\d{4}", raw) and 1100 <= int(raw) <= 2099:
        return say_year(int(raw))
    return _cardinal(raw)


def speakable(token):
    """
    One token of the script as the neural voice should read it — the voice skips what its lexicon lacks, so everything
    that is not a word is spelled out:
      numbers    '206' → 'two hundred and six' · '3.5' → 'three point five' · '−5' → 'minus five' · '1.5M' → 'one point five million'
      years      '1969,' → 'nineteen sixty-nine,' · '2005' → 'two thousand and five' · '1960s' → 'nineteen sixties' · "'90s" → 'nineties'
      ordinals   '21st' → 'twenty-first' · fractions '3/4' → 'three quarters' · times '3:30' → 'three thirty'
      money      '$5' → 'five dollars' · '$3.50' → 'three dollars fifty' · '$2.5M' → 'two point five million dollars' · '€1' · '£20'
      percent, degrees, symbols   '3.5%' → 'three point five percent' · '40°C' → 'forty degrees Celsius' · '40×' · '#1' → 'number one'
      ranges     '10–20' → 'ten to twenty' · '1990–2000' → 'nineteen ninety to two thousand' · '5–10%' → 'five to ten percent'
      units      '5km' → 'five kilometres' · '1kg' → 'one kilogram' · '60km/h' · a lone 'km' 'kg' 'GB' 'kHz'
      acronyms   'DNA' → 'dee en ay' · 'USA.' · 'H2O' → 'aitch two oh' · '3D' → 'three dee' · NASA, LASER and WHY stay words
      abbreviations   'Dr.' → 'Doctor' · 'vs.' → 'versus' · 'e.g.' → 'for example' · 'etc.' → 'et cetera'
    Stars are dropped; the punctuation around the token is kept.
    """
    t = token.replace("*", "")
    m = re.fullmatch(r"([\"'“‘(]*)(.*?)([\"'”’).,!?;:…]*)", t, re.S)
    lead, core, trail = m.groups()
    if core.endswith(("'", "’")) is False and lead.endswith(("'", "‘", "’")) and re.fullmatch(r"\d0s", core):  # '90s
        lead = lead[:-1]
        core = "19" + core
        y = say_year(int(core[:4])).split(" ", 1)[1]
        return lead + (y[:-1] + "ies" if y.endswith("y") else y + "s") + trail
    low = (core + trail).lower()
    for ab, full in ABBREV.items():  # the full stop belongs to the abbreviation: 'Dr.' — but 'etc.,' keeps its comma
        if ab.endswith(".") and low.startswith(ab) and re.fullmatch(r"[\"'”’),!?;:…]*", (core + trail)[len(ab):]):
            return lead + full + (core + trail)[len(ab):]
        if not ab.endswith(".") and core.lower() == ab and (core.isupper() or ab == "vs"):
            return lead + full + trail
    core = _core(core)
    return re.sub(r"\s+", " ", lead + core + trail).strip()


def _unit(n_raw, unit):
    one = n_raw.replace(",", "") in ("1", "1.0")
    return UNITS[unit][0 if one else 1]


def _core(t):
    """speakable()'s middle: the token without the punctuation around it."""
    if not t:
        return t
    if t in UNITS and t not in GLUED_ONLY:
        return UNITS[t][1]
    if re.fullmatch(r"(?:[A-Z]\.){2,}|(?:[A-Z]\.)+[A-Z]", t):  # U.S.
        return spell(t)
    if re.fullmatch(r"[A-Z]{2,6}s?", t):  # an initialism — or a word in capitals
        base = t[:-1] if t.endswith("s") else t
        if base in INITIALISMS or not re.search(r"[AEIOUY]", base):
            return spell(base) + ("s" if t.endswith("s") else "")
        return t
    if re.fullmatch(r"(?:[A-Z]+\d+)+[A-Z]*|\d+[A-Z]{1,2}", t) and not re.fullmatch(NUM + r"[MBT]", t):  # H2O, CO2, MP3, 3D, 5G
        return " ".join(spell(p) if p.isalpha() else say_number(int(p)) for p in re.findall(r"[A-Z]+|\d+", t))
    m = re.fullmatch(r"(\d{1,2}):(\d{2})", t)  # a time of day
    if m and int(m.group(1)) <= 24 and int(m.group(2)) < 60:
        h, mi = int(m.group(1)), int(m.group(2))
        return say_number(h) + (" o'clock" if mi == 0 else " oh " + ONES[mi] if mi < 10 else " " + say_number(mi))
    m = re.fullmatch(r"(\d{1,3})/(\d{1,3})", t)  # a fraction
    if m:
        n, d = int(m.group(1)), int(m.group(2))
        if (n, d) == (24, 7):
            return "twenty-four seven"
        if d == 2:
            return say_number(n) + (" half" if n == 1 else " halves")
        if d == 4:
            return say_number(n) + (" quarter" if n == 1 else " quarters")
        if d > 2:
            return say_number(n) + " " + ordinal(say_number(d)) + ("" if n == 1 else "s")
    m = re.fullmatch(r"#(\d+)", t)
    if m:
        return "number " + say_number(int(m.group(1)))
    m = re.fullmatch(r"[x×](" + NUM + r")|(" + NUM + r")x", t)  # ×2, 10x
    if m:
        return _cardinal(m.group(1) or m.group(2)) + " times"
    cur = "".join(re.escape(c) for c in MONEY)
    m = re.fullmatch(r"([" + cur + r"])(" + NUM + r")(bn|[kKMBT])?", t)  # money
    if m:
        one, many, cent, cents = MONEY[m.group(1)]
        raw, scale = m.group(2).replace(",", ""), m.group(3)
        if scale:
            return _cardinal(raw) + " " + SCALE[scale] + " " + many
        if re.fullmatch(r"\d+\.\d{2}", raw):
            whole, frac = raw.split(".")
            w, f = int(whole), int(frac)
            if not w:
                return say_number(f) + " " + (cent if f == 1 else cents)
            return say_number(w) + " " + (one if w == 1 else many) + ("" if not f else " " + say_number(f))
        return _cardinal(raw) + " " + (one if raw == "1" else many)
    m = re.fullmatch(r"([−-]?)(" + NUM + r")[–—-](" + NUM + r")(.*)", t)  # a range, with what follows the second number
    if m and "." not in m.group(4)[:1]:
        rest = _core("0" + m.group(4))[len("zero"):] if m.group(4) else ""
        if rest is not None and not re.search(r"\d", rest):
            a, b = m.group(2), m.group(3)
            if True:
                return ("minus " if m.group(1) else "") + _plain(a) + " to " + _plain(b) + rest
    for a, b in SYMBOLS:
        t = t.replace(a, b)
    t = re.sub(r"(?<![\w.])[−](?=\d)|^-(?=\d)", "minus ", t)

    def num(m):
        raw, suf = m.group(1).replace(",", ""), m.group(2) or ""
        if suf in SCALE and suf != "K":
            return _cardinal(raw) + " " + SCALE[suf]
        if suf in UNITS:
            return _cardinal(raw) + " " + _unit(raw, suf)
        if "." in raw:
            return _cardinal(raw)
        n = int(raw)
        if suf.lower() in ("st", "nd", "rd", "th"):
            return ordinal(say_number(n))
        if suf.lower() == "s" and 1100 <= n <= 2099 and n % 10 == 0:  # the 1960s
            y = say_year(n)
            return y[:-1] + "ies" if y.endswith("y") else y + "s"
        if suf.lower() == "s" and 20 <= n <= 90 and n % 10 == 0:  # in her 30s
            return TENS[n // 10][:-1] + "ies"
        if 1100 <= n <= 2099 and "," not in m.group(1) and len(raw) == 4:
            return say_year(n)
        return say_number(n)
    units = "|".join(sorted((re.escape(u) for u in list(UNITS) + list(SCALE)), key=len, reverse=True))
    t = re.sub(r"(?<![\w.])(\d+(?:,\d{3})*(?:\.\d+)?)(st|nd|rd|th|" + units + r"|s)?(?![\w])", num, t)
    return re.sub(r"\s+", " ", t).strip()


IPA_TO_KOKORO = [("dʒ", "ʤ"), ("tʃ", "ʧ"), ("eɪ", "A"), ("aɪ", "I"), ("oʊ", "O"), ("əʊ", "O"), ("aʊ", "W"), ("ɔɪ", "Y"),
                 ("ɝ", "ɜɹ"), ("r", "ɹ"), ("ɐ", "ə"), ("ᵻ", "ɪ"), ("ː", ""), ("ɬ", "l"), ("ʔ", "")]


def lexicon_entry(word, tokens):
    """A word the voice's lexicon lacks, phonemised by espeak-ng (IPA) and written in Kokoro's symbols; None if it cannot be."""
    import shutil
    import subprocess
    exe = shutil.which("espeak-ng") or shutil.which("espeak")
    if not exe:
        return None
    r = subprocess.run([exe, "-q", "--ipa", "-v", "en-us", "--", word], capture_output=True, text=True)
    ipa = "".join(r.stdout.split())
    for a, b in IPA_TO_KOKORO:
        ipa = ipa.replace(a, b)
    syms = [c for c in ipa if c in tokens]
    return " ".join(syms) if syms else None


def blend_key(b):
    """A blend of speakers { name: weight } as one name: 'af_heart·70+af_bella·30'."""
    total = float(sum(b.values())) or 1.0
    return "+".join(f"{v}·{round(100 * w / total)}" for v, w in sorted(b.items(), key=lambda e: (-e[1], e[0])))


class Kokoro:
    """
    The Kokoro voice: say(text) → (float32 samples, 24000). `words`: every word it will read (after speakable()) — one
    its lexicon lacks is phonemised by espeak-ng into a lexicon of this voice's own (the voice would skip it otherwise).
    """

    def __init__(self, voice=DEFAULT_VOICE, speed=1.0, threads=None, words=(), blends=()):
        if check_voice(voice):
            raise ValueError(check_voice(voice))
        if not installed():
            raise VoiceMissing("the Kokoro model is not installed: run `reely voices install kokoro` (≈ 132 MB, once)")
        try:
            import sherpa_onnx
        except ImportError:
            raise VoiceMissing("the neural voice needs sherpa-onnx: pip install sherpa-onnx")
        d = str(model_dir())
        lexicon, self.added = d + "/lexicon-us-en.txt", {}
        if words:
            import re
            known = set()
            with open(lexicon, encoding="utf-8") as f:
                for line in f:
                    known.add(line.split(" ", 1)[0])
            tokens = set()
            with open(d + "/tokens.txt", encoding="utf-8") as f:
                for line in f:
                    if line.strip():
                        tokens.add(line.rsplit(" ", 1)[0] if line.count(" ") >= 1 and not line.startswith(" ") else " ")
            for w in sorted({re.sub(r"^[^\w']+|[^\w']+$", "", x.lower()) for x in " ".join(words).split()}):
                if w and w not in known:
                    e = lexicon_entry(w, tokens)
                    if e:
                        self.added[w] = e
            if self.added:
                self._tmp = tempfile.TemporaryDirectory(prefix="reely-lexicon-")
                lexicon = os.path.join(self._tmp.name, "lexicon.txt")
                with open(d + "/lexicon-us-en.txt", encoding="utf-8") as f, open(lexicon, "w", encoding="utf-8") as out:
                    out.write("".join(f"{w} {e}\n" for w, e in self.added.items()))
                    shutil.copyfileobj(f, out)
        voices, self.blends = d + "/voices.bin", {}
        if blends:  # a blend of speakers is a speaker of its own: its embedding the weighted mean of theirs, written over
            # the rows of speakers this voice never uses (the file holds more languages than English) in a copy of voices.bin
            table = np.fromfile(voices, dtype="<f4")
            rows = table.reshape(-1, 510 * 256) if table.size % (510 * 256) == 0 else None
            free = [] if rows is None else list(range(len(VOICES), len(rows)))
            for b in blends:
                key = blend_key(b)
                if key in self.blends:
                    continue
                bad = [v for v in b if check_voice(v)]
                if bad or not b or sum(b.values()) <= 0:
                    raise ValueError(check_voice(bad[0]) if bad else "a blend needs speakers and weights: { af_heart: 0.7, af_bella: 0.3 }")
                if not free:
                    raise ValueError("this voice file has no room for a blend of speakers — name one speaker instead")
                sid, total = free.pop(0), float(sum(b.values()))
                rows[sid] = sum(rows[VOICES.index(v)] * (w / total) for v, w in sorted(b.items()))
                self.blends[key] = sid
            if self.blends:
                if not hasattr(self, "_tmp"):
                    self._tmp = tempfile.TemporaryDirectory(prefix="reely-lexicon-")
                voices = os.path.join(self._tmp.name, "voices.bin")
                rows.astype("<f4").tofile(voices)
        k = sherpa_onnx.OfflineTtsKokoroModelConfig(model=d + "/model.int8.onnx", voices=voices, tokens=d + "/tokens.txt",
                                                     data_dir=d + "/espeak-ng-data", lexicon=lexicon, dict_dir=d + "/dict")
        cfg = sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(kokoro=k, num_threads=threads or min(4, os.cpu_count() or 2)))
        self.tts = sherpa_onnx.OfflineTts(cfg)
        self.voice, self.sid, self.speed = voice, VOICES.index(voice), float(speed)
        self.label = f"kokoro {voice}" + (f" ×{self.speed:g}" if self.speed != 1 else "") + " (Kokoro-82M v1.0, Apache-2.0)"

    def say(self, text, voice=None, speed=None):
        """`voice`: another of VOICES for this call (one model, every speaker), or a blend given to __init__; `speed`: × this voice's."""
        sid = self.sid if voice is None else self.blends[blend_key(voice)] if isinstance(voice, dict) else VOICES.index(voice)
        a = self.tts.generate(text, sid=sid, speed=self.speed * (speed or 1.0))
        return np.asarray(a.samples, dtype=np.float32), a.sample_rate


def _rng(seed):
    return np.random.default_rng(np.uint64(abs(int(seed)) % (2 ** 63)))


def _onepole(x, a):
    """y[n] = (1 − a)·x[n] + a·y[n−1], run in blocks (numpy has no recursive filter)."""
    from itertools import accumulate
    return np.fromiter(accumulate(x * (1 - a), lambda y, v: v + a * y), dtype=np.float64, count=len(x))


def breath(seed, sr, gain=0.035):
    """A soft inhale: noise through a breathy band (≈ 600–3500 Hz), a quick rise and a long fall, 0.22–0.34 s. Pure."""
    r = _rng(seed)
    dur = 0.22 + 0.12 * r.random()
    n = int(sr * dur)
    x = r.standard_normal(n)
    lo = _onepole(x, np.exp(-2 * np.pi * 3500 / sr))
    band = lo - _onepole(lo, np.exp(-2 * np.pi * 600 / sr))
    t = np.linspace(0, 1, n)
    env = np.sin(np.pi * np.minimum(1, t / 0.35) / 2) ** 2 * (1 - t) ** 1.6
    y = band * env
    return (y / (np.abs(y).max() + 1e-9) * gain).astype(np.float64)


def room(x, sr, preset="booth", seed=7):
    """The track in a small room: early reflections and a short damped tail mixed under the dry voice. Pure."""
    spec = ROOMS.get(preset)
    x = np.asarray(x, dtype=np.float64)
    if not spec or not len(x):
        return x
    r = _rng(seed)
    n = int(sr * spec["rt60"] * 1.2)
    t = np.arange(n) / sr
    tail = r.standard_normal(n) * 10 ** (-3 * t / spec["rt60"])  # −60 dB at rt60
    tail = _onepole(tail, np.exp(-2 * np.pi * 4000 / sr))  # walls absorb the highs
    tail[: int(sr * 0.012)] *= np.linspace(0, 1, int(sr * 0.012))
    ir = tail / (np.sqrt((tail ** 2).sum()) + 1e-9) * 0.6
    for d, g in spec["early"]:
        ir[int(d * sr)] += g
    size = 1 << int(np.ceil(np.log2(len(x) + n)))
    wet = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[: len(x)]
    return x * (1 - spec["wet"]) + wet * spec["wet"] * 4
