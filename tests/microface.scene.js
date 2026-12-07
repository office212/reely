//@title A face that is never still
//@bg #05070c
//@ui #ffffff
//@style realistic
//@fonts default
//@music mood=calm key=D tempo=72 arp=off sub=on
//@narration microface.narration.json
//
// expect: ok
// tags: cast        (a heavy realistic-character check: CI runs it when the cast's files change, and every night)
// Stage 5 of PROGRAM.md: the face's own life — blinks on a renewal process (never a clock) and at the ends of phrases,
// the breath before a phrase (the lips part, the chest fills), brow flashes on long words, a slow drift of smile, brows
// and squint, and the 'conversation' gaze (a speaker looks away at a phrase's start and comes back) — on a speaking
// woman, a speaking man, the same man with `micro: false` (as before the stage), and a listening man (no words).
(function () {
  'use strict';
  const head = (object, options, say) => ({ bg: 'soft', title: '', say, shot: { subject: { object, options }, set: 'studio', light: 'loop', camera: { move: 'static', size: 'headshot', lens: 85, fstop: 4 } } });
  const LINE = 'I wanted to tell you something. It took me a while to find the words, honestly. But here it is: the small things matter most.';
  Reel.video({
    scenes: [
      head('woman', { seed: 3, hair: 'bob', lips: true, gaze: 'conversation' }, LINE),
      head('man', { seed: 5, lips: true, gaze: 'conversation' }, LINE),
      head('man', { seed: 5, lips: true, micro: false }, LINE),
      head('man', { seed: 9 }, 'He only listens, and you can still see him thinking about every word that is said to him.'),
    ],
  });
})();
