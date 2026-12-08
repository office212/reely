# Command-line options

Every option of the scripts behind `reely` (`reely build / check / render / qa` pass their options straight through).
For the new commands — `preview`, `qa`, `real`, `new`, `narrate` (`--grid beat|bar`), `dev`, `catalog`, `beats` (`--snap`,
`--plot`, `--click`, `--tempo`, `--meter`, `--mix`), `loopqa` (`--pairs N`, `--no-audio`), `analyze` (`--out`, `--fps`, `--columns N`, `--mix-only`, `--chrome`), `tension` (`--step S`, `--no-audio`, `--out`, `--chrome`), `judge` (`--proxy FILE`, `--bar FILE`, `--no-render`, `--fresh`, `--workers N`, `--out`, `--json`, `--chrome`), `perfect` (`--dry-run`, `--passes N`, `--undo`, `--bar`, `--workers N`, `--out`, `--chrome`), `concepts` (`--n 1…6`, `--seed N`, `--deliver T`, `--ledger FILE`, `--json`, `--scaffold NAME --pick K [--force]`), `direct` (`--deliver T`, `--proxy-only`, `--estimate`, `--passes N`, `--bar FILE`, `--ledger FILE`, `--workers N`, `--out`, `--chrome`), `fingerprint` (`--check`, `--add`, `--baseline`, `--force`, `--ledger FILE`, `--json`, `--chrome`), `reverse` (`--out`, `--force`, `--show`, `--foreign`, `--title`), `colorscript` (`--frames N` 2…48, default 12, `--out DIR`, `--chrome`), `eyetrace` (`--jump 0.45`, `--fps 8`, `--peaks 3`, `--seconds 1.5`, `--out`, `--chrome`), `variants` (`--n 6`, `--axes style,palette,hook,pace,music,tension`, `--seed N`, `--judge`, `--no-original`, `--pick K|best`, `--workers N`, `--chrome`), `poster` (`--at TIME`, `--per-scene N`, `--out`, `--chrome`), `encode` (`--to whatsapp|tiktok|reels|shorts|<N>MB`, `--poster [PNG]`, `--preset`, `--out`), `style` (`invent --seed N [--name x]`, `breed a b [--seed N]`, `sheet <name>`, `show`, `list`, `check`), `showreel` (`--only 03,07`, `--list`, `--workers N`, `--chrome`), `studio` (`--port 4180`, `--host 127.0.0.1`, `--videos DIR`, `--open`), `narrate --groove beat|half` (`--stretch` with a finished recording), `selftest` — run `./reely <command> --help`;
`--plot`, `--click`, `--tempo`, `--meter`, `--mix`), `loopqa` (`--pairs N`, `--no-audio`), `analyze` (`--out`, `--fps`, `--columns N`, `--mix-only`, `--chrome`), `tension` (`--step S`, `--no-audio`, `--out`, `--chrome`), `judge` (`--proxy FILE`, `--bar FILE`, `--no-render`, `--fresh`, `--workers N`, `--out`, `--json`, `--chrome`), `perfect` (`--dry-run`, `--passes N`, `--undo`, `--bar`, `--workers N`, `--out`, `--chrome`), `concepts` (`--n 1…6`, `--seed N`, `--deliver T`, `--ledger FILE`, `--json`, `--scaffold NAME --pick K [--force]`), `direct` (`--deliver T`, `--proxy-only`, `--estimate`, `--passes N`, `--bar FILE`, `--ledger FILE`, `--workers N`, `--out`, `--chrome`), `fingerprint` (`--check`, `--add`, `--baseline`, `--force`, `--ledger FILE`, `--json`, `--chrome`), `reverse` (`--out`, `--force`, `--show`, `--foreign`, `--title`), `colorscript` (`--frames N` 2…48, default 12, `--out DIR`, `--chrome`), `eyetrace` (`--jump 0.45`, `--fps 8`, `--peaks 3`, `--seconds 1.5`, `--out`, `--chrome`), `variants` (`--n 6`, `--axes style,palette,hook,pace,music,tension`, `--seed N`, `--judge`, `--no-original`, `--pick K|best`, `--workers N`, `--chrome`), `poster` (`--at TIME`, `--per-scene N`, `--out`, `--chrome`), `encode` (`--to whatsapp|tiktok|reels|shorts|<N>MB`, `--poster [PNG]`, `--preset`, `--out`), `style` (`invent --seed N [--name x]`, `breed a b [--seed N]`, `sheet <name>`, `show`, `list`, `check`), `showreel` (`--only 03,07`, `--list`, `--workers N`, `--chrome`), `narrate --groove beat|half` (`--stretch` with a finished recording), `dev` (`--no-editor`; the editor writes the selected scene's fields into the file), `shard plan` (`--n N`, `--costs JSON`, `--fps`, `--json`), `cache` (`export --out F.tar [--scenes]`, `import F.tar…`, `ls`; `--proxy`, `--cache-dir`, `--name`), `selftest` — run `./reely <command> --help`;
`record.py` also takes `--no-script` (leave the director's script out of the mp4), `--no-cache`, `--workers` and `--quality ultra|full|draft|preview` (see [recording-and-qa.md](recording-and-qa.md)).

**`build.py <scene.js>`**

| option | effect |
|---|---|
| `--style NAME` | override `//@style` and render the same scenes in another style |
| `--palette NAME` | apply a named palette from `palettes.json`, `key=value` overrides, or `none` for the style's own colours |
| `--name NAME` | output folder name (default: the scene file name) |
| `--out DIR` | output root (default: `./out`) |
| `--no-validate` | skip the Node structural check |

**`record.py <scene.js | index.html>`**

| option | effect |
|---|---|
| `--scenes 3,7-8` | re-render only these scenes; other segments are reused |
| `--resume` | after an interruption, render only the missing segments |
| `--shard K/N` · `--costs JSON` | render only shard K's scenes of an N-machine plan into the scene cache (shard 1 also bounces the soundtrack); `--costs`: balance by measured seconds |
| `--merge SRC…` | assemble from other machines' scene caches (tars of `reely cache export`, `out/<name>/` or cache folders): segments whose fingerprint is this build's, nothing rendered, a missing scene fails |
| `--cache-dir DIR` | the scene cache in DIR instead of `out/<name>/.record` (`.proxy`) |
| `--workers N` | parallel browsers (default: CPUs the process may use, max 4) |
| `--fps N` | frame rate (default 24) |
| `--crf N` · `--preset P` | H.264 quality (defaults: 18, `medium`; with `--proxy`: 26, `veryfast`) |
| `--proxy` | a quick look: 540×960, drawn at half scale by the engine itself, a fast encode → `out/<name>/<name>.proxy.mp4` and `proxy.latest.json`, with its own scene cache (`.proxy/`, apart from the full record's `.record/`); what `reely judge` measures |
| `--capture raw` · `--capture png` · `--jpeg` | frames straight to ffmpeg (default, fastest) · screenshot to PNG · JPEG q92 |
| `--stage3d auto` · `full` · `draft` | 3D tier for the GPU styles (default `auto`: full quality on a GPU, half-resolution draft on a software renderer) |
| `--gpu` | render on the real GPU: much faster for the 3D styles, pixels may differ slightly between machines |
| `--no-audio` · `--keep-frames` | skip the soundtrack · keep every frame as an image file (implies `--capture png` unless JPEG is chosen) |
| `--stems` | also write each bus alone beside the mp4: `<name>.music.wav` `.fx.wav` `.voice.wav` `.bed.wav`, at the mix's gain and before its limiter (they sum to the mix); not with `--no-audio` or `--scenes` |
| `--style` · `--palette` · `--name` · `--out` · `--chrome` | style override · palette · folder name · output mp4 · browser binary |

**`sheet.py <index.html | scene.js>`** (a scene file is built first, like `record.py`)

| option | effect |
|---|---|
| `--times 1,2.5,9` · `--every N` | pick timestamps, or one frame every N seconds (default: the poster frame t = 0, then four per scene: mid-transition, while the title animates, early, late; the first two sooner in a scene under 3.5 s) |
| `--cols N` · `--thumb PX` | sheet layout (defaults: 8 columns for the default set — the poster frame first, then four per scene — else 6; 270 px thumbnails) |
| `--bench N` | warm frames timed per timestamp (default 6) |
| `--no-live` | skip the half-resolution timings (where the live player's governor settles) |
| `--full DIR` | also save full-size PNG stills |
| `--strict` | exit 1 when any frame is over budget at full resolution |
| `--cost N` · `--no-cost` | encoding-cost estimate: runs of three adjacent frames measured per scene (default 7; a 3D style on a CPU: 0) · skip it |
| `--no-verify` | skip the determinism re-check |
| `--stage3d auto` · `full` · `draft` | 3D tier, as in `record.py` |
| `--style` · `--palette` | (scene file input) style and palette overrides |
| `--gpu` · `--chrome` · `--out` | time on the real GPU · browser binary · sheet path (default: `sheet.latest.png` next to the page) |

Exit code 1 on page errors or a determinism failure, and on budget overruns with `--strict`.

**`styles.py`**

| option | effect |
|---|---|
| `--styles a,b` | check only these styles (default: all 18) |
| `--palette NAME` | render every style in this palette (a name, or `key=value` pairs) |
| `--style NAME --palettes all` | one style in each palette (or a comma-separated list of palettes) → `out/palettes-<style>.png` |
| `--assign titles.txt` | one video title per line: print a different style for each; stops with an error instead of repeating one |
| `--with-palettes` | with `--assign`: also suggest a palette per video, cycling through `palettes.json` |
| `--scene FILE` | scene file to render (default: `videos/sky.scene.js`, which is style-agnostic) |
| `--times 5.4,43.9,74.6` | timestamps to render (those are the defaults) |
| `--cols N` · `--thumb PX` | sheet layout (defaults: 4 styles per row, 216 px thumbnails) |
| `--workers N` | parallel browsers (default 2) |
| `--gpu` · `--chrome` · `--out` | render on the real GPU · browser binary · sheet path (default: `out/styles.png`) |

Exit code 1 if any style fails to build, logs an error or is not deterministic.

**`node director.js "your topic" --scenes 12 --scene-duration 7.5`** prints the brief for a new video, with the arc for that many scenes.
