//@title Short Beats
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=tense key=D tempo=96 arp=on sub=on
//@narration short_beats.narration.json
//
// expect: ok
//
// A countdown of directed short beats, then one full-length scene. Scenes may last 1.5–60 s; one under 2.5 s builds with
// a one-line warning ("intentional short beat? fine — otherwise merge it"). What makes a beat short is its narration
// pace, set next to `say`: `pace: 'tight'` (lead 0.15 s, tail 0.1 s) or `lead` / `tail` in seconds — `reely narrate`
// reads them and writes them into the manifest, and the build refuses a manifest timed for another pace.
//   scene 1  'tight': the word alone would take 0.9 s, so the scene is held to the 1.5 s minimum (a title card)
//   scene 2  its own lead and tail (a title card)
//   scene 3  the default pace is already a short beat for one word; its block has no `at` (the default start scales)
//   scene 4  'tight' with a longer tail, entered by a hard cut: transition: { type: 'cut' }
//   scene 5  a full-length scene: nothing about it is scaled
// In a scene shorter than 3.5 s the cut, the title's entrance and a block's default start shrink in proportion
// (Reel.shortScale), so each beat is fully on screen for most of its life. The manifest beside this file was written by
// `reely narrate tests/short_beats.scene.js --estimate`. tests/browser/short_beats.py measures the frames.
(function () {
  'use strict';
  Reel.video({
    scenes: [
      { bg: 'night', title: '*Three*', say: 'Three.', pace: 'tight' },
      { bg: 'cool', title: '*Two*', say: 'Two.', lead: 0.3, tail: 0.9 },
      { bg: 'warm', title: '*One*', say: 'One.', block: { type: 'figure', object: 'bolt', label: 'almost' } },
      {
        bg: 'vivid',
        title: '*Stop*',
        say: 'Stop. Right there.',
        pace: 'tight',
        tail: 0.8,
        transition: { type: 'cut' },
        block: { type: 'figure', object: 'cross', label: 'a hard cut', at: '@stop' },
      },
      {
        bg: 'day',
        title: 'Room to *breathe*',
        say: 'Now the picture has time to breathe again.',
        block: { type: 'figure', object: 'sun', label: 'a full-length scene' },
      },
    ],
  });
})();
