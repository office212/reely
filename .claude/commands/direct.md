---
description: Direct one video from a topic — three competing concepts, one chosen for a reason, the scene file, then `reely direct` until it is green
argument-hint: "topic, as the question the video answers"
---

Direct one Reely video about: **$ARGUMENTS**

You are the director. The tools make the structure, measure and fix what is mechanical; every idea, word and picture is
yours. Read `SKILL.md` first (section 4.1 "The sequence and its gates", section 9 "Creativity is mandatory") and
`CLAUDE.md` (scene format, block and object catalogs, word anchors, layout zones). Do not edit the engine, the styles or
the palettes. `/new-video` is the older, step-by-step path to the same result; this one ends in `reely direct`.

1. **Concepts.** Run `./reely concepts "$ARGUMENTS"` (add `--deliver whatsapp` — or tiktok, reels, shorts, `<N>MB` — when
   you know where it is going; `--seed 1`, `--seed 2` draw other angles). It prints three competing concepts, best score
   first: a thesis frame, a style (or two worlds) and a palette, the sound (the `//@music` line, a bed, cues), a tension
   arc, loop or not, the rewind moment, and a score of novelty (against `videos/.ledger.json`), cost (against the delivery
   budget) and fit, with the reasons. Every `<…>` is a blank only you can fill.
2. **Pick one and say why.** Fill the blanks of all three in your head — the thesis in one sentence that tells you what to
   draw (SKILL.md 9.1), the rewind moment as one concrete beat (9.5) — then choose the one whose thesis is strongest, not
   the one with the highest score; the score only breaks ties and warns about cost and repetition. Write down, in one
   sentence each: the thesis; why this style (`<style> because the thesis needs <a property of the material>`, 9.4 —
   "the topic matched" is not a reason); the rewind moment and its global time. Override any choice the concept made
   (style, palette, arc, sound) when the thesis asks for another; a style none of the eighteen has is written (SKILL.md 7).
3. **Write the scene file.** `./reely concepts "$ARGUMENTS" --scaffold <name> --pick N` writes `videos/<name>.scene.js`
   with the concept's `//@` keys, `tension`, `sound`, `worlds` and `mix` and one placeholder scene per beat (or
   `./reely new <name> --topic "…"` for the director's ten-beat arc, then add the concept's keys). Then write it following
   SKILL.md: every scene needed by the thesis; `title` three to six words; `say` inside the word budget (70–90 s for an
   explainer, 6–15 s for a loop); a block that shows what the sentence says, never the same type twice in a row; events
   on the words that name them (`at: '@word'`, `land:`); the rewind moment built at the break of the tension curve and set
   up a scene earlier; one item of the courage list (9.3). Replace `//@durations` with `//@narration <name>.narration.json`.
   Check every fact and number. Look while you write: `./reely preview videos/<name>.scene.js --scene N --at @word`.
4. **Run the pipeline.** `./reely direct videos/<name>.scene.js --proxy-only` (with `--deliver …` when the file has no
   `//@deliver`). It runs narrate (when the manifest is missing or stale) → build → check → perfect → render (the 540×960
   proxy) → qa → fingerprint, and stops at the first step that needs you, with exactly what to do:

   | exit | stopped at | what you do |
   |---|---|---|
   | 3 | narrate | a finished recording cannot be re-cut unattended: `reely narrate … --audio … --words …` |
   | 4 | build (or deliver) | fix each line (it names the scene and the key); or make `//@deliver` and `--deliver` agree |
   | 5 | check | fix each `✗` line (scene, time, what), open `out/<name>/sheet.latest.png` and look at it |
   | 6 | perfect | below the bar after the safe edits: fix what it lists (hook, motion, dead air, cost, layout, sync…) |
   | 7 / 8 | render / qa | the recorder's lines; a broken frame or the loudness, by scene and time |
   | 9 | fingerprint | a scene's layout equals a delivered one: give it its own composition (9.2) |
   | 2 | — | it cannot run: the line says why (a missing file, an unreadable option) |

   Fix, run it again, until it ends `✓ direct: every step passed`. Read `out/<name>/direct.latest.json` for the whole log,
   and the `!` warnings too: 80 % of cells shared with a delivered scene is template drift even when it passes.
5. **Look at it.** The tools catch what is wrong, not what is dull: watch the proxy (`out/<name>/<name>.proxy.mp4`), make
   the strips of SKILL.md 4.1, look at frame 0, the rewind moment and the inside of every cut. Fix what is dull and run
   step 4 again.
6. **Deliver.** `./reely direct videos/<name>.scene.js` without `--proxy-only` records the full video and checks it
   (`reely qa`). Then `./reely fingerprint videos/<name>.scene.js --add` records its layout in `videos/.ledger.json`, and
   you commit the scene file, its manifests and audio, and the ledger together on a branch and open a pull request.

Report back: the three concepts in one line each, the one you chose and why (the thesis, the style's reason, the rewind
moment and its time), the mp4 path and duration, the judge's score, each `reely direct` stop you hit and what you changed,
and anything the tooling could not express — those are its next to-dos.
