//@title Anchor Errors
//@bg #0d1b2a
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=D tempo=96 arp=on sub=on
//@narration anchor_orders.narration.json
//
// expect: build-error scene 1 block 1 (figure).at: cannot read the anchor "@ice+0.3#2" — the offset +0.3 must come last — did you mean '@ice#2+0.3'?
// expect: build-error scene 1 block 1 (figure).badgeAt: cannot read the anchor "@lighter.ends" — '.ends' is not a modifier (there are '.end' and '.start') — did you mean '@lighter.end'?
// expect: build-error scene 2 actor.pose
// expect: build-error cannot read the anchor "@gaps#1#2" — it has 2 occurrence numbers (#1 and #2) — did you mean '@gaps#1' or '@gaps#2'?
// expect: build-error scene 2 actor.enter: cannot read the anchor "@tiny+" — the '+' has no seconds after it — did you mean '@tiny' or '@tiny+0.3'?
// expect: build-error scene 2 block 1 (flow).steps[0].at: the word anchor "@gap" matches nothing in its narration "Tiny gaps open, and tiny gaps stay." — closest: '@gaps'
// expect: build-error scene 2 block 1 (flow).steps[1].at: the word anchor "@tiny gaps#3" matches nothing in its narration "Tiny gaps open, and tiny gaps stay." — "tiny gaps" is said 2 times in this scene, so there is no #3 (use #1–#2)
// expect: build-error scene 3 block 1 (counter).at: the anchor "@beat#40" names nothing: this scene has
// expect: build-error scene 3 anyNewKey.flash[0][0]: the word anchor "@water" matches nothing in its narration "So the ice stays on top." — scene 1 says it: an anchor hears only the words of its own scene
// expect: build-error scene 3 anyNewKey.until: cannot read the anchor "@end#2" — '@end' is the scene's last instant and takes only an offset — did you mean '@end'?
// expect: build-error sfx[0]: `scene: 3` is outside 0–2 — in sfx `scene` counts from 0
// expect: build-error sfx[1]: cannot read the time "4:@top" — there is no scene 4: the video has 3 scenes, counted from 1
// expect: build-error sfx[2]: cannot read the time "@ice" — scenes 1 and 3 say "ice": at video level name the scene, '1:@ice' or '3:@ice'
// expect: build-error anyVideoKey.from: scene 2: cannot read the anchor "@gaps.stop" — '.stop' is not a modifier (there are '.end' and '.start') — did you mean '@gaps.end'?
//
// Bug 5 — the anchor parser's errors. Every anchor here is one an author really writes at 3 a.m., and none of them
// may reach a frame: the build stops with one line each — where it is, the anchor as written, what is wrong, and the
// spelling that works. They sit in block keys, in an actor's pose track, in `sfx`, and under keys no validator knows
// (`anyNewKey` in a scene, `anyVideoKey` at video level): the build walks the whole video, not a list of key names.
// Those two are an extension's keys, registered below (an unregistered key is a build error of its own: see
// tests/keys_unknown_bad.scene.js). It shares the narration of tests/anchor_orders.scene.js (same sentences).
(function () {
  'use strict';
  Reel.extend({ id: 'anybad', keys: { scene: ['anyNewKey'], video: ['anyVideoKey'] } }); // a module of a later round, in miniature
  Reel.video({
    scenes: [
      {
        bg: 'cool',
        title: 'Either *order*',
        say: 'Ice floats. Ice is lighter than water.',
        block: { type: 'figure', object: 'ice', label: 'ice', badge: '#2', at: '@ice+0.3#2', badgeAt: '@lighter.ends' }, // the offset is not last · a misspelt '.end'
      },
      {
        bg: 'day',
        title: 'Phrases *too*',
        say: 'Tiny gaps open, and tiny gaps stay.',
        actor: { pose: [['@start', 'idle'], ['@gaps#1#2', 'point']], enter: '@tiny+', x: 220, y: 1390, scale: 0.6, from: 'left' }, // two '#n' · a '+' with no seconds
        block: {
          type: 'flow',
          steps: [
            { label: 'gaps open', at: '@gap' }, // a word the scene does not say (it says "gaps")
            { label: 'gaps stay', at: '@tiny gaps#3' }, // the phrase is said twice, not three times
          ],
        },
      },
      {
        bg: 'night',
        title: 'And *quoted*',
        say: 'So the ice stays on top.',
        block: { type: 'counter', to: 9, suffix: '%', unit: 'lighter', label: 'than water', at: '@beat#40' }, // a head (modules/beats.js: the score's grid) and no 40th beat in the scene
        anyNewKey: { flash: [['@water', 1]], until: '@end#2' }, // a word of another scene · a suffix '@end' cannot take
      },
    ],
    sfx: [
      { scene: 3, at: '@top', fx: 'pop' }, // `scene` counts from 0: the third scene is 2
      { at: '4:@top', fx: 'pop' }, // the global form counts from 1: there is no scene 4
      { at: '@ice', fx: 'pop' }, // at video level a bare word must be said by exactly one scene
    ],
    anyVideoKey: { from: '2:@gaps.stop', to: '@end-0.5' },
  });
})();
