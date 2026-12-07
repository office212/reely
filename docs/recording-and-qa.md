# Recording cache and automatic QA

## Only what changed is rendered

Every scene has a fingerprint: its own definition, its length and words, the scene before it (which is
still on screen during the transition), the engine and style code, and the encode settings. `record.py`
keeps the finished segments, so the next run renders only the scenes whose fingerprint changed:

```
recording ice: 10 scenes, 6.35–8.6 s each = 73.25 s · 2 scene(s) to render · 385 frames @ 24 fps · …
  ↺ 8 scene(s) unchanged since the last record — reused: 1, 2, 3, 6, 7, 8, 9, 10   (--no-cache renders them again)
```

Editing the title of scene 4 re-rendered scenes 4 and 5 (33 s instead of 74 s for the whole video); a run
with nothing changed only bounces the sound and re-assembles. A scene written as data (title, say, block,
shot) depends on its own definition; a scene with code in it (`draw`, `setup`) also depends on the whole scene
file, because its functions may call helpers defined anywhere in it. `--no-cache` renders everything.

Every run ends with the render time of each scene, and writes the same as `out/<name>/render.latest.json`:

```
  scenes (wall time inside one of 4 parallel browsers)
     1   165 frames     22.8 s      138 ms/frame
     2   153 frames     13.3 s       87 ms/frame
     …
    slowest: scene 1 at 138 ms/frame
```

## The frame guard

**The frame guard** (stage 11). `record.py` measures every frame it captures, on the pixels it hands the encoder,
and fails the run (exit 1) on a frame that is black or one flat colour outside the first and last 0.6 s, or — in a WebGL
style — on the **NaN mark**: the realistic style's final pass paints a pixel whose light is not a number (a shader's 0 / 0,
which WebGL would write as black or a clamp would hide as a sparkle) exact magenta, a colour its gamut never lets a real
pixel reach. One line per run of broken frames names the scene, the time and the frames; `render.latest.json` has them
under `guard`; a broken scene's segment is kept out of the scene cache, so the next record renders it again
(`--no-guard`: a frame meant to be black). The finished file must be the build's length — its frame count, its
container, its sound and the bounced soundtrack — or the record fails. `reely golden` fails a target with a NaN mark in a
sample, and `reely check` reports one as a broken frame. `tests/bases.scene.js` puts one face of every character base
(Vitruvian, MakeHuman, sculpted, stylized) into every golden run and every selftest (`tests/browser/bases.py`: lit, in
frame, unmarked, the same hash in any order and after a rebuild, and a change to one scene moves only that scene's
frame and the fingerprints of it and the scene after it).

## Automatic QA: `reely qa`

`./reely qa videos/ice.scene.js` runs the page checks of `reely check` and then looks at the recorded file itself
(`--render` records it first when it is missing or older than the scene file):

| check | fails when |
|---|---|
| sheet, layout, overflow | `sheet.py --layout-strict`: text that does not fit, overlaps, low contrast, the app-covered strips, console errors, a non-deterministic frame — and now any sampled frame that is black, one flat colour or blown out |
| file | not 1080×1920, a frame count or length that is not the build's, no audio stream |
| black / flat / blown out | a frame of the mp4 is (almost) black outside the first and last half second, is one flat colour, or is clipped white |
| jump | the brightness jumps from one frame to the next in the middle of a scene |
| frozen (warning) | the picture does not change for 2 s or more |
| loudness | integrated loudness outside −16 ± 1 LUFS (EBU R128, measured on the file with ffmpeg); a mix whose true peak is above −1 dBTP; encoded audio that reaches full scale (AAC overshoots the mix by a few tenths of a dB — a warning from −0.4 dBTP) |
| silence (warning) | 2 s or more of silence |

Every finding names the scene and the time. The broken frames are put side by side in
`out/<name>/qa.broken.png`, the whole report is `out/<name>/qa.latest.json`, and the exit code is 1 on any error.

```
── recorded file: frames and loudness ──
  ✗ black: t=4.00s · the frame is black — 10 frames, 4.00–4.42 s
  ✗ loudness: integrated loudness is -24.7 LUFS — the target is -16 ± 1 (Shorts, Reels and TikTok turn other levels up or down)
```
