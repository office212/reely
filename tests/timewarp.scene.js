//@title Timewarp
//@bg #10131f
//@ui #ffd84d
//@style flat
//@fonts default
//@music mood=playful key=C tempo=120 lock=off arp=on sub=on
//@narration timewarp.narration.json
//
// expect: ok
//
// Time as material (modules/timewarp.js). One ball crosses the whole video on a track and a counter counts in every
// scene, so the world's clock can be read off any frame. Scene 1 freezes on "stop" for 0.6 s and catches up by the cut;
// scene 2 runs at 0.4× and catches up; in scene 3 a stutter plays the beat from the fourth bar line (6 s) three times,
// then the world runs backwards 0.6 s in 0.3 s and catches up by the cut; scene 4 rewinds its last second like a tape on "again". The narration
// (espeak-ng, `reely narrate tests/timewarp.scene.js`) and the captions keep the clock; the music and the effects
// follow the world: a tape-stop at the freeze, varispeed in the ramp, backwards in the reverse, a looped grain in the
// stutter, the tape scrubbed back in the rewind. tests/browser/timewarp.py looks at the pixels and measures the sound.
(function () {
  'use strict';
  const count = (to, label) => ({ type: 'counter', to, dur: 2.4, label, slot: 'bottom', at: 0.2 });
  Reel.video({
    time: [
      ['1:@stop', '1:@stop'],
      ['1:@stop+0.6', '1:@stop'],
      ['2:0', '2:0', 'inQuad'],
      ['2:0.2', '2:0.2'],
      ['2:1.7', '2:0.8'],
      ['3:0', '3:0', 'inQuad'],
      { stutter: { at: '@bar#4', len: 'beat', repeats: 3 } },
      ['3:2.0', '3:2.0'],
      ['3:2.3', '3:1.4'],
      ['4:0', '4:0', 'outQuad'],
    ],
    tracks: [{ id: 'ball', object: 'sun', size: 150, layer: 'over', enter: 'none', keys: { x: [['@start', 180], ['@end', 900]], y: 640 } }],
    scenes: [
      { bg: 'day', title: { text: 'A *freeze*', at: 0 }, transition: { intro: false }, lead: 0.4, tail: 0.45, say: 'Watch the ball stop, then go on.', block: count(90, 'frames') },
      { bg: 'cool', title: { text: 'Slow *motion*', at: 0 }, lead: 0.4, tail: 0.45, say: 'Now slow it right down.', block: count(60, 'slow') },
      { bg: 'warm', title: { text: '*Backwards*', at: 0 }, lead: 0.4, tail: 0.45, say: 'Play it backwards, then stutter.', block: count(40, 'back') },
      { bg: 'night', title: { text: '*Rewind*', at: 0 }, lead: 0.4, tail: 0.45, say: 'Rewind that once again.', rewind: { at: '@again', back: 1, dur: 0.5 }, block: count(30, 'rewind') },
    ],
  });
})();
