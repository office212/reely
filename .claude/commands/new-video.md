---
description: Build one complete 70–90 s vertical video on a topic, using only the Reely tooling
argument-hint: "topic, as the question the video answers"
---

Make one complete Reely video about: **$ARGUMENTS**

Read `CLAUDE.md` first (scene format, block catalog, object catalog, word anchors, layout zones). Use blocks and
library objects only; reach for a raw `draw(ctx, S)` only for a moment no block can express, and then use `S.text`
/ `S.obj` / `S.mark` inside it so the layout QA still sees it. Do not edit the engine, the styles or the palettes.

If the topic calls for a realistic picture (an animal, the body, a place) and its subject is in the realistic catalog
(`./reely real`), scaffold with `--style realistic`: each scene then has a `shot` (a sentence such as
`'penguin on snow at dawn, snow falling, slow push-in'`) instead of, or under, its block; skip the actor; look at
single frames with `./reely preview videos/<name>.scene.js --scene N` while you write, and rehearse the record
with `--quality draft` before the full one (about an hour on a CPU). See "Realistic videos" in `CLAUDE.md`.

Work through the pipeline in order. Do not skip a step, and do not stop before the mp4 exists.

1. **Topic → script.** Pick a short file name `<name>` (one or two lowercase words). Run
   `./reely new <name> --topic "$ARGUMENTS"`. It scaffolds `videos/<name>.scene.js` with ten scenes on the
   director's arc (hook, curiosity, four explanation beats, turn, reframe, payoff, closer), each with its brief and
   word budget as a comment, and picks a style and a palette. Check the facts you are about to state; every number
   in the video must be true.
2. **Write the scenes.** For every scene write `title` (three to six words, the key word between `*asterisks*`),
   `say` (one or two spoken sentences inside the word budget — the whole video should land between 70 and 90 s) and
   one `block` from the catalog that shows what the sentence says. Use at least five different block types across
   the video, and never the same type twice in a row. Anchor events to the words that name them
   (`at: '@molecules'`), not to seconds. Put the actor in three or four scenes (always the first and the last).
3. **Narration + word timings.** Run `./reely narrate videos/<name>.scene.js` (add `--tts-cmd` or
   `--audio … --words …` if a production voice is configured; plain espeak-ng is a draft voice). Read its table:
   total 70–90 s, no scene under 4 s or over 10 s. If it is off, edit the `say` lines and narrate again.
4. **Build.** `./reely build videos/<name>.scene.js`. Fix every reported problem (an unknown block parameter, a
   word anchor that matches nothing, text that changed since the narration was recorded).
5. **QA sheet.** `./reely check videos/<name>.scene.js --no-live`. It must end with zero `✗` lines: no console
   errors, deterministic, and no layout errors. Then open `out/<name>/sheet.latest.png` and look at it yourself:
   every scene must read at a glance, nothing may look empty or cramped, and no two neighbouring scenes may look alike.
6. **Fix.** For each failure the check names the scene, the time and what is wrong — shorten a label, move the
   actor, switch `slot`, pick another block — then repeat steps 4–5 (step 3 too if a `say` line changed).
   Stop iterating only when the check is clean and the sheet looks right.
7. **Record.** `./reely render videos/<name>.scene.js`. Confirm the summary: 1080×1920, the expected duration,
   an audio stream near −16 LUFS, no page errors.
8. **QA the file.** `./reely qa videos/<name>.scene.js --no-sheet`. It must end with `QA passed`: no black, flat
   or blown-out frame, no brightness jump inside a scene, loudness at −16 ± 1 LUFS with the mix's true peak ≤ −1 dBTP.

Report back: the mp4 path, duration, the style and palette, which blocks each scene uses, and anything you had to
work around (a missing object, a block that could not express an idea) — those are the tooling's next to-dos.
Commit the scene file, the narration manifest and its audio together on a branch and open a pull request.
