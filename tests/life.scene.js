//@title Life
//@bg #10131f
//@ui #ffffff
//@style flat
//@fonts default
//@music mood=calm key=C tempo=90 arp=on sub=on
//@narration life.narration.json
//
// expect: ok
// modules/life.js: `life: 'auto'` keeps a settled scene moving. Scene 1's figure lands early and then holds the stage:
// the content re-frames a step on each new phrase (the background holds still) and the drop swells on the starred and
// the long words. Scene 2 writes `life: false`: it holds as it always did. Scene 3's comparison takes the reframe
// alone (`accent: false`). tests/browser/life.py, tests/unit/life.test.js.
(function () {
  'use strict';
  Reel.video({
    life: 'auto',
    scenes: [
      { bg: 'day', title: 'Water *moves*', say: 'Water never stays put. It *climbs* into the sky, it rides the wind, and it falls again as rain, everywhere.',
        block: { type: 'figure', object: 'drop', label: 'one drop', at: 0.4 } },
      { bg: 'cool', title: 'Hold *still*', life: false, say: 'This scene holds still. Its picture lands, and then it waits for the next cut.',
        block: { type: 'figure', object: 'snowflake', label: 'one flake', at: 0.4 } },
      { bg: 'warm', title: 'Two *sides*', life: { accent: false }, say: 'Warm air rises. Cold air sinks. Between them, the weather turns over and over.',
        block: { type: 'comparison', left: { object: 'sun', label: 'warm air' }, right: { object: 'snowflake', label: 'cold air' } } },
    ],
  });
})();
